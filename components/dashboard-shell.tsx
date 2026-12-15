"use client";

import Link from "next/link";
import NavigationShell from "./sidebar";
import { setLocale } from "@/lib/i18n/actions";
import type { StaticMessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { usePathname } from "next/navigation";

const pageTitles: Record<string, StaticMessageKey> = {
  "/integrations": "API & MCP",
  "/dashboard": "Dashboard",
  "/overview": "Overview",
  "/inbox": "Inbox",
  "/campaigns/import": "Import campaigns",
  "/campaigns": "Campaigns",
  "/campaigns/new": "New Campaign",
  "/automations": "Campaigns",
  "/automations/new": "New Campaign",
  "/logs": "DM Logs",
  "/settings": "Settings",
  "/diagnostics": "Diagnostics",
};

interface DashboardShellProps {
  children: React.ReactNode;
  workspaceName: string;
  instagramUsername: string | null;
  instagramAccountCount: number;
}

export default function DashboardShell({
  children,
  workspaceName,
  instagramUsername,
  instagramAccountCount,
}: DashboardShellProps) {
  const { t } = useI18n();
  const pathname = usePathname();
  const title: StaticMessageKey = pageTitles[pathname] ?? (
    pathname.endsWith("/edit") ? "Edit campaign"
      : pathname.startsWith("/campaigns/") ? "Campaign details" : "Dashboard"
  );

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      <NavigationShell
        pathname={pathname}
        title={t(title)}
        workspaceName={workspaceName}
        changeLanguage={setLocale}
        renderLink={({ view, ...props }) => view ? <a {...props} /> : <Link prefetch={false} {...props} />}
        actions={
          instagramAccountCount > 0 ? (
            <p className="shrink-0 truncate text-sm text-muted">
              {instagramAccountCount > 1
                ? t("{count} accounts", { count: instagramAccountCount })
                : `@${instagramUsername}`}
            </p>
          ) : (
            <a
              href="/api/instagram/connect"
              className="shrink-0 whitespace-nowrap text-sm font-medium px-3 py-1.5 rounded bg-accent text-white hover:bg-accent-hover"
            >
              {/* Full label needs more room than a 360px header has to spare. */}
              <span className="sm:hidden">{t("Connect")}</span>
              <span className="hidden sm:inline">{t("Connect Instagram")}</span>
            </a>
          )
        }
      >
        <main className="flex-1 overflow-y-auto overflow-x-hidden">
          <div className="px-4 lg:px-8 py-5 sm:py-6 max-w-7xl mx-auto">
            {children}
          </div>
        </main>
      </NavigationShell>
    </div>
  );
}
