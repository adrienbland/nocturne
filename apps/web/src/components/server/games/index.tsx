import type { GameServer, GamesState } from "@nocturne/shared";
import { lazy, Suspense, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { askText, copyText } from "../../../lib/menu";
import { Icon } from "../../Icon";
import { Logo } from "../../Logo";
import { Empty, Meter, SectionTitle, Skeleton, Tabs } from "../../ui";
import { AdminGate, bytes, useAdmin } from "../admin";
import { StateDot, useAgo, useSend } from "../kit";
import { Auto } from "./Auto";
import { Console } from "./Console";
import { Copies } from "./Copies";
import { Hours } from "./Hours";
import { Now } from "./Now";
import { Played, span } from "./Played";
import { Players } from "./Players";
import { crowd, Power } from "./Power";
import { GAME, moving, STATE, tone, useConsole, useGames } from "./shared";

const Settings = lazy(() => import("./Settings").then((m) => ({ default: m.Settings })));
const HOME = "/server/games";
const TABS = ["now", "console", "players", "auto", "copies", "hours", "settings", "played"] as const;
type Tab = (typeof TABS)[number];

/** The game servers: a card each, and one page for the one that was opened (?g=…&v=…). */
export function GamesView() {
  const t = useT();
  const q = useGames();
  const search = new URLSearchParams(useSearch());
  if (q.isError)
    return (
      <Empty
        title={(q.error as Error).message.includes("not connected") ? t("games.notConnected") : (q.error as Error).message}
        action={
          <Link href="/settings" className="pill-red">
            {t("games.connect")}
          </Link>
        }
      />
    );
  if (!q.data) return <Skeleton className="h-64" />;
  const open = q.data.servers.find((s) => s.id === search.get("g"));
  if (open) return <One key={open.id} s={open} g={q.data} tab={TABS.find((x) => x === search.get("v")) ?? "now"} />;
  const awake = (s: GameServer) => s.state !== "offline" || moving(s);
  const [up, down] = [q.data.servers.filter(awake), q.data.servers.filter((s) => !awake(s))];
  return (
    <>
      <Room g={q.data} />
      <ul className={`grid grid-cols-[minmax(0,1fr)] gap-5 ${up.length > 1 ? "lg:grid-cols-2" : ""}`}>
        {up.map((s) => (
          <Card key={s.id} s={s} g={q.data} />
        ))}
      </ul>
      {down.length > 0 && (
        <section className={up.length ? "mt-11" : ""}>
          <SectionTitle>{t("tower.games.asleep")}</SectionTitle>
          <ul>
            {down.map((s) => (
              <Asleep key={s.id} s={s} g={q.data} />
            ))}
          </ul>
        </section>
      )}
      <Host g={q.data} />
    </>
  );
}

/** The machine's memory: what the games hold, what is left for another. */
function Room({ g }: { g: GamesState }) {
  const t = useT();
  if (!g.host) return null;
  const games = g.servers.reduce((n, s) => n + (s.memory ?? 0), 0);
  return (
    <div className="mb-8 max-w-xl">
      <p className="mb-2 flex items-baseline justify-between gap-4 text-sm text-ivory-300">
        <span>{t("gm.room", { n: bytes(g.host.available), m: bytes(g.host.total) })}</span>
        {games > 0 && <span className="num shrink-0 text-ivory-400">{t("gm.roomGames", { n: bytes(games) })}</span>}
      </p>
      <Meter value={1 - g.host.available / g.host.total} label={t("gm.room", { n: bytes(g.host.available), m: bytes(g.host.total) })} tone="ivory" />
    </div>
  );
}

function State({ s }: { s: GameServer }) {
  const t = useT();
  return (
    <span className="flex shrink-0 items-center gap-2 text-sm text-ivory-300" role="status">
      <StateDot tone={tone(s)} />
      {s.busy ? t(`gm.busy.${s.busy}`) : STATE[s.state] ? t(STATE[s.state]!) : t("gm.unknown")}
    </span>
  );
}
function Address({ s }: { s: GameServer }) {
  const t = useT();
  if (!s.address) return null;
  return (
    <button className="group/ad inline-flex min-h-10 max-w-full items-center gap-2 font-mono text-[13px] text-ivory-300 hover:text-ivory-50" title={t("gm.copy")} onClick={() => void copyText(s.address!, t("gm.copied"))}>
      <span className="truncate">{s.address}</span>
      <Icon name="link" className="size-4 shrink-0 text-ivory-500 group-hover/ad:text-ivory-100" />
    </button>
  );
}

function Card({ s, g }: { s: GameServer; g: GamesState }) {
  const t = useT();
  const ago = useAgo();
  return (
    <li className="panel flex flex-col p-5 sm:p-7">
      <header className="flex items-center gap-3.5">
        <Logo kind="app" name={GAME[s.kind] || s.name} hint={s.kind} size={52} />
        <div className="min-w-0 flex-1">
          <h2 className="title truncate text-[1.55rem]">
            <Link href={`${HOME}?g=${s.id}`} className="text-ivory-50 hover:text-white">
              {s.name}
            </Link>
          </h2>
          <Address s={s} />
        </div>
        <State s={s} />
      </header>
      <div className="mt-3 flex-1">
        {s.state === "running" ? (
          <>
            <p className="text-[15px] text-ivory-200">
              {s.players === null ? t("gm.n.since", { t: span((s.uptime ?? 0) / 60_000) }) : s.players ? `${t("server.g.players", { n: s.max ? `${s.players}/${s.max}` : s.players })}${s.names.length ? ` : ${s.names.join(", ")}` : ""}` : t("server.g.empty", { t: ago(s.emptySince) || "0 min" })}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-x-6">
              <Use label={t("server.g.cpu")} text={`${Math.round(s.cpu ?? 0)} %`} value={s.limits.cpu ? (s.cpu ?? 0) / s.limits.cpu : (s.cpu ?? 0) / 400} />
              <Use label={t("server.g.mem")} text={s.needs ? `${bytes(s.memory)} / ${bytes(s.needs)}` : bytes(s.memory)} value={(s.memory ?? 0) / (s.needs ?? g.host?.total ?? 1)} />
            </div>
          </>
        ) : null}
      </div>
      <footer className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <Power s={s} g={g} />
        <Link href={`${HOME}?g=${s.id}`} className="pill-ghost">
          {t("gm.open")}
        </Link>
      </footer>
    </li>
  );
}
/** A server that sleeps is one line: what it would need, and the way to wake it. */
function Asleep({ s, g }: { s: GameServer; g: GamesState }) {
  const t = useT();
  const full = s.state === "offline" ? crowd(s, g) : null;
  return (
    <li className="row flex flex-wrap items-center gap-x-5 gap-y-3 py-4">
      <span className="opacity-60 grayscale">
        <Logo kind="app" name={GAME[s.kind] || s.name} hint={s.kind} size={40} />
      </span>
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex flex-wrap items-center gap-x-4">
          <h2 className="title truncate text-lg">
            <Link href={`${HOME}?g=${s.id}`} className="text-ivory-200 hover:text-ivory-50">
              {s.name}
            </Link>
          </h2>
          <Address s={s} />
        </div>
        {full ? (
          <p className="max-w-[60ch] text-sm leading-relaxed text-ember-400">
            {full.others[0] ? t("gm.crowd.short", { n: bytes(full.needs), l: bytes(full.left), o: full.others[0].name, u: bytes(full.others[0].memory) }) : t("gm.crowd.alone", { n: bytes(full.needs), l: bytes(full.left) })}
          </p>
        ) : (
          <p className="max-w-[60ch] text-sm leading-relaxed text-ivory-400">
            {s.needs ? t("gm.fits", { n: bytes(s.needs) }) : ""} {s.rule.autoStop ? t("gm.stopsAlone", { n: s.rule.autoStop }) : ""}
          </p>
        )}
      </div>
      <State s={s} />
      <div className="flex flex-wrap items-center gap-2">
        <Power s={s} g={g} />
        <Link href={`${HOME}?g=${s.id}`} className="pill-ghost">
          {t("gm.open")}
        </Link>
      </div>
    </li>
  );
}
function Use({ label, text, value }: { label: string; text: string; value: number }) {
  return (
    <div>
      <p className="mb-1.5 flex items-baseline justify-between gap-2 text-[13px] text-ivory-400">
        {label}
        <span className="num text-ivory-100">{text}</span>
      </p>
      <Meter value={Math.min(1, value)} label={`${label} : ${text}`} tone={value > 0.92 ? "crimson" : "ivory"} className="h-1.5" />
    </div>
  );
}

/** The name friends type instead of the house's own address. */
function Host({ g }: { g: GamesState }) {
  const t = useT();
  const admin = useAdmin();
  const save = useSend((publicHost: string | null) => api("/api/server/games", { method: "PUT", body: { publicHost } }), ["games"]);
  return (
    <p className="mt-7 text-[13px] leading-relaxed text-ivory-400">
      {t(g.publicHost ? "gm.host.is" : "gm.host.none", { h: g.publicHost ?? "" })}{" "}
      <button className="link" disabled={!admin.open} onClick={async () => {
        const v = await askText({ title: t("gm.host.title"), value: g.publicHost ?? "" });
        if (v) save.mutate(v);
      }}>
        {t("gm.host.change")}
      </button>
      {g.publicHost && (
        <button className="link ml-3" disabled={!admin.open} onClick={() => save.mutate(null)}>
          {t("gm.host.drop")}
        </button>
      )}
    </p>
  );
}

const LABEL: Record<Tab, MessageKey> = { now: "gm.tab.now", console: "games.console", players: "gm.tab.players", auto: "gm.tab.auto", copies: "gm.tab.copies", hours: "gm.tab.hours", settings: "gm.tab.settings", played: "gm.tab.played" };

function One({ s, g, tab }: { s: GameServer; g: GamesState; tab: Tab }) {
  const t = useT();
  const [, go] = useLocation();
  const admin = useAdmin();
  const on = s.state !== "offline" && s.state !== "unknown";
  // One line to the panel for the curves and the console; none for the pages that do not need it.
  const [kept] = useState(() => s.id);
  const c = useConsole(kept, admin.open && on && (tab === "now" || tab === "console"));
  const tabs = TABS.filter((x) => (x !== "players" || s.kind === "minecraft") && (x !== "settings" || ["minecraft", "palworld", "ark"].includes(s.kind)));
  return (
    <>
      <header className="mb-7">
        <Link href={HOME} className="link -ml-1 mb-3 inline-flex min-h-10 items-center gap-1.5 text-sm">
          <Icon name="back" className="size-4" /> {t("gm.back")}
        </Link>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
          <Logo kind="app" name={GAME[s.kind] || s.name} hint={s.kind} size={52} />
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="display break-words text-[clamp(1.6rem,3.6vw,2.6rem)] leading-tight">{s.name}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-5">
              <State s={s} />
              <Address s={s} />
              {s.disk ? <span className="num text-[13px] text-ivory-400">{t("gm.disk", { n: bytes(s.disk) })}</span> : null}
            </div>
          </div>
          <Power s={s} g={g} />
        </div>
      </header>
      <Tabs label={s.name} value={tab} options={tabs.map((x) => [x, t(LABEL[x])] as const)} onChange={(v) => go(`${HOME}?g=${s.id}&v=${v}`)} />
      {tab === "now" && <Now s={s} c={c} />}
      {tab === "console" && (
        <AdminGate>
          <Console id={s.id} kind={s.kind} on={on} c={c} />
        </AdminGate>
      )}
      {tab === "players" && <Players s={s} />}
      {tab === "auto" && <Auto s={s} />}
      {tab === "copies" && <Copies s={s} />}
      {tab === "hours" && <Hours s={s} />}
      {tab === "played" && <Played s={s} />}
      {tab === "settings" && (
        <AdminGate>
          <Suspense fallback={<Skeleton className="h-72" />}>
            <Settings s={s} />
          </Suspense>
        </AdminGate>
      )}
    </>
  );
}
