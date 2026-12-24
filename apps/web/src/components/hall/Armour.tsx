import type { RpgProfile, RpgStat } from "@nocturne/shared";
import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { useT, type MessageKey } from "../../i18n";
import { todayLocal } from "../../lib/date";
import { sound } from "../../lib/sound";
import { useLife } from "../realm/alive";
import { ageOf } from "../realm/creatures/beasts/ages";
import { arch, disc, fill, hatch, masonry, poly, shade, stroke, within, type G } from "../realm/sanctuary/pen";
import { WornRelics } from "../realm/secrets/WornRelics";
import { StatGlyph } from "../StatGlyph";
import { Meter, STATS } from "../ui";
import { number, pace, useChronicle } from "./data";
import { Drawing } from "./Drawing";
import { drawHero, HERO_BOX, kitOf, PARTS } from "./hero";

/** The niche they stand in: an arch cut in the wall, a round step, the light that falls from the left. */
function niche(g: G) {
  const out = arch(-262, -30, 524, 640, 0.5);
  masonry(g, -340, -720, 680, 720, { seed: 11, row: 34, fill: "#201d22", line: "#100f12", lit: "#4b474e", w: 1.4 });
  fill(g, out, "#4a464d", "#0b0b0d", 3);
  within(g, out, () => {
    for (let k = 1; k < 22; k++) for (const s of [-1, 1]) stroke(g, [s * 262, -30 - k * 34, s * 224, -26 - k * 34], "#17161a", 1.8);
    shade(g, 222, -680, 44, 660, "right", { gap: 2.4, w: 1.7, fade: 1.1 });
    g.strokeStyle = "#a09a9f";
    g.lineWidth = 1.6;
    g.stroke(arch(-257, -28, 514, 634, 0.5));
  });
  const inn = arch(-222, -30, 444, 596, 0.5);
  fill(g, inn, "#100e12", "#0b0b0d", 2.6);
  within(g, inn, () => {
    const l = g.createRadialGradient(0, -360, 40, 0, -320, 380);
    l.addColorStop(0, "rgba(160,44,62,.62)");
    l.addColorStop(0.5, "rgba(84,24,36,.42)");
    l.addColorStop(1, "rgba(10,8,10,0)");
    g.fillStyle = l;
    g.fillRect(-230, -640, 460, 640);
    // Rays cut in the stone, from behind the head.
    for (let i = 0; i < 90; i++) {
      const a = (i / 90) * Math.PI * 2;
      const r0 = i % 2 ? 236 : 214;
      stroke(g, [Math.cos(a) * r0, -330 + Math.sin(a) * r0, Math.cos(a) * 460, -330 + Math.sin(a) * 460], "rgba(232,140,150,.17)", i % 6 ? 1 : 2);
    }
    // The beam.
    const b = g.createLinearGradient(-200, -560, 120, -20);
    b.addColorStop(0, "rgba(214,220,246,.3)");
    b.addColorStop(1, "rgba(214,220,246,0)");
    fill(g, poly([-226, -560, -120, -610, 190, -20, -60, -20]), b as unknown as string);
    shade(g, 150, -640, 80, 640, "right", { gap: 3, w: 1.8, fade: 1.09, c: "#060507" });
  });
  // The step.
  for (const [w, y, h] of [[330, -4, 30], [270, -28, 26]] as const) {
    fill(g, disc(0, y + h, w, 26), "#29262c", "#0b0b0d", 2);
    fill(g, poly([-w, y, w, y, w, y + h, -w, y + h]), "#3f3b42", "#0b0b0d", 2);
    hatch(g, poly([-w, y, w, y, w, y + h, -w, y + h]), [-w, y, w * 2, h], { a: 1.2, gap: 5, w: 1.1, c: "#1b191e" });
    fill(g, disc(0, y, w, 24), "#67626a", "#0b0b0d", 2);
    g.strokeStyle = "#cbc3b8";
    g.lineWidth = 1.6;
    g.beginPath();
    g.ellipse(0, y, w - 2, 22.500, 0, Math.PI * 0.95, Math.PI * 1.75);
    g.stroke();
  }
}

const TICKS = 72;
/** The ring behind them: a tick for each part of the level, cast when it is won. */
function Ring({ value }: { value: number }) {
  return (
    <svg viewBox="-250 -250 500 500" className="hero-ring" aria-hidden="true">
      {Array.from({ length: TICKS }, (_, i) => {
        const a = (i / TICKS) * Math.PI * 2 - Math.PI / 2;
        const on = i < Math.round(value * TICKS);
        const r = i % 6 === 0 ? 232 : 224;
        return <line key={i} x1={Math.cos(a) * 200} y1={Math.sin(a) * 200} x2={Math.cos(a) * r} y2={Math.sin(a) * r} data-on={on || undefined} style={{ "--i": i } as CSSProperties} />;
      })}
      <circle r="192" />
      <circle r="240" />
    </svg>
  );
}

