import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  account: vi.fn(), list: vi.fn(), upsert: vi.fn(), rows: vi.fn(), followerHistory: vi.fn(),
  key: vi.fn(), slot: vi.fn(), getUser: vi.fn(), getMedia: vi.fn(), insights: vi.fn(),
}));
vi.mock("@/lib/db/client", () => ({ prisma: {
  instagramAccount: { findFirst: mocks.account, findMany: mocks.list },
  instagramAnalyticsSnapshot: { findMany: mocks.rows, upsert: mocks.upsert },
  serviceKey: { findUnique: mocks.key, update: vi.fn() },
} }));
vi.mock("@/lib/reports/follower-history", () => ({ getFollowerHistory: mocks.followerHistory }));
vi.mock("@/lib/instagram/provider", () => ({
  createInstagramContext: async () => ({ provider: "META" }),
  getUserInfo: mocks.getUser, getAllUserMedia: mocks.getMedia,
  getMediaInsights: mocks.insights, PermissionError: class extends Error {},
}));
vi.mock("ioredis", () => ({ default: class {
  status = "ready"; listenerCount() { return 1; } eval() { return 1; } set = mocks.slot;
} }));

import { GET } from "../app/api/v1/analytics/route";
import { GET as campaignList } from "../app/api/v1/campaigns/route";
import { GET as scheduled } from "../app/api/cron/snapshot-analytics/route";

const active = {
  id: "key", workspaceId: "personal", scopes: ["analytics:read"],
  expiresAt: new Date("2099-01-01"), revokedAt: null,
};
const request = (params = "") => new Request("https://example.test/api/v1/analytics" + params,
  { headers: { authorization: "Bearer orp_" + "a".repeat(43) } });
const account = { id: "ig-1", workspaceId: "personal", accessToken: "private-token", analyticsSnapshots: [] };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("REDIS_URL", "redis://localhost:6379");
  vi.stubEnv("CRON_SECRET", "test-cron");
  mocks.key.mockResolvedValue(active);
  mocks.slot.mockResolvedValue("OK");
  mocks.account.mockResolvedValue(account);
  mocks.list.mockResolvedValue([]);
  mocks.rows.mockResolvedValue([]);
  mocks.followerHistory.mockResolvedValue([{ date: "2026-11-08", followers: 42, delta: 3 }]);
  mocks.getUser.mockResolvedValue({ followers_count: 100, media_count: 170 });
  mocks.getMedia.mockResolvedValue([]);
  mocks.upsert.mockImplementation(async ({ create }) => { mocks.rows.mockResolvedValue([create]); });
});

describe("workspace analytics", () => {
  it("keeps analytics and campaign grants independent", async () => {
    expect((await campaignList(request())).status).toBe(403);
    mocks.key.mockResolvedValue({ ...active, scopes: ["campaigns:read"] });
    expect((await GET(request())).status).toBe(403);
    expect((await GET(request("?accountId=ig-1"))).status).toBe(403);
    expect(mocks.account).not.toHaveBeenCalled();
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it("lists only account metadata and resolves IDs within this workspace", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.list.mock.calls[0][0]).toMatchObject({
      where: { workspaceId: "personal" },
      select: { id: true, username: true, webhookSubscribed: true },
    });
    expect(mocks.list.mock.calls[0][0].select.accessToken).toBeUndefined();
    mocks.account.mockResolvedValue(null);
    expect((await GET(request("?accountId=other"))).status).toBe(404);
    expect(mocks.account.mock.calls[0][0].where).toEqual({ workspaceId: "personal", id: "other" });
    expect(mocks.getMedia).not.toHaveBeenCalled();
  });

  it("separates profile totals from the sample, orders posts and strips provider data", async () => {
    mocks.getMedia.mockResolvedValue([1, 4, 3, 2].map(n => ({
      id: String(n), timestamp: "2026-11-08T01:00:00Z", media_type: "VIDEO",
      permalink: "https://www.instagram.com/reel/" + n + "/?private=1",
      media_url: "private-token", caption: "private-caption", like_count: n, comments_count: 1,
    })));
    mocks.insights.mockResolvedValue({ saved: 1, shares: 0, views: 10, reach: 30 });
    const data = (await (await GET(request("?accountId=ig-1"))).json()).data;
    expect(data.report).toMatchObject({
      followers: 100, mediaCount: 170, sample: 4, likes: 10, comments: 4,
      views: 40, saved: 4, shares: 0, reach: 120,
    });
    expect(data.report.topPosts.map((p: { id: string }) => p.id)).toEqual(["4","3","2"]);
    expect(JSON.stringify(data)).not.toContain("private");
    expect(data.history).toHaveLength(1);
    expect(data.followerHistory).toEqual([{ date: "2026-11-08", followers: 42 }]);
    expect(mocks.upsert.mock.calls[0][0].where.instagramAccountId_date.instagramAccountId).toBe("ig-1");
  });

  it("keeps real zeroes separate from unavailable insights", async () => {
    mocks.getMedia.mockResolvedValue([{ id: "1", media_type: "IMAGE", timestamp: "2026-11-03", like_count: 0 }]);
    mocks.insights.mockRejectedValue(new Error("not available"));
    const data = (await (await GET(request("?accountId=ig-1"))).json()).data;
    expect(data.report).toMatchObject({ likes: 0, comments: null, reach: null, views: null, shares: null });
  });

  it("coalesces reads and serves the last saved result on a provider failure", async () => {
    const first = (await (await GET(request("?accountId=ig-1"))).json()).data;
    mocks.account.mockResolvedValueOnce({ ...account, analyticsSnapshots: [{ observedAt: new Date() }] });
    await GET(request("?accountId=ig-1"));
    expect(mocks.slot).toHaveBeenCalledTimes(1);
    mocks.slot.mockResolvedValueOnce(null);
    expect((await (await GET(request("?accountId=ig-1"))).json()).data.state).toBe("pending");
    mocks.getMedia.mockRejectedValue(new Error("private-token"));
    const data = (await (await GET(request("?accountId=ig-1"))).json()).data;
    expect(data.state).toBe("unavailable");
    expect(data.report).toEqual(first.report);
    expect(mocks.upsert).toHaveBeenCalledTimes(1);
  });

  it("runs scheduled collection only for opted-in workspaces", async () => {
    expect((await scheduled(request())).status).toBe(401);
    expect(mocks.list).not.toHaveBeenCalled();
    await scheduled(new Request("https://example.test", { headers: { authorization: "Bearer test-cron" } }));
    expect(mocks.list.mock.calls[0][0].where.workspace.serviceKeys.some).toMatchObject({
      scopes: { has: "analytics:read" }, revokedAt: null, expiresAt: { gt: expect.any(Date) },
    });
  });
});
