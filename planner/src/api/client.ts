import { APIError, Superclerk } from "@superclerk/sdk"

export { APIError as ApiError }

const SIGNED_OUT = "Please reconnect Superclerk."

/** Calls go through OpenReply, which adds the real key. */
export const superclerk = new Superclerk({
  apiKey: "added-by-the-worker",
  baseURL: `${window.location.origin}/api/planner`,
  fetch: async (request) => {
    const outgoing = new Request(request)
    // Without this header the browser sends its own login for this site, when one is set.
    outgoing.headers.delete("authorization")
    const response = await fetch(outgoing)
    // The sign-in is over, as when its key was revoked in Superclerk: back to the sign-in screen.
    if (response.status === 401) window.location.replace(`/planner?problem=${encodeURIComponent(SIGNED_OUT)}`)
    return response
  },
})
