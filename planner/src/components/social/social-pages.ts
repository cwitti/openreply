import { publishing as PAGES } from "../../../../components/navigation"

export const SOCIAL_VIEWS = PAGES.map((page) => page.view)
export type SocialViewName = (typeof PAGES)[number]["view"]

export function socialPage(view: SocialViewName) {
  return PAGES.find((page) => page.view === view)!
}
