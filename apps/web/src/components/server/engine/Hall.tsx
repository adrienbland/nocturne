import type { Container, ContainerLinks, ContainerStats } from "@nocturne/shared";
import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useT } from "../../../i18n";
import { sound } from "../../../lib/sound";
import type { MenuEntry } from "../../../lib/menu";
import { useMenu } from "../../ContextMenu";
import { Logo } from "../../Logo";
import { calmMotion } from "../../../lib/transition";
import { life } from "../../realm/alive";
import { sparks } from "../../realm/air/touch";
import { bytes } from "../admin";
import { Tick, tone } from "../docker/common";
import { useAgo } from "../kit";
import { type Glow, Lantern } from "./pieces";
import { lng } from "./lng";

/*
 * The hall of the lanterns: one iron beam a group, one lantern a container. The oil is its memory, the
 * flame its processor. Under the hand, or the focus, ropes run to what it needs and from what needs it,
 * and the rest of the hall steps back.
 */
export interface Bay {
  key: string;
  name: string;
  list: Container[];
}
interface Props {
  bays: Bay[];
  stats?: ContainerStats;
  links?: ContainerLinks;
  names: (c: Container) => string;
  picked: Set<string> | null;
  only: string | null;
  onPick: (names: string[], on: boolean) => void;
  onOpen: (c: Container) => void;
  onGroup: (g: string | null) => void;
  menu: (c: Container) => MenuEntry[];
}
type Tie = { name: string; how: "needs" | "wanted" };
const tiesOf = (name: string, links?: ContainerLinks): Tie[] =>
  !links
    ? []
    : [
        ...(links[name] ?? []).map((l) => ({ name: l.name, how: "needs" as const })),
        ...Object.entries(links)
          .filter(([, l]) => l.some((x) => x.name === name))
          .map(([n]) => ({ name: n, how: "wanted" as const })),
      ];

export function Hall({ bays, stats, links, names, picked, only, onPick, onOpen, onGroup, menu }: Props) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState<string | null>(null);
  const [ropes, setRopes] = useState<{ d: string; how: Tie["how"] }[]>([]);
  const top = Math.max(1, ...Object.values(stats ?? {}).map((s) => s.mem));
  const ties = near && !picked ? tiesOf(near, links) : [];
  const tied = new Set(ties.map((x) => x.name));

  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !ties.length) return setRopes((r) => (r.length ? [] : r));
    const b = el.getBoundingClientRect();
    const spot = (n: string) => {
      const x = el.querySelector(`[data-c="${CSS.escape(n)}"] .e-lantern`)?.getBoundingClientRect();
      return x && { x: x.left - b.left + x.width / 2, y: x.top - b.top + x.height * 0.5 };
    };
    const from = spot(near!);
    if (!from) return;
    setRopes(
      ties.flatMap((k) => {
        const to = spot(k.name);
        if (!to) return [];
        const sag = 26 + Math.hypot(to.x - from.x, to.y - from.y) * 0.16;
        return [{ how: k.how, d: `M${from.x.toFixed(0)} ${from.y.toFixed(0)}C${(from.x + (to.x - from.x) * 0.3).toFixed(0)} ${(from.y + sag).toFixed(0)} ${(from.x + (to.x - from.x) * 0.7).toFixed(0)} ${(to.y + sag).toFixed(0)} ${to.x.toFixed(0)} ${to.y.toFixed(0)}` }];
      }),
    );
  }, [near, links, !!picked]); // eslint-disable-line react-hooks/exhaustive-deps

  const under = (e: { target: EventTarget }) => setNear((e.target as HTMLElement).closest<HTMLElement>("[data-c]")?.dataset.c ?? null);
  const said = near && ties.length > 0;
  return (
    <div
      ref={box}
      className="e-hall"
      data-near={said ? "" : undefined}
      onPointerOver={(e) => e.pointerType === "mouse" && under(e)}
      onPointerLeave={() => setNear(null)}
      onFocus={(e) => e.target.matches(":focus-visible") && under(e)}
      onBlur={() => setNear(null)}
    >
      {bays.map((b) => {
        const mem = b.list.reduce((a, c) => a + (stats?.[c.name]?.mem ?? 0), 0);
        return (
          <section key={b.key} className="e-bay" style={{ "--n": b.list.length } as CSSProperties} aria-label={b.name}>
            <h3 className="e-beam">
              {picked && b.list.length > 1 && <Tick checked={b.list.every((c) => picked.has(c.name))} onChange={(on) => onPick(b.list.map((c) => c.name), on)} label={t("dk.bulk.group")} />}
              <button type="button" className="e-plaque e-plaque-key" aria-pressed={only === b.key} title={t("tower.wallHint")} onClick={() => onGroup(only === b.key ? null : b.key)}>
                <span className="truncate">{b.name}</span>
                {mem > 0 && <span className="num shrink-0 font-medium">{bytes(mem)}</span>}
              </button>
            </h3>
            <ul>
              {b.list.map((c, i) => (
                <Hung
                  key={c.name}
                  c={c}
                  label={names(c)}
                  s={stats?.[c.name]}
                  top={top}
                  i={i}
                  tied={near === c.name || tied.has(c.name)}
                  picked={picked ? picked.has(c.name) : null}
                  onPress={() => (picked ? onPick([c.name], !picked.has(c.name)) : onOpen(c))}
                  menu={menu}
                />
              ))}
            </ul>
          </section>
        );
      })}
      <svg className="e-ropes" aria-hidden="true">
        {ropes.map((r) => (
          <g key={r.d}>
            <path d={r.d} className="e-rope-back" />
            <path d={r.d} className={`e-rope is-${r.how}`} pathLength={1} />
          </g>
        ))}
      </svg>
      {said && (
        <div className="e-ties" aria-hidden="true">
        <p>
          {(["needs", "wanted"] as const).map((how) => {
            const list = ties.filter((x) => x.how === how).map((x) => x.name);
            return list.length ? (
              <span key={how} className={`is-${how}`}>
                <i />
                {t(how === "needs" ? "eng.hall.needs" : "eng.hall.wanted", { names: list.join(", ") })}
              </span>
            ) : null;
          })}
        </p>
        </div>
      )}
    </div>
  );
}

