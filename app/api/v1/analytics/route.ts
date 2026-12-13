import { authenticateService } from "@/lib/integrations/auth";
import { accountAnalytics, listAccounts } from "@/lib/integrations/analytics";
import { apiError, ApiError, checkOrigin } from "@/lib/integrations/http";

export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    checkOrigin(request);
    const context = await authenticateService(request);
    const params = new URL(request.url).searchParams;
    const id = params.get("accountId");
    if (id !== null && (!id || id.length > 100)) throw new ApiError("Invalid accountId");
    const data = id === null ? await listAccounts(context) : await accountAnalytics(context, id);
    return Response.json({ data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}
