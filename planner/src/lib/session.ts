import type { Locale } from "../../../lib/i18n"
import { queryOptions } from "@tanstack/react-query"

/** The workspace this browser is signed in to, or null before it signs in to Superclerk. */
export const sessionQuery = queryOptions({
  queryKey: ["session"],
  queryFn: async (): Promise<{ workspace: string | null; workspaceName: string; locale: Locale }> => {
    const answer = await fetch("/api/planner/session", { cache: "no-store" })
    if (answer.status === 401) window.location.replace("/login?callbackUrl=%2Fplanner")
    const body = await answer.json()
    if (!answer.ok) throw new Error(body.error.message)
    return body
  },
})
