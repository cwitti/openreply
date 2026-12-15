import {
  CalendarBlank,
  ChartBar,
  GridFour,
  NotePencil,
  PlugsConnected,
  Queue,
  Rows,
} from "@phosphor-icons/react"

/**
 * Social's pages, in the sidebar's order: the posts as a queue, a calendar, drafts, every post and the feed as
 * Instagram shows it, then how they did, the accounts they go to.
 */
export const PAGES = [
  { view: "queue", label: "Queue", icon: Queue },
  { view: "calendar", label: "Calendar", icon: CalendarBlank },
  { view: "drafts", label: "Drafts", icon: NotePencil },
  { view: "posts", label: "All posts", icon: Rows },
  { view: "feed", label: "Feed preview", icon: GridFour },
  { view: "analytics", label: "Analytics", icon: ChartBar },
  { view: "accounts", label: "Accounts", icon: PlugsConnected },
] as const

export const SOCIAL_VIEWS = PAGES.map((page) => page.view)
export type SocialViewName = (typeof PAGES)[number]["view"]

export function socialPage(view: SocialViewName) {
  return PAGES.find((page) => page.view === view)!
}
