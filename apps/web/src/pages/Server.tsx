import { lazy, Suspense } from "react";
import { useLocation, useSearch } from "wouter";
import { AdminBar } from "../components/server/admin";
import { PageHeader } from "../components/ui";
import { useT, type MessageKey } from "../i18n";

/** The server, in Nocturne: its pulse, Git & GitHub, a terminal, files, game servers, apps. */

const Pulse = lazy(() => import("../components/server/Pulse").then((m) => ({ default: m.PulseView })));
const Git = lazy(() => import("../components/server/Git").then((m) => ({ default: m.GitView })));
const GitHub = lazy(() => import("../components/server/GitHub").then((m) => ({ default: m.GitHubView })));
const Terminal = lazy(() => import("../components/server/Terminal").then((m) => ({ default: m.TerminalView })));
const Desktop = lazy(() => import("../components/server/Desktop").then((m) => ({ default: m.DesktopView })));
const Files = lazy(() => import("../components/server/Files").then((m) => ({ default: m.FilesView })));
const Games = lazy(() => import("../components/server/Ops").then((m) => ({ default: m.GamesView })));
const Apps = lazy(() => import("../components/server/Ops").then((m) => ({ default: m.AppsView })));
const Audit = lazy(() => import("../components/server/Ops").then((m) => ({ default: m.AuditView })));

const TABS = [
  ["pulse", "srv.tab.pulse", Pulse],
  ["git", "srv.tab.git", Git],
  ["github", "srv.tab.github", GitHub],
  ["term", "srv.tab.term", Terminal],
  ["desk", "srv.tab.desk", Desktop],
  ["files", "srv.tab.files", Files],
  ["games", "srv.tab.games", Games],
  ["apps", "srv.tab.apps", Apps],
  ["audit", "srv.tab.audit", Audit],
] as const;

export function ServerPage() {
  const t = useT();
  const search = new URLSearchParams(useSearch());
  const [, go] = useLocation();
  const tab = TABS.find(([k]) => k === search.get("t")) ?? TABS[0];
  const View = tab[2];
  return (
    <>
      <PageHeader title={t("srv.title")} lead={t("srv.lead")} />
      <nav className="mb-5 flex gap-1 overflow-x-auto border-b border-ink-800" aria-label={t("srv.title")}>
        {TABS.map(([k, label]) => (
          <button
            key={k}
            onClick={() => go(`/server?t=${k}`)}
            aria-current={k === tab[0] ? "page" : undefined}
            className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm ${k === tab[0] ? "border-crimson-500 text-ivory-50" : "border-transparent text-ivory-400 hover:text-ivory-100"}`}
          >
            {t(label as MessageKey)}
          </button>
        ))}
      </nav>
      <AdminBar />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-ink-900" />}>
        <View />
      </Suspense>
    </>
  );
}
