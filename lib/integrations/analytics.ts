import { prisma } from "@/lib/db/client";
import {
  createInstagramContext,
  getAllUserMedia,
  getMediaInsights,
  getUserInfo,
  PermissionError,
  type InstagramContext,
  type InstagramMedia,
} from "@/lib/instagram/provider";
import { getFollowerHistory } from "@/lib/reports/follower-history";
import { claimAnalyticsRefresh, requireScope, type ServiceContext } from "./auth";
import { ApiError } from "./http";
import { z } from "zod";

export const sampleSize = 25;
const refreshMs = 60 * 60 * 1000;
const number = z.number().int().nonnegative().nullable();
const reportSchema = z.object({
  followers: number,
  mediaCount: number,
  sample: z.number().int().min(0).max(sampleSize),
  likes: number,
  comments: number,
  reach: number,
  views: number,
  videos: z.number().int().nonnegative(),
  saved: number,
  shares: number,
  topPosts: z.array(z.object({
    id: z.string(),
    url: z.string().regex(/^https:\/\/(www\.)?instagram\.com\//).nullable(),
    type: z.string(),
    publishedAt: z.string(),
    likes: number,
    comments: number,
    reach: number,
  })).max(3),
});
type Report = z.infer<typeof reportSchema>;
type Summary = { observedAt: Date; report: Report };

function link(raw?: string) {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || !["www.instagram.com", "instagram.com"].includes(url.host)) return null;
    return url.origin + url.pathname;
  } catch { return null; }
}

const isVideo = (m: InstagramMedia) => m.media_type === "VIDEO" || m.media_product_type === "REELS";

// A missing value must not turn a partial sum into an apparently complete metric.
function sum(values: Array<number | null>) {
  let total = 0;
  for (const value of values) {
    if (value === null) return null;
    total += value;
  }
  return total;
}

async function collect(context: InstagramContext): Promise<Report> {
  const [user, media] = await Promise.all([
    getUserInfo({ context, includeMediaCount: true })
      .catch(() => getUserInfo({ context })).catch(() => null),
    getAllUserMedia({ context, max: sampleSize }),
  ]);
  let denied = false;
  async function measure(m: InstagramMedia) {
    if (denied) return null;
    try {
      return await getMediaInsights({
        context, mediaId: m.id,
        metrics: [...(isVideo(m) ? ["views"] : []), "reach", "saved", "shares"],
      });
    } catch (error) {
      if (error instanceof PermissionError) denied = true;
      return null;
    }
  }

  const posts = [];
  for (let i = 0; i < media.length; i += 4) {
    const batch = media.slice(i, i + 4);
    const metrics = await Promise.all(batch.map(measure));
    posts.push(...batch.map((m, j) => ({
      id: m.id,
      url: link(m.permalink),
      type: m.media_product_type === "REELS" ? "REELS" : m.media_type,
      publishedAt: new Date(m.timestamp).toISOString(),
      likes: m.like_count ?? null, comments: m.comments_count ?? null,
      reach: metrics[j]?.reach ?? null, saved: metrics[j]?.saved ?? null,
      shares: metrics[j]?.shares ?? null, views: metrics[j]?.views ?? null,
      video: isVideo(m),
    })));
  }
  const videos = posts.filter(p => p.video);
  const score = (p: { likes: number | null; comments: number | null }) =>
    (p.likes ?? 0) + (p.comments ?? 0);
  return reportSchema.parse({
    followers: user?.followers_count ?? null,
    mediaCount: user?.media_count ?? null,
    sample: posts.length,
    likes: sum(posts.map(p => p.likes)),
    comments: sum(posts.map(p => p.comments)),
    saved: sum(posts.map(p => p.saved)),
    shares: sum(posts.map(p => p.shares)),
    reach: sum(posts.map(p => p.reach)),
    views: videos.length ? sum(videos.map(p => p.views)) : null,
    videos: videos.length,
    topPosts: posts.filter(p => p.likes !== null || p.comments !== null)
      .sort((a,b) => score(b) - score(a)).slice(0, 3),
  });
}

export async function listAccounts(context: ServiceContext) {
  requireScope(context, "analytics:read");
  return prisma.instagramAccount.findMany({
    where: { workspaceId: context.workspaceId },
    orderBy: { username: "asc" },
    select: { id: true, username: true, webhookSubscribed: true },
  });
}

export async function refreshAnalytics(workspaceId: string, accountId: string) {
  const account = await prisma.instagramAccount.findFirst({
    where: { id: accountId, workspaceId },
    select: {
      id: true, instagramId: true, workspaceId: true, provider: true,
      metaLogin: true, accessToken: true, zernioAccountId: true,
      analyticsSnapshots: { orderBy: { date: "desc" }, take: 1, select: { observedAt: true } },
    },
  });
  if (!account) throw new ApiError("Account not found", 404);
  const now = new Date();
  const date = new Date(now.toISOString().slice(0,10) + "T00:00:00Z");
  const latest = account.analyticsSnapshots[0]?.observedAt;
  if (latest && latest >= date && now.getTime() - latest.getTime() < refreshMs) return "fresh";
  try {
    if (!await claimAnalyticsRefresh(accountId)) return "pending";
    const report = await collect(await createInstagramContext(account));
    const key = { instagramAccountId: accountId, date };
    const data = { observedAt: now, report };
    await prisma.instagramAnalyticsSnapshot.upsert({
      where: { instagramAccountId_date: key },
      create: { ...key, ...data }, update: data,
    });
    return "fresh";
  } catch {
    // Serve the previous report, without exposing errors from the provider.
    return "unavailable";
  }
}

export async function accountAnalytics(context: ServiceContext, accountId: string) {
  requireScope(context, "analytics:read");
  const state = await refreshAnalytics(context.workspaceId, accountId);
  const [rows, followerHistory] = await Promise.all([
    prisma.instagramAnalyticsSnapshot.findMany({
      where: { instagramAccountId: accountId, instagramAccount: { workspaceId: context.workspaceId } },
      select: { observedAt: true, report: true },
      orderBy: { date: "desc" }, take: 90,
    }),
    getFollowerHistory(accountId, 90),
  ]);
  const records: Summary[] = rows.map(row => ({
    observedAt: row.observedAt, report: reportSchema.parse(row.report),
  }));
  const latest = records[0];
  return {
    state, observedAt: latest?.observedAt.toISOString() ?? null, report: latest?.report ?? null,
    history: records.reverse().map(({observedAt, report}) => ({
      date: observedAt.toISOString().slice(0,10), followers: report.followers,
      mediaCount: report.mediaCount, sample: report.sample, likes: report.likes,
      comments: report.comments,
    })),
    followerHistory: followerHistory.map(({date,followers}) => ({date,followers})),
  };
}
