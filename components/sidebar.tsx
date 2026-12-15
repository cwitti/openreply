"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useI18n } from "../lib/i18n/provider";
import { zernioLink } from "../lib/zernio-links";
import { LogoMark } from "./site/logo";
import { LanguageOptions } from "./language-options";
import { sections, plannerHref, type PlannerView } from "./navigation";
import styles from "./sidebar.module.css";

export interface NavigationLink {
  href: string;
  view?: PlannerView;
  children: ReactNode;
  className: string;
  "aria-current"?: "page";
}

interface Props {
  pathname: string;
  view?: PlannerView;
  workspaceName: string;
  renderLink: (props: NavigationLink) => ReactNode;
  changeLanguage: (locale: string) => Promise<void>;
  title: string;
  actions: ReactNode;
  children: ReactNode;
}

// Each app supplies its router. The layout, active states and drawer are identical.
export default function NavigationShell({
  pathname, view, workspaceName, renderLink, changeLanguage, title, actions, children,
}: Props) {
  const { t, locale } = useI18n();
  const desktopNav = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const close = () => dialog.current?.close();

  useEffect(() => {
    const desktop = matchMedia("(min-width: 64rem)");
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, []);

  useEffect(() => {
    desktopNav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [pathname, view]);

  const sidebar = (
    <div className={styles.sidebar}>
      <div className={styles.brandRow}>
        {renderLink({ href: "/dashboard", className: styles.brand,
          children: <><LogoMark className={styles.mark} />OpenReply</> })}
        <button className={styles.close} aria-label={t("Close")} onClick={close}>×</button>
      </div>
      <nav className={styles.nav} aria-label={t("Menu")}>
        {sections.map(group => (
          <section key={group.title ?? "home"}>
            {group.title && <h2>{t(group.title)}</h2>}
            <ul>
              {group.items.map(item => {
                const planner = "view" in item;
                const href = planner ? plannerHref(item.view) : item.href;
                const active = planner ? item.view === view :
                  pathname === href || pathname.startsWith(href + "/") ||
                  (href === "/campaigns" && pathname.startsWith("/automations"));
                return (
                  <li key={href}>
                    {renderLink({
                      href, view: planner ? item.view : undefined, className: styles.link,
                      "aria-current": active ? "page" : undefined,
                      children: <>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
                          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={item.icon} /></svg>
                        {t(item.label)}
                      </>,
                    })}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </nav>
      <footer className={styles.footer}>
        <strong title={workspaceName}>{workspaceName}</strong>
        <label>{t("Language")}
          <select value={locale} disabled={pending} aria-busy={pending} onChange={event => {
            const value = event.target.value;
            setFailed(false);
            start(async () => {
              try { await changeLanguage(value); } catch { setFailed(true); }
            });
          }}>
            <LanguageOptions />
          </select>
        </label>
        {failed && <p role="alert">{t("Could not change language. Please try again.")}</p>}
        <a href={zernioLink({ placement: "sidebar" })} target="_blank" rel="sponsored noopener noreferrer">
          {t("Supported by")}
          {/* The same static SVG is served by Next.js and the planner. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/zernio-primary.svg" alt="Zernio" width={58} height={18} />
        </a>
      </footer>
    </div>
  );

  return (
    <>
      <aside ref={desktopNav} className={styles.desktop}>{sidebar}</aside>
      <dialog className={styles.drawer} ref={dialog} aria-label={t("Menu")}
        onClick={event => {
          if (event.target === event.currentTarget || (event.target instanceof Element && event.target.closest("a"))) close();
        }}>
        {sidebar}
      </dialog>
      <div className={styles.column}>
        <header className={styles.bar}>
          <button type="button" aria-label={t("Toggle sidebar")} aria-haspopup="dialog"
            onClick={() => {
              dialog.current?.showModal();
              dialog.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
            }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          <h1>{title}</h1>
          <div className={styles.actions}>{actions}</div>
        </header>
        {children}
      </div>
    </>
  );
}
