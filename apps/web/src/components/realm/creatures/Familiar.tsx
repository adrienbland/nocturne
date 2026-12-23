import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { translate, useT } from "../../../i18n";
import { askText } from "../../../lib/menu";
import { useActiveFocus, useBosses, useDeadlines, useRpg } from "../../../lib/queries";
import { sound } from "../../../lib/sound";
import { useMenu } from "../../ContextMenu";
import { life, onceToday, typing, useLife } from "../alive";
import { hear, tell } from "../moments";
import { CRIMSON, MAGIC } from "../palette";
import { pick, type Line } from "./lines";
import { ACT_NAMES, roost, type ActName, type Roost } from "./roost";
import { expose } from "./try";
import "./creatures.css";

/**
 * The familiar: a bat that hangs from the top bar. It sleeps when nothing happens, answers what you
 * do, and talks when it is petted. What it remembers (its name, the pats, whether it was sent to bed)
 * stays on this device.
 */
interface Memory {
  name?: string;
  pets?: number;
  bed?: boolean;
}
const KEY = "nocturne.familiar";
const recall = (): Memory => {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? "{}") as Memory) ?? {};
  } catch {
    return {};
  }
};

export function Familiar() {
  const t = useT();
  const alive = useLife();
  const [memory, setMemory] = useState(recall);
  const [said, setSaid] = useState<{ text: string; id: number; room: number } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bat = useRef<Roost | null>(null);
  const pats = useRef<number[]>([]);
  const broken = useRef(0);
  const hush = useRef(0);
  const { data: rpg } = useRpg();
  const { data: deadlines } = useDeadlines();
  const { data: bosses } = useBosses();
  const { data: focus } = useActiveFocus();
  const name = memory.name || t("bat.name");

  const keep = useCallback((m: Memory) => {
    const next = { ...recall(), ...m };
    localStorage.setItem(KEY, JSON.stringify(next));
    setMemory(next);
  }, []);
  const say = useCallback((line: Line) => {
    const text = translate(line.key, line.vars);
    const c = canvas.current?.parentElement?.getBoundingClientRect();
    setSaid({ text, id: Date.now(), room: Math.max(150, (c?.left ?? 300) - 14) });
    clearTimeout(hush.current);
    hush.current = window.setTimeout(() => setSaid(null), 2400 + text.length * 52);
  }, []);
  useEffect(() => () => clearTimeout(hush.current), []);

  useEffect(() => {
    const b = roost(canvas.current!);
    bat.current = b;
    return () => {
      b.stop();
      bat.current = null;
    };
  }, []);
  useEffect(() => bat.current?.wake(), [alive]);

  // what weighs on it
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => !document.hidden && tick((n) => n + 1), 60_000);
    return () => clearInterval(id);
  }, []);
  const running = focus?.status === "running" && Date.parse(focus.endsAt) > Date.now() ? focus : null;
  const late = Boolean(bosses?.some((b) => !b.defeated && b.dueAt && Date.parse(b.dueAt) < Date.now()));
  const bed = Boolean(memory.bed);
  useEffect(() => {
    bat.current?.set({
      bed,
      uneasy: late,
      // one session out of two, it reads
      focus: running ? { from: Date.parse(running.startedAt), to: Date.parse(running.endsAt), read: running.id.charCodeAt(running.id.length - 1) % 2 === 1 } : null,
    });
  }, [bed, late, running?.id, running?.endsAt, alive]);
  useEffect(() => {
    if (late && !bed && life() === 2 && onceToday("bat.late")) bat.current?.perform("bristle");
  }, [late, bed]);

  // what happens in the app
  useEffect(
    () =>
      hear((m) => {
        const b = bat.current;
        if (!b || recall().bed || life() === 0) return;
        const roams = life() === 2;
        const great = (line: Line) => (say(line), roams ? loop(b) : (b.wake(), b.perform("cheer")));
        switch (m.kind) {
          case "stamp":
            if (m.undone) return b.wake(), b.perform("sulk");
            if (!m.at || !roams) return b.wake(), b.perform("ear");
            b.fly([{ x: Math.min(innerWidth - 24, Math.max(24, m.at.x)), y: Math.min(innerHeight - 24, Math.max(70, m.at.y)) - 14 }], {
              carry: m.stat ? MAGIC[m.stat][0] : CRIMSON,
              back: () => b.perform("swallow"),
            });
            return;
          case "blow":
            return b.wake(), b.perform("bristle");
          case "slain":
            return great({ key: "bat.slain", vars: { boss: m.boss } });
          case "level":
            return great(m.newRank ? { key: "bat.newrank", vars: { rank: translate(`rank.${m.rank}` as "rank.Watcher") } } : { key: "bat.level", vars: { n: m.level } });
          case "relic":
            return great({ key: "bat.relic" });
          case "machine":
            if (m.good) return;
            broken.current = Date.now();
            return b.wake(), b.perform("sad");
          case "focus":
            b.wake();
            if (m.state === "done") b.perform("cheer");
            else if (m.state === "cancel") b.perform("sulk");
        }
      }),
    [say],
  );

  // midnight: its hour. Once.
  useEffect(() => {
    let id = 0;
    const arm = () => {
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
      id = window.setTimeout(
        () => {
          if (new Date().getHours() === 0 && new Date().getMinutes() < 2 && life() === 2 && !document.hidden && !typing() && !recall().bed && onceToday("bat.midnight")) {
            say({ key: "bat.midnight" });
            loop(bat.current);
          }
          arm();
        },
        Math.min(next + 400, 2_000_000_000),
      );
    };
    arm();
    return () => clearTimeout(id);
  }, [say]);

  const pet = useCallback(() => {
    const b = bat.current;
    if (!b || b.busy()) return;
    tell({ kind: "familiar", how: "pet" });
    const now = performance.now();
    pats.current = [...pats.current.filter((p) => now - p < 7000), now];
    const m = recall();
    const pets = (m.pets ?? 0) + 1;
    keep({ pets });
    if (m.bed) return b.pet(), say({ key: `bat.bed.${1 + (pets % 3)}` as "bat.bed.1" });
    if (pats.current.length >= 9 && life() > 0) {
      pats.current = [];
      setSaid(null);
      sound.play("squeak");
      return b.tumble(() => say({ key: "bat.fell" }));
    }
    b.pet();
    sound.play("squeak");
    if (pats.current.length === 6) return say({ key: "bat.enough" });
    // it does not answer every single time when hurried
    if (pats.current.length > 1 && pats.current.length % 2 === 0) return;
    if (pets === 100 || pets === 1000) return say({ key: `bat.pets.${pets}` as "bat.pets.100" });
    say(pick({ now: new Date(), rpg, deadlines, bosses, focus: running, broken: Date.now() - broken.current < 180_000, snake: life() === 2 && matchMedia("(hover: hover) and (pointer: fine)").matches }));
  }, [rpg, deadlines, bosses, running, keep, say]);

  const call = useCallback(() => {
    const b = bat.current;
    if (!b) return;
    tell({ kind: "familiar", how: "call" });
    if (!b.fly([{ x: innerWidth / 2, y: innerHeight * 0.45 }], { hover: 0.9, back: () => say({ key: "bat.called" }) })) say({ key: "bat.called" });
  }, [say]);
  const menu = useMenu(
    () => [
      { label: t("bat.menu.pet"), icon: "relic", run: pet },
      !bed && { label: t("bat.menu.call"), icon: "play", run: call },
      { label: t(bed ? "bat.menu.wake" : "bat.menu.bed"), icon: "stars", run: () => (keep({ bed: !bed }), say({ key: bed ? "bat.bed.up" : "bat.bed.go" })) },
      "sep",
      {
        label: t("bat.menu.rename"),
        icon: "note",
        run: () =>
          void askText({ title: t("bat.rename"), value: name }).then((v) => {
            const next = v?.trim().slice(0, 24);
            if (!next) return;
            keep({ name: next });
            say({ key: "bat.named", vars: { name: next } });
            bat.current?.wake();
            bat.current?.perform("giggle");
          }),
      },
    ],
    name,
  );

  useEffect(
    () =>
      expose("familiar", (act?: string, x?: number, y?: number) => {
        const b = bat.current;
        if (!b) return ACT_NAMES;
        if (act === "fly") return b.fly([{ x: x ?? innerWidth / 2, y: y ?? innerHeight / 2 }], { carry: MAGIC.arcana[0], back: () => b.perform("swallow") });
        if (act === "loop") return loop(b);
        if (act === "tumble") return b.tumble(() => say({ key: "bat.fell" }));
        if (act === "midnight") return say({ key: "bat.midnight" }), loop(b);
        if (act === "sleep") return b.sleep();
        if (act === "wake") return b.wake();
        if (act && (ACT_NAMES as string[]).includes(act)) return b.wake(), b.perform(act as ActName, x, y);
        return [...ACT_NAMES, "fly", "loop", "tumble", "midnight", "sleep", "wake"];
      }),
    [say],
  );
  const label = useMemo(() => t("bat.label", { name }), [t, name]);

  return (
    <div className="familiar relative flex min-w-[2.5rem] flex-1 justify-end self-stretch md:mr-5">
      {said && (
        <p key={said.id} role="status" className="familiar-says" style={{ maxWidth: said.room }}>
          <span>{said.text}</span>
        </p>
      )}
      <button
        type="button"
        className="familiar-perch relative h-full w-10 shrink-0 md:w-11"
        aria-label={label}
        title={name}
        onClick={pet}
        onPointerEnter={(e) => e.pointerType === "mouse" && bat.current?.hover(true)}
        onPointerMove={() => bat.current?.look()}
        onPointerLeave={() => bat.current?.hover(false)}
        {...menu}
      >
        <canvas ref={canvas} aria-hidden="true" />
      </button>
    </div>
  );
}

/** Three turns of the bar for a great moment. */
function loop(b: Roost | null) {
  if (!b) return;
  const { x, y } = b.perch();
  const r = Math.min(150, innerWidth / 4);
  const ok = b.fly(
    [
      { x: x - r, y: y + 90 },
      { x: Math.min(innerWidth - 30, x + r * 0.7), y: y + 60 },
      { x: x - r * 0.8, y: y + 130 },
    ],
    { hover: 0, back: () => b.perform("cheer") },
  );
  if (!ok) (b.wake(), b.perform("cheer"));
}
