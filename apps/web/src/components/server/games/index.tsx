import type { GameServer, GamesState } from "@nocturne/shared";
import { lazy, Suspense, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { askText, copyText, type MenuEntry } from "../../../lib/menu";
import { useMenu } from "../../ContextMenu";
import { Icon } from "../../Icon";
import { Logo } from "../../Logo";
import { Empty, Meter, SectionTitle, Skeleton, Tabs } from "../../ui";
import { AdminGate, bytes, useAdmin } from "../admin";
import { Gate, Panorama } from "../engine/Worlds";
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

/** The game servers: a gate each, and one page for the one that was opened (?g=…&v=…). */
export function GamesView() {
  const t = useT();
  const q = useGames();
  const search = new URLSearchParams(useSearch());
  if (q.isError)
    return (
      <Empty
        title={(q.error as Error).message.includes("not connected") ? t("games.notConnected") : (q.error as Error).message}
        action={
          <Link href="/settings#conn" className="pill-red">
            {t("games.connect")}
          </Link>
        }
      />
    );
  if (!q.data) return <Skeleton className="h-64" />;
  const open = q.data.servers.find((s) => s.id === search.get("g"));
  if (open) return <One key={open.id} s={open} g={q.data} tab={TABS.find((x) => x === search.get("v")) ?? "now"} />;
  return <Gates g={q.data} />;
}

/** Every world behind its gate: the open ones first, then those that sleep. */
function Gates({ g }: { g: GamesState }) {
  const t = useT();
  const [probe, setProbe] = useState<GameServer | null>(null);
  const awake = (s: GameServer) => s.state !== "offline" || moving(s);
  const [up, down] = [g.servers.filter(awake), g.servers.filter((s) => !awake(s))];
  return (
    <>
      {up.length > 0 && (
        <ul className={`grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-12 ${up.length > 1 ? "xl:grid-cols-2" : ""}`}>
          {up.map((s) => (
            <Open key={s.id} s={s} g={g} />
          ))}
        </ul>
      )}
      {!g.servers.length && <Empty title={t("eng.games.none")}>{t("eng.games.noneLead")}</Empty>}
      <Room g={g} probe={probe} />
      {down.length > 0 && (
        <section>
          <SectionTitle>{t("tower.games.asleep")}</SectionTitle>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-10 lg:grid-cols-2">
            {down.map((s) => (
              <Asleep key={s.id} s={s} g={g} onProbe={setProbe} />
            ))}
          </ul>
        </section>
      )}
      <Host g={g} />
    </>
  );
}

/** The machine's memory cut in shares: each game, the rest of the house, what is left. The need of a sleeping one is drawn on it. */
function Room({ g, probe }: { g: GamesState; probe: GameServer | null }) {
  const t = useT();
  if (!g.host) return null;
  const { total, available } = g.host;
  const games = g.servers.filter((s) => s.memory && s.state !== "offline");
  const held = games.reduce((n, s) => n + s.memory!, 0);
  const rest = Math.max(0, total - available - held);
  const need = probe?.needs ?? 0;
  const over = need > available;
  const said = [t("gm.room", { n: bytes(available), m: bytes(total) }), ...games.map((s) => `${s.name} ${bytes(s.memory)}`)].join(", ");
  return (
    <section className="my-12">
      <p className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <span className="title text-[17px] text-ivory-50">{t("gm.room", { n: bytes(available), m: bytes(total) })}</span>
        <span className={`text-sm ${probe && over ? "font-semibold text-crimson-400" : "text-ivory-300"}`} aria-live="polite">
          {probe && need ? t(over ? "eng.game.over" : "eng.game.fits", { name: probe.name, n: bytes(need) }) : held > 0 ? t("gm.roomGames", { n: bytes(held) }) : ""}
        </span>
      </p>
      <div className="e-room" role="img" aria-label={said}>
        {games.map((s) => (
          <span key={s.id} className="e-share" data-of="game" style={{ flex: `${s.memory! / total} 1 0` }} title={`${s.name} ${bytes(s.memory)}`}>
            <span className="truncate">{s.name}</span>
          </span>
        ))}
        <span className="e-share" data-of="rest" style={{ flex: `${rest / total} 1 0` }} title={`${t("eng.game.rest")} ${bytes(rest)}`}>
          <span className="truncate">{t("eng.game.rest")}</span>
        </span>
        <span className="e-share hatch" data-of="free" style={{ flex: `${available / total} 1 0` }}>
          <span className="truncate rounded bg-[#131216] px-1.5 py-0.5">{t("eng.game.free")}</span>
        </span>
        {probe && need > 0 && <i key={probe.id} className="e-need" data-over={over || undefined} style={over ? { right: 0, width: `${Math.min(100, (need / total) * 100)}%` } : { left: `${(1 - available / total) * 100}%`, width: `${(need / total) * 100}%` }} />}
      </div>
    </section>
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

/** What to send a friend: the game, the name of the world, where to knock. */
const invite = (t: ReturnType<typeof useT>, s: GameServer) => void copyText(t("eng.game.invite", { name: s.name, game: GAME[s.kind] || s.name, a: s.address ?? "" }), t("eng.game.invited"));
function useGameMenu(s: GameServer) {
  const t = useT();
  const [, go] = useLocation();
  const at = (v: Tab) => () => go(`${HOME}?g=${s.id}&v=${v}`);
  return useMenu(
    (): MenuEntry[] => [
      { label: t("gm.open"), icon: "play", run: at("now") },
      ...(s.address ? [{ label: t("gm.copy"), icon: "link" as const, run: () => void copyText(s.address!, t("gm.copied")) }, { label: t("eng.game.inviteDo"), icon: "envelope" as const, run: () => invite(t, s) }] : []),
      { label: t("games.console"), icon: "terminal", run: at("console") },
      { label: t("gm.tab.copies"), icon: "relic", run: at("copies") },
      { label: t("gm.tab.hours"), icon: "timeline", run: at("hours") },
    ],
    s.name,
  );
}

function Open({ s, g }: { s: GameServer; g: GamesState }) {
  const t = useT();
  const ago = useAgo();
  return (
    <li className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-5 gap-y-4 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-x-7" {...useGameMenu(s)}>
      <Link href={`${HOME}?g=${s.id}`} className="e-door sm:row-span-2" aria-label={`${t("gm.open")} ${s.name}`}>
        <Gate id={s.id} kind={s.kind} state={s.state} players={s.players ?? 0} />
      </Link>
      <div className="min-w-0">
        <State s={s} />
        <h2 className="title mt-1 text-[clamp(1.35rem,2.4vw,1.9rem)] leading-tight">
          <Link href={`${HOME}?g=${s.id}`} className="text-ivory-50 underline-offset-4 hover:underline">
            {s.name}
          </Link>
        </h2>
        <Address s={s} />
        {s.state === "running" && (
          <p className="mt-1 text-[15px] leading-relaxed text-ivory-200">
            {s.players === null ? t("gm.n.since", { t: span((s.uptime ?? 0) / 60_000) }) : s.players ? `${t("server.g.players", { n: s.max ? `${s.players}/${s.max}` : s.players })}${s.names.length ? ` : ${s.names.join(", ")}` : ""}` : t("server.g.empty", { t: ago(s.emptySince) || "0 min" })}
          </p>
        )}
      </div>
      <div className="col-span-2 sm:col-span-1 sm:self-end">
        {s.state === "running" && (
          <div className="mb-5 grid grid-cols-2 gap-x-6">
            <Use label={t("server.g.cpu")} text={`${Math.round(s.cpu ?? 0)} %`} value={s.limits.cpu ? (s.cpu ?? 0) / s.limits.cpu : (s.cpu ?? 0) / 400} />
            <Use label={t("server.g.mem")} text={s.needs ? `${bytes(s.memory)}/${bytes(s.needs)}` : bytes(s.memory)} value={(s.memory ?? 0) / (s.needs ?? g.host?.total ?? 1)} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Power s={s} g={g} />
          <Link href={`${HOME}?g=${s.id}`} className="pill-ghost">
            {t("gm.open")}
          </Link>
        </div>
      </div>
    </li>
  );
}
/** A world that sleeps, its grate down: what it would need, and the way to wake it. */
function Asleep({ s, g, onProbe }: { s: GameServer; g: GamesState; onProbe: (s: GameServer | null) => void }) {
  const t = useT();
  const full = s.state === "offline" ? crowd(s, g) : null;
  return (
    <li
      className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-5 sm:grid-cols-[9rem_minmax(0,1fr)]"
      onPointerEnter={() => onProbe(s)}
      onPointerLeave={() => onProbe(null)}
      onFocus={() => onProbe(s)}
      onBlur={() => onProbe(null)}
      {...useGameMenu(s)}
    >
      <Link href={`${HOME}?g=${s.id}`} className="e-door self-start" aria-label={`${t("gm.open")} ${s.name}`}>
        <Gate id={s.id} kind={s.kind} state={s.state} />
      </Link>
      <div className="flex min-w-0 flex-col items-start">
        <h3 className="title text-xl leading-tight">
          <Link href={`${HOME}?g=${s.id}`} className="text-ivory-100 underline-offset-4 hover:underline">
            {s.name}
          </Link>
        </h3>
        <Address s={s} />
        {full ? (
          <p className="max-w-[44ch] text-sm leading-relaxed text-ember-400">
            {full.others[0] ? t("gm.crowd.short", { n: bytes(full.needs), l: bytes(full.left), o: full.others[0].name, u: bytes(full.others[0].memory) }) : t("gm.crowd.alone", { n: bytes(full.needs), l: bytes(full.left) })}
          </p>
        ) : (
          <p className="max-w-[44ch] text-sm leading-relaxed text-ivory-300">
            {s.needs ? t("gm.fits", { n: bytes(s.needs) }) : ""} {s.rule.autoStop ? t("gm.stopsAlone", { n: s.rule.autoStop }) : ""}
          </p>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
          <Power s={s} g={g} />
          <Link href={`${HOME}?g=${s.id}`} className="pill-ghost">
            {t("gm.open")}
          </Link>
        </div>
      </div>
    </li>
  );
}
function Use({ label, text, value }: { label: string; text: string; value: number }) {
  return (
    <div>
      <p className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-2 text-[13px] text-ivory-300">
        {label}
        <span className="num whitespace-nowrap text-ivory-100">{text}</span>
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
    <p className="mt-12 text-[13px] leading-relaxed text-ivory-400">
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
        <div className="grid items-center gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="e-vista">
            <Panorama kind={s.kind} players={s.state === "running" ? (s.players ?? 0) : 0} on={s.state === "running"} />
          </div>
          <div className="min-w-0">
            <State s={s} />
            <div className="mt-2 flex items-center gap-4">
              <Logo kind="app" name={GAME[s.kind] || s.name} hint={s.kind} size={48} />
              <h2 className="display min-w-0 break-words text-[clamp(1.6rem,3vw,2.4rem)] leading-tight">{s.name}</h2>
            </div>
            <div className="mb-5 mt-2 flex flex-wrap items-center gap-x-5">
              <Address s={s} />
              {s.address && (
                <button className="link min-h-10 text-[13px]" onClick={() => invite(t, s)}>
                  {t("eng.game.inviteDo")}
                </button>
              )}
              {s.disk ? <span className="num text-[13px] text-ivory-300">{t("gm.disk", { n: bytes(s.disk) })}</span> : null}
            </div>
            <Power s={s} g={g} />
          </div>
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
