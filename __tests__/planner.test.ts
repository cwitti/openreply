import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/planner/[...path]/route";
import { allowed, challenge, seal, unseal } from "@/lib/planner";

const setLocale = vi.hoisted(() => vi.fn());
vi.mock("@/lib/i18n/actions", () => ({ setLocale }));
const access = vi.hoisted(() => vi.fn());
vi.mock("@/lib/workspace-access", () => ({
  getCurrentWorkspaceContext: access, canManageWorkspace: (role: string) => role === "ADMIN",
}));

const origin = "https://planner.example";
const admin = { userId: "u", workspaceId: "w", workspace: { name: "OpenReply Test" }, role: "ADMIN" };
const owner = JSON.stringify(["w", "u"]);
const remote = vi.fn();

function call(path: string, method = "GET", cookie = "", body?: string, ref = origin) {
  const request = new NextRequest(origin + "/api/planner/" + path, {
    method, headers: { origin: ref, cookie, "content-type": "application/json", "idempotency-key": "test-key" }, body,
  });
  return GET(request, { params: Promise.resolve({ path: path.split("?")[0].split("/").map(decodeURIComponent) }) });
}

beforeEach(() => {
  vi.stubEnv("NEXTAUTH_URL", origin);
  vi.stubEnv("ENCRYPTION_KEY", "11".repeat(32));
  vi.stubGlobal("fetch", remote);
  access.mockResolvedValue(admin);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

describe("Content calendar", () => {
  it("publishes only client metadata without login", async () => {
    access.mockResolvedValue(null);
    expect(await (await call("client.json")).json()).toMatchObject({ redirect_uris: [origin + "/api/planner/callback"] });
    expect((await call("session")).status).toBe(401);
    access.mockResolvedValue({ ...admin, role: "MEMBER" });
    expect((await call("session")).status).toBe(403);
    expect(remote).not.toHaveBeenCalled();
  });

  it("shares the OpenReply workspace and language even before Superclerk is connected", async () => {
    const response = await call("session", "GET", "openreply-locale=es");
    expect(await response.json()).toEqual({ workspace: null, workspaceName: "OpenReply Test", locale: "es" });
    expect((await call("locale", "POST", "", JSON.stringify("invalid"))).status).toBe(400);
    expect((await call("locale", "POST", "", JSON.stringify("es"), "https://other.example")).status).toBe(403);
    expect((await call("locale", "POST", "", JSON.stringify("es"))).status).toBe(200);
    expect(setLocale).toHaveBeenCalledExactlyOnceWith("es");
    expect(remote).not.toHaveBeenCalled();
  });

  it("binds OAuth state, PKCE and encrypted credentials to the workspace and account", async () => {
    const start = await call("signin", "POST");
    const location = new URL(start.headers.get("location")!);
    const cookie = start.headers.get("set-cookie")!.split(";")[0];
    const state = location.searchParams.get("state");
    expect(location.origin).toBe("https://api.superclerk.com");
    const callback = "callback?iss=https://api.superclerk.com&code=test&state=";
    await call(callback + "invalid", "GET", cookie);
    expect(remote).not.toHaveBeenCalled();
    remote.mockResolvedValueOnce(Response.json({ access_token: "secret-key", workspace: { name: "Team" } }));
    const response = await call(callback + state, "GET", cookie);
    const form = remote.mock.calls[0][1].body as URLSearchParams;
    expect(challenge(form.get("code_verifier")!)).toBe(location.searchParams.get("code_challenge"));
    const session = response.headers.getSetCookie().find(c => c.startsWith("or_planner_session="))!;
    expect(session).toContain("HttpOnly");
    expect(session).not.toContain("secret-key");
    expect(await (await call("session", "GET", session.split(";")[0])).json()).toEqual({ workspace: "Team", workspaceName: "OpenReply Test", locale: "en" });
    access.mockResolvedValue({ ...admin, workspaceId: "other" });
    expect((await call("v1/social/accounts", "GET", session.split(";")[0])).status).toBe(401);
  });

  it.each(["instagram:abc.123", "org|ig+123==", "user@example.com", "ig~account-1"])(
    "discovers and enables accounts with opaque connection ID %s", async (id) => {
      const cookie = "or_planner_session=" + seal("session", owner, "token", 60);
      const path = "v1/connections/" + encodeURIComponent(id) + "/accounts";
      const base = "https://api.superclerk.com/" + path;
      const body = JSON.stringify({ providerAccountID: "test" });
      remote.mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }));
      expect((await call(path + "?cursor=next%2Bpage", "GET", cookie)).status).toBe(200);
      expect(remote.mock.calls[0][0]).toBe(base + "?cursor=next%2Bpage");
      remote.mockResolvedValueOnce(Response.json({ id }));
      expect((await call(path, "POST", cookie, body)).status).toBe(200);
      expect(remote.mock.calls[1][0]).toBe(base);
      expect(remote.mock.calls[1][1]).toMatchObject({ method: "POST", body });
    }
  );

  it("rejects path separators, dot segments and double encoding", async () => {
    const cookie = "or_planner_session=" + seal("session", owner, "token", 60);
    for (const id of ["..", ".", "foo%2Fproxy", "%5C", "%252F", "%00", "%0A"]) {
      expect((await call("v1/connections/" + id + "/accounts", "GET", cookie)).status).toBe(404);
    }
    expect(remote).not.toHaveBeenCalled();
  });

  it("blocks cross-origin writes, arbitrary provider routes, and external return URLs", async () => {
    const cookie = "or_planner_session=" + seal("session", owner, "token", 60);
    expect((await call("v1/social/posts", "POST", cookie, "{}", "https://evil.example")).status).toBe(403);
    expect((await call("v1/connect/links", "POST", cookie, '{"returnURL":"https://evil.example"}')).status).toBe(400);
    expect(allowed("GET", "v1/connections/id/proxy/me")).toBe(false);
    expect(allowed("GET", "v1/social/posts/../tools")).toBe(false);
    expect(allowed("POST", "v1/social/posts/id/reschedule")).toBe(true);
    expect(unseal("session", owner, seal("frame", owner, "video", 60))).toBeNull();
    expect(unseal("session", owner, seal("session", owner, "token", -1))).toBeNull();
    expect(remote).not.toHaveBeenCalled();
  });

  it("forwards the scheduled time and idempotency key without cookies", async () => {
    const cookie = "or_planner_session=" + seal("session", owner, "token", 60);
    const body = JSON.stringify({ scheduledFor: "2030-01-01T10:00:00Z", platforms: [{ platform: "instagram", accountId: "test" }] });
    remote.mockResolvedValueOnce(Response.json({ status: "scheduled" }));
    expect(POST).toBe(GET);
    const result = await call("v1/social/posts", "POST", cookie, body);
    expect(await result.json()).toEqual({ status: "scheduled" });
    const [url, options] = remote.mock.calls[0];
    expect(url).toBe("https://api.superclerk.com/v1/social/posts");
    expect(options.headers.get("cookie")).toBeNull();
    expect(options.headers.get("authorization")).toBe("Bearer token");
    expect(options.headers.get("idempotency-key")).toBe("test-key");
    expect(options.body).toBe(body);
  });
});
