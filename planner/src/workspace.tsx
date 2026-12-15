import { Link, useSearch } from "@tanstack/react-router"
import { useRef } from "react"
import NavigationShell from "../../components/sidebar"
import { useI18n } from "../../lib/i18n/provider"
import { Landing } from "@/components/landing"
import { SocialView } from "@/components/social/social-view"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

async function changeLanguage(locale: string) {
  const response = await fetch("/api/planner/locale", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(locale),
  })
  if (!response.ok) throw new Error("Cannot change language")
  window.location.reload()
}

function ConnectionMenu({ name }: { name: string }) {
  const form = useRef<HTMLFormElement>(null)
  return (
    <form method="post" action="/api/planner/signout" ref={form}>
      <DropdownMenu>
        <DropdownMenuTrigger className="flex max-w-[42vw] cursor-pointer items-center gap-2 text-sm">
          <span className="size-2 shrink-0 rounded-full bg-green-600" />
          <span className="truncate">{name}</span>
          <span aria-hidden="true">▾</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <a href="https://github.com/superclerkhq/postclerk" target="_blank" rel="noreferrer">About Postclerk</a>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => form.current?.requestSubmit()}>Disconnect Superclerk</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </form>
  )
}

interface Props {
  workspace: string | null
  workspaceName: string
  error?: string
  problem?: string
}

export default function Workspace({ workspace, workspaceName, error, problem }: Props) {
  const { view = "queue", account } = useSearch({ from: "/" })
  const { t } = useI18n()
  return (
    <div className="app-viewport flex min-h-0 overflow-hidden bg-background text-foreground">
      <NavigationShell
        pathname="/planner"
        view={view}
        workspaceName={workspaceName}
        title={t("Publishing")}
        actions={workspace && <ConnectionMenu name={workspace} />}
        changeLanguage={changeLanguage}
        renderLink={({ href, view: target, ...props }) => target ? (
          <Link
            {...props}
            to="/"
            activeOptions={{ exact: true }}
            search={{ view: target === "queue" ? undefined : target, account: target === "accounts" ? undefined : account }}
          />
        ) : <a href={href} {...props} />}
      >
        {workspace === null || error ? (
          <Landing error={error} problem={problem} />
        ) : (
          <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
            <SocialView view={view} accountId={account} />
          </main>
        )}
      </NavigationShell>
    </div>
  )
}
