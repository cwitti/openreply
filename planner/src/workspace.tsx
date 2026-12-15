import { useSearch } from "@tanstack/react-router"

import { PostclerkMark } from "@/components/common/postclerk-mark"
import { ShelfPages } from "@/components/shelf-link"
import { socialPages, SocialMobileNav } from "@/components/social/social-menu"
import { SocialView } from "@/components/social/social-view"

/** The app once this browser is signed in to `workspace`. It loads only then, so the landing page stays light. */
export default function Workspace({ workspace }: { workspace: string }) {
  const { view = "queue", account } = useSearch({ from: "/" })
  return (
    <div className="app-viewport flex min-h-0 overflow-hidden bg-background pt-[env(safe-area-inset-top)] text-foreground">
      <aside className="hidden w-[240px] shrink-0 flex-col bg-shelf shadow-[inset_-0.5px_0_0_var(--chrome-edge)] sm:flex">
        <div className="wordmark flex h-12 shrink-0 items-center gap-2 px-4 text-[18px] leading-none">
          <PostclerkMark className="size-5" />
          <a href="/dashboard">OpenReply</a>
        </div>
        <div className="flex gap-4 px-4 pb-4 text-sm"><a className="hover:underline" href="/dashboard">Dashboard</a><a className="hover:underline" href="/campaigns">Campaigns</a></div>
        <ShelfPages label="Publishing" pages={socialPages(view, account)} />
        <p className="shrink-0 truncate px-4 pt-3 text-xs text-muted-foreground" title={workspace}>
          Signed in to <span className="font-medium text-foreground">{workspace}</span>
        </p>
        <form method="post" action="/api/planner/signout" className="shrink-0">
          <button type="submit" className="px-4 pt-1.5 text-xs text-muted-foreground hover:text-foreground">
            Disconnect Superclerk
          </button>
        </form>
        <a
          href="https://github.com/superclerkhq/postclerk"
          target="_blank"
          rel="noreferrer"
          className="shrink-0 px-4 py-3 text-xs text-muted-foreground hover:text-foreground"
        >
          Open source, on the Superclerk API
        </a>
      </aside>
      <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
        <header className="flex h-12 shrink-0 items-center border-b border-border/70 px-2 sm:hidden">
          <SocialMobileNav />
          <a href="/campaigns" className="ml-auto text-xs">Campaigns</a><a className="mx-3 text-xs" href="/dashboard">Dashboard</a>
          <form method="post" action="/api/planner/signout"><button className="text-xs">Disconnect</button></form>
        </header>
        <SocialView view={view} accountId={account} />
      </main>
    </div>
  )
}
