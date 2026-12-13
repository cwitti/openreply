import { prisma } from "@/lib/db/client";
import { refreshAnalytics } from "@/lib/integrations/analytics";

export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const accounts = await prisma.instagramAccount.findMany({
    where: { workspace: { serviceKeys: { some: {
      scopes: { has: "analytics:read" }, revokedAt: null, expiresAt: { gt: new Date() },
    } } } },
    select: { id: true, workspaceId: true },
  });
  let fresh = 0;
  for (let i = 0; i < accounts.length; i += 2) {
    const results = await Promise.all(accounts.slice(i, i + 2).map(account =>
      refreshAnalytics(account.workspaceId, account.id).catch(() => "unavailable")
    ));
    fresh += results.filter(result => result === "fresh").length;
  }
  return Response.json({ accounts: accounts.length, fresh }, {
    headers: { "Cache-Control": "no-store" },
  });
}
