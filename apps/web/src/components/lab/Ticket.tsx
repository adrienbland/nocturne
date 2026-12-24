import { Link } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { WorldSign } from "../rooms/signs";
import { useRecords } from "./api";
import { scoreText } from "./Brains";
import { worldName } from "./Challenge";
import { useW } from "./words";

const before = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

/** The challenge of the day: the one sheet of paper of the page, with the last two weeks punched on its edge. */
export function Ticket() {
  const t = useT();
  const { w, lang } = useW();
  const { data } = useRecords();
  const c = data?.challenge;
  if (!c) return null;
  const locale = lang === "fr" ? "fr-FR" : "en-GB";
  const done = new Map(c.past.map((p) => [p.day, p]));
  const days = Array.from({ length: 14 }, (_, i) => before(c.day, 13 - i));
  // A day not played yet does not break the row: it ends tonight.
  let row = c.best ? 1 : 0;
  while (done.has(before(c.day, row + (c.best ? 0 : 1)))) row++;
  const kind = c.world === "labyrinthe" ? "tries" : c.world === "equilibre" ? "lessons" : "generations";
  const today = new Date(`${c.day}T12:00:00`);
  return (
    <section className="lab-ticket paper" aria-label={t("lab.defi.title", { name: worldName(t, c.world) })}>
      <div className="lab-ticket-stub">
        <span className="figure text-[3.4rem] leading-none">{today.getDate()}</span>
        <span className="text-[13px] font-semibold">{today.toLocaleDateString(locale, { month: "long" })}</span>
        <span className="lab-ticket-sign">
          <WorldSign world={c.world} />
        </span>
      </div>
      <div className="min-w-0 flex-1 px-5 py-5 sm:px-8 sm:py-6">
        <h2 className="title text-[1.5rem] leading-tight">{t("lab.defi.title", { name: worldName(t, c.world) })}</h2>
        <p className="mt-2 max-w-[56ch] text-[15px] leading-relaxed text-ivory-300">{t("lab.defi.lead", { n: t(`lab.defi.${kind}` as MessageKey, { n: c.generations }) })}</p>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Link href={`/simulations/${c.world}?defi=1`} className="pill-ivory h-10 px-5">
            {t(c.best ? "lab.defi.again" : "lab.defi.go")}
          </Link>
          {c.best && <span className="text-sm font-semibold">{t("lab.defi.today", { s: scoreText(c.world, c.best.score) })}</span>}
        </div>
      </div>
      <div className="lab-ticket-days">
        <p className="text-sm">
          {row > 0 ? (
            <>
              <span className="figure mr-1.5 text-[1.7rem]">{row}</span>
              {w("ticket.row", { n: row }).replace(/^\d+\s/, "")}
            </>
          ) : (
            w("ticket.start")
          )}
        </p>
        <ol className="mt-3 grid grid-cols-7 gap-1.5" aria-label={t("lab.defi.past")}>
          {days.map((day) => {
            const p = done.get(day);
            const now = day === c.day;
            const score = now ? c.best && { world: c.world, score: c.best.score } : p;
            const date = new Date(`${day}T12:00:00`).toLocaleDateString(locale, { weekday: "short", day: "numeric" });
            const colon = lang === "fr" ? " : " : ": ";
            const said = score ? `${date}${colon}${worldName(t, score.world)}, ${scoreText(score.world, score.score)}` : `${date}${colon}${w(now ? "ticket.today" : "ticket.missed")}`;
            return (
              <li key={day} className="lab-ticket-day" data-done={!!score || undefined} data-now={now || undefined} title={said}>
                <span className="sr-only">{said}</span>
                <span aria-hidden="true">{score ? <WorldSign world={score.world} /> : +day.slice(8)}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
