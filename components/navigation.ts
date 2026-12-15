// Shared by Next.js and the separately bundled planner. Keep paths and view names in one place.
export const publishing = [
  { view: "calendar", label: "Content calendar", icon: "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 3v4m10-4v4M3 10h18M8 15h2m4 0h2" },
  { view: "queue", label: "Queue", icon: "M3 5h16M3 10h10M3 15h6m12 1a5 5 0 1 1-10 0 5 5 0 1 1 10 0Zm-5-2v2l2 1" },
  { view: "drafts", label: "Drafts", icon: "M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7M8 16l1-4L18 3a2.1 2.1 0 0 1 3 3l-9 9-4 1Zm8-11 3 3" },
  { view: "posts", label: "All posts", icon: "M4 3h16v7H4zM4 14h16v7H4z" },
  { view: "feed", label: "Feed preview", icon: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" },
  { view: "analytics", label: "Analytics", icon: "M4 20V10m8 10V4m8 16v-7" },
  { view: "accounts", label: "Accounts", icon: "M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 21v-1a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v1m-1-17a4 4 0 0 1 0 8m2 3a5 5 0 0 1 3 5" },
] as const;

export type PlannerView = typeof publishing[number]["view"];
export const sections = [
  { title: null, items: [
    { href: "/dashboard", label: "Dashboard", icon: "M3 3h7v10H3zM14 3h7v6h-7zM3 17h7v4H3zM14 13h7v8h-7z" },
    { href: "/overview", label: "Overview", icon: "M3 12h4l3-8 4 16 3-8h4" },
  ] },
  { title: "Messaging", items: [
    { href: "/inbox", label: "Inbox", icon: "M3 13l3-9h12l3 9v7H3zM3 13h5l2 3h4l2-3h5" },
    { href: "/campaigns", label: "Campaigns", icon: "M3 9h5l12-5v16L8 15H3zM8 9v6m-3 0 2 6h4l-2-5" },
    { href: "/logs", label: "DM Logs", icon: "M4 6h.1M8 6h12M4 12h.1M8 12h12M4 18h.1M8 18h12" },
  ] },
  { title: "Publishing", items: publishing },
  { title: "System", items: [
    { href: "/settings", label: "Settings", icon: "M3 6h7m4 0h7M3 12h12m4 0h2M3 18h3m4 0h11M14 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm5 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm-9 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z" },
    { href: "/integrations", label: "API & MCP", icon: "m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16" },
    { href: "/diagnostics", label: "Diagnostics", icon: "M4 4h16v12H4zM9 20h6m-3-4v4M7 10h2l2-3 2 6 2-3h2" },
  ] },
] as const;

export function plannerHref(view: PlannerView) {
  return view === "queue" ? "/planner" : "/planner?view=" + view;
}
