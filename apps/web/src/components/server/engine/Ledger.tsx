import type { Container, ContainerStats } from "@nocturne/shared";
import { useMemo, useState } from "react";
import { useT, type MessageKey } from "../../../i18n";
import type { MenuEntry } from "../../../lib/menu";
import { useMinWidth } from "../../../lib/ui";
import { MenuButton, useMenu } from "../../ContextMenu";
import { Logo } from "../../Logo";
import { FlipList } from "../../ui";
import { bytes } from "../admin";
import { Tick, tone } from "../docker/common";
import { StateDot, useAgo } from "../kit";
import { lng } from "./lng";

/** The same containers as a book that sorts itself: who takes most, who has just moved, who is oldest. */
type Key = "name" | "cpu" | "mem" | "net" | "since";
const HEAD: [Key, MessageKey][] = [
  ["name", "eng.led.name"],
  ["cpu", "tower.byCpu"],
  ["mem", "tower.byMem"],
  ["net", "eng.led.net"],
  ["since", "eng.led.since"],
];
interface Props {
  list: Container[];
  stats?: ContainerStats;
  names: (c: Container) => string;
  picked: Set<string> | null;
  onPick: (names: string[], on: boolean) => void;
  onOpen: (c: Container) => void;
  menu: (c: Container) => MenuEntry[];
}
export function Ledger({ list, stats, names, picked, onPick, onOpen, menu }: Props) {
  const t = useT();
  const wide = useMinWidth(860);
  const [by, setBy] = useState<Key>("mem");
  const [up, setUp] = useState(false);
  const moved = (c: Container) => Date.parse((c.state === "running" ? c.startedAt : c.finishedAt) ?? "") || 0;
  const value = (c: Container, k: Key) => {
    const s = stats?.[c.name];
    return k === "cpu" ? (s?.cpu ?? -1) : k === "mem" ? (s?.mem ?? -1) : k === "net" ? (s ? s.rx + s.tx : -1) : moved(c);
  };
  const rows = useMemo(() => {
    const l = [...list].sort((a, b) => (by === "name" ? names(a).localeCompare(names(b)) : value(b, by) - value(a, by)) || a.name.localeCompare(b.name));
    return up ? l.reverse() : l;
  }, [list, stats, by, up]); // eslint-disable-line react-hooks/exhaustive-deps
  const max = { cpu: Math.max(0.01, ...list.map((c) => value(c, "cpu"))), mem: Math.max(1, ...list.map((c) => value(c, "mem"))), net: Math.max(1, ...list.map((c) => value(c, "net"))) };
  const sort = (k: Key) => (k === by ? setUp(!up) : (setBy(k), setUp(false)));
  return (
    <div role="table" aria-label={t("nav.containers")} className="e-led" data-wide={wide || undefined}>
      <div role="row" className="e-led-head scrollbar-none">
        {picked && <span />}
        {HEAD.map(([k, label]) => (
          <span key={k} role="columnheader" aria-sort={by === k ? (up === (k !== "name") ? "ascending" : "descending") : "none"}>
            <button type="button" onClick={() => sort(k)} data-on={by === k || undefined}>
              {t(label)}
              <svg viewBox="0 0 10 10" aria-hidden="true" style={{ transform: up ? "rotate(180deg)" : undefined }}>
                <path d="M1.500 3.500 5 7.500 8.500 3.500Z" fill="currentColor" />
              </svg>
            </button>
          </span>
        ))}
      </div>
      <FlipList as="div" role="rowgroup">
        {rows.map((c) => (
          <Line key={c.name} c={c} s={stats?.[c.name]} label={names(c)} by={by === "name" ? "mem" : by} wide={wide} max={max} picked={picked ? picked.has(c.name) : null} onPick={(on) => onPick([c.name], on)} onOpen={() => onOpen(c)} menu={menu} />
        ))}
      </FlipList>
    </div>
  );
}

function Line({ c, s, label, by, wide, max, picked, onPick, onOpen, menu }: { c: Container; s?: ContainerStats[string]; label: string; by: Exclude<Key, "name">; wide: boolean; max: { cpu: number; mem: number; net: number }; picked: boolean | null; onPick: (on: boolean) => void; onOpen: () => void; menu: Props["menu"] }) {
  const t = useT();
  const ago = useAgo();
  const props = useMenu(() => menu(c), label);
  const cell = (k: Exclude<Key, "name">) => {
    if (k === "since") return <span className="num">{ago(c.state === "running" ? c.startedAt : c.finishedAt)}</span>;
    if (!s) return <span className="text-ivory-600">–</span>;
    const v = k === "net" ? s.rx + s.tx : s[k];
    return (
      <>
        <span className="num">{k === "cpu" ? `${(v * 100).toLocaleString(lng(), { maximumFractionDigits: 1 })} %` : bytes(v)}</span>
        <span className="e-led-bar" style={{ transform: `scaleX(${Math.max(0.01, v / max[k])})` }} aria-hidden="true" />
      </>
    );
  };
  return (
    <div role="row" className="e-led-row" {...props}>
      {picked !== null && <Tick checked={picked} onChange={onPick} label={label} />}
      <span role="cell" className="min-w-0">
        <button type="button" className="group flex min-h-12 w-full min-w-0 items-center gap-3 py-1.5 text-left" onClick={picked === null ? onOpen : () => onPick(!picked)}>
          <StateDot tone={tone(c)} />
          <Logo kind="app" name={label} hint={`${c.image} ${c.project ?? ""}`} size={26} />
          <span className="min-w-0">
            <span className={`block truncate text-[15px] group-hover:text-ivory-50 ${c.state === "running" ? "text-ivory-100" : "text-ivory-400"}`}>{label}</span>
            <span className="block truncate text-[12.500px] text-ivory-500">
              {tone(c) === "bad" ? <span className="font-semibold text-crimson-400">{c.health === "unhealthy" ? t("server.c.sick") : t("eng.hall.fell")}</span> : c.state === "paused" ? t("server.c.paused") : c.image.replace(/^.*\/(?=[^/]+$)/, "")}
            </span>
          </span>
        </button>
      </span>
      {(wide ? (["cpu", "mem", "net", "since"] as const) : [by]).map((k) => (
        <span key={k} role="cell" className="e-led-cell">
          {cell(k)}
        </span>
      ))}
      {picked === null && <MenuButton build={() => menu(c)} label={t("eng.more")} className="e-led-more" />}
    </div>
  );
}