const glowOf = (c: Container): Glow => (c.state === "paused" ? "paused" : tone(c));
/** Memory against its limit, or against the biggest: roots, so that a small one still shows. */
export const oilOf = (c: Pick<Container, "memLimit">, s: ContainerStats[string] | undefined, top: number) => (!s ? 0 : c.memLimit ? s.mem / c.memLimit : Math.sqrt(s.mem / top) * 0.9);
export const heatOf = (s?: ContainerStats[string]) => (s ? Math.min(1, Math.sqrt(s.cpu)) : 0);

const Hung = memo(
  function Hung({ c, label, s, top, i, tied, picked, onPress, menu }: { c: Container; label: string; s?: ContainerStats[string]; top: number; i: number; tied: boolean; picked: boolean | null; onPress: () => void; menu: Props["menu"] }) {
    const t = useT();
    const ago = useAgo();
    const el = useRef<HTMLLIElement>(null);
    const glow = glowOf(c);
    const was = useRef(glow);
    // Lit again: the flame catches, and one sees which one it was.
    useEffect(() => {
      const back = glow === "on" && was.current !== "on" && was.current !== "wait";
      was.current = glow;
      if (!back || !el.current || !life()) return;
      const r = el.current.querySelector(".e-lantern")!.getBoundingClientRect();
      sound.play("rune");
      if (calmMotion() || r.bottom < 0 || r.top > innerHeight) return;
      sparks(r.left + r.width / 2, r.top + r.height * 0.6, ["#ffe9b4", "#f6b75c", "#ef8b3c"], 34);
      el.current.querySelector(".e-halo")?.animate([{ transform: "scale(.3)", opacity: 1 }, { transform: "scale(1.9)", opacity: 1, offset: 0.4 }, { transform: "none" }], { duration: 1100, easing: "cubic-bezier(.2,.8,.2,1)" });
    }, [glow]);
    const props = useMenu(() => menu(c), label);
    const state = c.state === "running" ? t("server.c.since", { t: ago(c.startedAt) }) : c.state === "paused" ? t("server.c.paused") : c.finishedAt && c.state === "exited" ? t("server.c.stopped", { t: ago(c.finishedAt) }) : c.state;
    return (
      <li ref={el} className="e-hung" data-c={c.name} data-tied={tied || undefined} style={{ "--drop": `${[14, 30, 20, 38, 24][i % 5]}px` } as CSSProperties}>
        <button type="button" onClick={onPress} aria-pressed={picked ?? undefined} aria-label={`${label}, ${c.health === "unhealthy" ? t("server.c.sick") : state}${s ? `, ${bytes(s.mem)}, ${Math.round(s.cpu * 100)} %` : ""}`} {...props}>
          <span className="e-chain" aria-hidden="true" />
          <span className="e-swing">
            <Lantern glow={glow} fill={oilOf(c, s, top)} heat={heatOf(s)} seed={i} />
            <span className="e-hung-logo">
              <Logo kind="app" name={label} hint={`${c.image} ${c.project ?? ""}`} size={26} />
            </span>
            {picked !== null && (
              <span className="e-tag" data-on={picked || undefined} aria-hidden="true">
                {picked && (
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3.500 8.500l3 3 6-7" />
                  </svg>
                )}
              </span>
            )}
          </span>
          <span className="e-hung-name">{label}</span>
          <span className={`e-hung-say num ${glow === "bad" ? "is-bad" : ""}`}>{glow === "bad" ? (c.health === "unhealthy" ? t("server.c.sick") : t("eng.hall.fell")) : s ? `${bytes(s.mem)}, ${(s.cpu * 100).toLocaleString(lng(), { maximumFractionDigits: s.cpu < 0.1 ? 1 : 0 })} %` : state}</span>
        </button>
      </li>
    );
  },
  (a, b) => a.c === b.c && a.s === b.s && a.top === b.top && a.tied === b.tied && a.picked === b.picked && a.label === b.label && a.i === b.i,
);