/** The character standing in their armour, and the four pieces of it. */
export function Armour({ p, stat, onStat }: { p: RpgProfile; stat: RpgStat | null; onStat: (s: RpgStat | null) => void }) {
  const t = useT();
  const life = useLife();
  const chronicle = useChronicle().data;
  const [trying, setTrying] = useState<RpgStat | null>(null);
  const [beats, setBeats] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const kit = kitOf(p.stats);
  const shown = trying ? { ...kit, [trying]: Math.min(4, kit[trying] + 1) } : kit;
  const id = Object.values(shown).join("");
  const progress = p.essence / p.nextLevelEssence;
  const left = p.nextLevelEssence - p.essence;
  const daily = chronicle ? pace(chronicle.days, todayLocal()) : 0;
  const days = daily > 0 ? Math.ceil(left / daily) : null;

  /** The niche and the one who stands in it do not move together: that is what makes it deep. */
  const lean = (e: PointerEvent<HTMLDivElement>) => {
    if (!life || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    box.current?.style.setProperty("--lx", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    box.current?.style.setProperty("--ly", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  };
  const pick = (s: RpgStat) => (sound.play("anvil"), onStat(stat === s ? null : s));

  return (
    <section className="hero-stage" aria-label={t("hall.armour")}>
      <div className="hero-words">
        <p className="voice text-xl text-ivory-300">{t("home.level", { n: p.level })}</p>
        {/* the rank's name fills up on the way to the next level */}
        <p className="wounded display hero-rank" style={{ "--hp": `${Math.round(progress * 100)}%`, "--n": t(`rank.${p.rank}`).length } as CSSProperties}>
          {t(`rank.${p.rank}`)}
        </p>
        <p className="mt-5 text-[15px] text-ivory-200">{t("home.toNext", { n: number(left), level: p.level + 1 })}</p>
        {days !== null && <p className="mt-1 text-[15px] text-ivory-400">{days <= 1 ? t("hall.paceSoon") : days > 400 ? t("hall.paceFar", { n: Math.round(daily) }) : t("hall.pace", { n: Math.round(daily), d: days })}</p>}
        {p.streakDays > 0 && (
          <p className="mt-6 flex items-baseline gap-2.5">
            <span className="figure text-[3.2rem] text-ivory-50">{p.streakDays}</span>
            <span className="text-[15px] text-ivory-300">{t("hall.streak")}</span>
          </p>
        )}
        <WornRelics className="mt-6" size="size-[4.6rem]" />
      </div>

      <div ref={box} className="hero-niche" onPointerMove={lean} onPointerLeave={() => (box.current?.style.setProperty("--lx", "0"), box.current?.style.setProperty("--ly", "0"))} data-on={stat ?? undefined}>
        <Drawing id="niche" box={[-340, -700, 680, 760]} draw={niche} className="hero-wall w-full" />
        <Ring value={progress} />
        <div className="hero-body" key={trying ? `t${id}` : "own"} data-trying={trying ?? undefined}>
          <Drawing id={id} box={HERO_BOX} draw={(g) => drawHero(g, shown)} className="w-full" label={t("hall.armourSaid", { rank: t(`rank.${p.rank}`), list: STATS.map((s) => t(`piece.${s}.${kit[s]}` as MessageKey)).join(", ") })} />
          {STATS.map((s) => {
            const [x, y, w, h] = PARTS[s];
            const [bx, by, bw, bh] = HERO_BOX;
            return (
              <button
                key={s}
                type="button"
                className="hero-part"
                data-stat={s}
                aria-pressed={stat === s}
                aria-label={`${t(`stat.${s}`)}: ${t(`piece.${s}.${kit[s]}` as MessageKey)}`}
                style={{ left: `${((x - w - bx) / bw) * 100}%`, top: `${((y - h - by) / bh) * 100}%`, width: `${((2 * w) / bw) * 100}%`, height: `${((2 * h) / bh) * 100}%` }}
                onClick={() => pick(s)}
              />
            );
          })}
          <button type="button" tabIndex={-1} aria-hidden="true" className="hero-heart" key={`h${beats}`} data-beat={beats || undefined} onClick={() => (setBeats(beats + 1), sound.play(beats % 5 === 4 ? "breath" : "drop"))} />
        </div>
      </div>

      <ul className="hero-pieces">
        {STATS.map((s) => {
          const age = ageOf(p.stats[s]);
          const next = age.next === null ? null : t(`piece.${s}.${age.stage + 1}` as MessageKey);
          const on = stat === s;
          return (
            <li key={s} className="hero-piece" data-on={on || undefined}>
              <button type="button" className="hero-pick" aria-expanded={on} onClick={() => pick(s)}>
                <span className="flex items-center gap-2 text-[13.5px] text-ivory-300">
                  <StatGlyph stat={s} className="size-3.5" />
                  {t(`stat.${s}`)}
                </span>
                <span className="mt-1 flex items-end justify-between gap-3">
                  <span className="title text-[19px] leading-tight text-ivory-50">{t(`piece.${s}.${age.stage}` as MessageKey)}</span>
                  <span className="figure text-[1.9rem] leading-none text-ivory-50">{number(p.stats[s])}</span>
                </span>
                <Meter className="mt-2.5 h-1.5" tone="ivory" value={age.way} label={next ? t("hall.nextPiece", { name: next, n: number(age.next!) }) : t("hall.lastPiece")} />
              </button>
              <div className="hero-more" inert={!on}>
                <div>
                  <p className="pt-2.5 text-[13.5px] leading-snug text-ivory-300">
                    {t(`stat.${s}.hint`)}. {next ? t("hall.nextPiece", { name: next, n: number(age.next!) }) : t("hall.lastPiece")}
                  </p>
                  {next && (
                    <button type="button" className="link mt-1 text-[13.5px]" aria-pressed={trying === s} onClick={() => (sound.play(trying === s ? "drop" : "anvil"), setTrying(trying === s ? null : s))}>
                      {t(trying === s ? "hall.tryOff" : "hall.try")}
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
