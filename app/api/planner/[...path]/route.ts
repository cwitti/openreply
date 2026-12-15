import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { LOCALE_COOKIE, isLocale, resolveLocale } from "@/lib/i18n";
import { setLocale } from "@/lib/i18n/actions";
import { getBaseUrl } from "@/lib/env";
import { canManageWorkspace, getCurrentWorkspaceContext } from "@/lib/workspace-access";
import { readJson, ApiError } from "@/lib/integrations/http";
import { allowed, apps, challenge, problem, provider, random, seal, send, unseal, upload, validSegment } from "@/lib/planner";

const pending = "or_planner_pkce";
const connected = "or_planner_session";
const ttl = 30 * 86400;
const scope = "/api/planner";
const token = z.object({ access_token: z.string().min(1), workspace: z.object({ name: z.string() }) });

type Context = { params: Promise<{ path: string[] }> };

async function handle(request: NextRequest, context: Context) {
  const { method, nextUrl } = request;
  const parts = (await context.params).path;
  if (!parts.every(validSegment)) return problem(404, "Invalid path");
  const path = parts.join("/");
  const origin = new URL(getBaseUrl()).origin;
  const client = origin + scope + "/client.json";
  const callback = origin + scope + "/callback";
  const home = (error?: string) => NextResponse.redirect(origin + "/planner" +
    (error ? "?problem=" + error : "?view=calendar"), 303);
  const cookie = { httpOnly: true, secure: origin.startsWith("https:"), sameSite: "lax" as const, path: scope };
  if (method === "GET" && path === "client.json") {
    return Response.json({ client_id: client, client_name: "OpenReply Calendar", client_uri: origin,
      redirect_uris: [callback], token_endpoint_auth_method: "none" });
  }
  if (method !== "GET" && request.headers.get("origin") !== origin) return problem(403, "Invalid origin");
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return problem(401, "Please sign in to OpenReply.");
  if (method === "POST" && path === "locale") {
    const locale = await readJson(request, 128);
    if (typeof locale !== "string" || !isLocale(locale)) return problem(400, "Invalid language");
    await setLocale(locale);
    return Response.json({ locale });
  }
  if (!canManageWorkspace(ctx.role)) return problem(403, "Nur Eigentümer und Admins können Beiträge planen.");
  const owner = JSON.stringify([ctx.workspaceId, ctx.userId]);
  const session = unseal("session", owner, request.cookies.get(connected)?.value);
  if (method === "GET" && path === "session") {
    return Response.json({
      workspace: session?.label ?? null,
      workspaceName: ctx.workspace.name,
      locale: resolveLocale(request.cookies.get(LOCALE_COOKIE)?.value),
    });
  }

  if (method === "POST" && path === "signin") {
    const verifier = random();
    const state = random();
    const query = new URLSearchParams({ response_type: "code", client_id: client, redirect_uri: callback,
      code_challenge_method: "S256", code_challenge: challenge(verifier), state,
      scope: "social:write connections:write", apps });
    const response = NextResponse.redirect(provider + "/oauth/authorize?" + query, 303);
    response.cookies.set(pending, seal("signin", owner, verifier, 600, state), { ...cookie, maxAge: 600 });
    return response;
  }
  if (method === "GET" && path === "callback") {
    const start = unseal("signin", owner, request.cookies.get(pending)?.value);
    const code = nextUrl.searchParams.get("code");
    if (!code) return home("denied");
    if (nextUrl.searchParams.get("iss") !== provider || !start || start.label !== nextUrl.searchParams.get("state")) return home("expired");
    const result = await send(provider + "/oauth/token", { method: "POST", body: new URLSearchParams({
      grant_type: "authorization_code", client_id: client, code, code_verifier: start.value, redirect_uri: callback,
    }) }).catch(() => null);
    const data = result?.ok && token.safeParse(await result.json());
    if (!data || !data.success) return home("failed");
    const response = home();
    response.cookies.set(pending, "", { ...cookie, maxAge: 0 });
    response.cookies.set(connected, seal("session", owner, data.data.access_token, ttl, data.data.workspace.name),
      { ...cookie, maxAge: ttl });
    return response;
  }
  if (method === "POST" && path === "signout") {
    const revoked = !session || await send(provider + "/oauth/revoke", { method: "POST",
      body: new URLSearchParams({ token: session.value }) }).then(r => r.ok, () => false);
    const response = home(revoked ? undefined : "revoke");
    response.cookies.set(connected, "", { ...cookie, maxAge: 0 });
    response.cookies.set(pending, "", { ...cookie, maxAge: 0 });
    return response;
  }
  if (!session) return problem(401, "Connect Superclerk first.");
  const authorization = "Bearer " + session.value;
  if (method === "GET" && parts[0] === "frames" && parts.length === 3 && parts[1] === "link") {
    const link = unseal("frame", owner, parts[2]);
    if (!link) return problem(404, "Reopen the frame picker.");
    const range = request.headers.get("range");
    const video = await send(link.value, { headers: range ? { range } : {} });
    if (!video.ok) return problem(video.status, "Video unavailable");
    const headers = new Headers({ "content-type": "video/mp4" });
    for (const name of ["content-range", "accept-ranges", "content-length"]) {
      const value = video.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(video.body, { status: video.status, headers });
  }
  let result: Response;
  if (method === "POST" && path === "upload") {
    result = await upload(request, authorization);
  } else if (method === "GET" && parts.length === 2 && parts[0] === "frames") {
    result = await send(provider + "/v1/social/media/" + encodeURIComponent(parts[1]) + "/download", { headers: { authorization } });
    if (result.ok) {
      const { url, expiresAt } = await result.json();
      if (!/^https:\/\//.test(url)) return problem(502, "Missing video link");
      return Response.json({ url: scope + "/frames/link/" + seal("frame", owner, url,
        Math.min(300, (expiresAt - Date.now()) / 1000)) });
    }
  } else {
    if (!allowed(method, path)) return problem(404, "Unknown operation");
    const headers = new Headers({ authorization });
    for (const name of ["idempotency-key", "superclerk-version"]) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    let body;
    if (method === "POST" || method === "PUT") {
      const data = await readJson(request, 512 * 1024);
      if (path === "v1/connect/links") {
        const link = z.object({ appID: z.string().optional(), connectionID: z.string().optional(),
          headless: z.literal(true), returnURL: z.literal(origin + "/planner?view=accounts") }).strict().safeParse(data);
        if (!link.success) return problem(400, "Invalid redirect");
      }
      body = JSON.stringify(data);
      headers.set("content-type", "application/json");
    }
    result = await send(provider + "/" + parts.map(encodeURIComponent).join("/") + nextUrl.search, { method, headers, body });
  }
  if (result.status === 401) {
    const response = NextResponse.json({ error: { message: "Please reconnect Superclerk." } }, { status: 401 });
    response.cookies.set(connected, "", { ...cookie, maxAge: 0 });
    return response;
  }
  const headers = new Headers({ "content-type": "application/json" });
  const retry = result.headers.get("retry-after");
  if (retry) headers.set("retry-after", retry);
  return new Response(result.body, { status: result.status, headers });
}

async function route(request: NextRequest, context: Context) {
  try {
    const response = await handle(request, context);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  } catch (error) {
    if (error instanceof ApiError) return problem(error.status, error.message);
    if (error instanceof SyntaxError || error instanceof URIError) return problem(400, "Invalid request");
    return problem(502, "Superclerk konnte nicht erreicht werden. Bitte erneut versuchen.");
  }
}

export { route as GET, route as POST, route as PUT, route as DELETE };
