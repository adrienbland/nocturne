import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { useLocation, useSearch } from "wouter";
import { currentItem } from "../components/nav";
import { AdminBar } from "../components/server/admin";
import { PageHeader, Skeleton, Tabs } from "../components/ui";
import { useT, type MessageKey } from "../i18n";

/** The server and its tools. Each page is one view; Access and Apps hold a few tabs. */

const view = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => lazy(() => load().then((m) => ({ default: m[name] })));
const Pulse = view(() => import("../components/server/Pulse"), "PulseView");
const Git = view(() => import("../components/server/Git"), "GitView");
const GitHub = view(() => import("../components/server/GitHub"), "GitHubView");
const Terminal = view(() => import("../components/server/Terminal"), "TerminalView");
const Desktop = view(() => import("../components/server/Desktop"), "DesktopView");
const Files = view(() => import("../components/server/Files"), "FilesView");
const Games = view(() => import("../components/server/games"), "GamesView");
const Apps = view(() => import("../components/server/Ops"), "AppsView");
const Audit = view(() => import("../components/server/Ops"), "AuditView");
const Containers = view(() => import("../components/server/Containers"), "ContainersView");
const DockerUpdates = view(() => import("../components/server/docker/Updates"), "UpdatesView");
const DockerStorage = view(() => import("../components/server/docker/Storage"), "DockerStorageView");
const Stacks = view(() => import("../components/server/Stacks"), "StacksView");
const Traffic = view(() => import("../components/server/Network"), "TrafficView");
const Doors = view(() => import("../components/server/Network"), "DoorsView");
const Pot = view(() => import("../components/server/Network"), "PotView");
const Automations = view(() => import("../components/server/Automations"), "AutomationsView");
const Keys = view(() => import("../components/server/Automations"), "KeysView");
const DiscordTab = view(() => import("../components/server/Discord"), "DiscordView");
const Energy = view(() => import("../components/server/Energy"), "EnergyView");
const History = view(() => import("../components/server/History"), "HistoryView");
const Storage = view(() => import("../components/server/Storage"), "StorageView");
const Backups = view(() => import("../components/server/Backups"), "BackupsView");
const Share = view(() => import("../components/server/Share"), "ShareView");
const Events = view(() => import("../components/server/Events"), "EventsView");

type Tab = [id: string, label: MessageKey, view: ComponentType];
interface Page {
  lead: MessageKey;
  tabs: Tab[];
}
const PAGES: Record<string, Page> = {
  "/server": {
    lead: "srv.lead",
    tabs: [
      ["pulse", "srv.tab.pulse", Pulse],
      ["history", "watch.tab.history", History],
      ["energy", "server.tab.energy", Energy],
    ],
  },
  "/server/containers": { lead: "server.containers.lead", tabs: [
      ["containers", "nav.containers", Containers],
      ["updates", "dk.tab.updates", DockerUpdates],
      ["images", "dk.tab.storage", DockerStorage],
    ],
  },
  "/server/services": {
    lead: "server.services.lead",
    tabs: [
      ["apps", "server.tab.portals", Apps],
      ["stacks", "server.tab.stacks", Stacks],
      ["storage", "watch.tab.storage", Storage],
      ["backups", "watch.tab.backups", Backups],
    ],
  },
  "/server/games": { lead: "server.games.lead", tabs: [["games", "srv.tab.games", Games]] },
  "/server/network": {
    lead: "server.network.lead",
    tabs: [
      ["traffic", "server.n.traffic", Traffic],
      ["doors", "server.n.doors", Doors],
      ["pot", "server.n.pot", Pot],
    ],
  },
  "/server/access": {
    lead: "server.access.lead",
    tabs: [
      ["term", "srv.tab.term", Terminal],
      ["files", "srv.tab.files", Files],
      ["desk", "srv.tab.desk", Desktop],
      ["share", "server.tab.share", Share],
    ],
  },
  "/server/automations": {
    lead: "server.automations.lead",
    tabs: [
      ["rules", "server.tab.rules", Automations],
      ["keys", "server.tab.keys", Keys],
      ["discord", "dc.tab", DiscordTab],
    ],
  },
  "/server/log": {
    lead: "server.log.lead",
    tabs: [
      ["events", "server.tab.events", Events],
      ["audit", "server.tab.audit", Audit],
    ],
  },
};

/** Addresses from before the spaces ("/server?t=git"). */
const OLD: Record<string, string> = {
  pulse: "/server",
  git: "/git",
  github: "/github",
  term: "/server/access?t=term",
  desk: "/server/access?t=desk",
  files: "/server/access?t=files",
  games: "/server/games",
  apps: "/server/services",
  audit: "/server/log?t=audit",
};

function Loaded({ view: View, tucked }: { view: ComponentType; tucked?: boolean }) {
  return (
    <>
      <AdminBar tucked={tucked} />
      <Suspense fallback={<Skeleton className="h-64" />}>
        <View />
      </Suspense>
    </>
  );
}

export function ServerPage() {
  const t = useT();
  const [loc, go] = useLocation();
  const asked = new URLSearchParams(useSearch()).get("t");
  const old = loc === "/server" && asked ? OLD[asked] : undefined;
  useEffect(() => {
    if (old) go(old, { replace: true });
  }, [old, go]);
  const item = currentItem(loc);
  const page = PAGES[item?.path ?? "/server"] ?? PAGES["/server"]!;
  const tab = page.tabs.find(([id]) => id === asked) ?? page.tabs[0]!;
  return (
    <>
      <PageHeader title={t(item?.label ?? "nav.pulse")} lead={t(page.lead)} />
      {page.tabs.length > 1 && (
        <Tabs label={t(item?.label ?? "nav.pulse")} value={tab[0]} options={page.tabs.map(([id, label]) => [id, t(label)])} onChange={(id) => go(`${loc}?t=${id}`)} />
      )}
      <Loaded view={tab[2]} tucked={page.tabs.length > 1} />
    </>
  );
}

export function GitPage() {
  const t = useT();
  return (
    <>
      <PageHeader title={t("nav.git")} lead={t("server.git.lead")} />
      <Loaded view={Git} />
    </>
  );
}
export function GitHubPage() {
  const t = useT();
  return (
    <>
      <PageHeader title={t("nav.github")} />
      <Loaded view={GitHub} />
    </>
  );
}
