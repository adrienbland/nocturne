import type { LabFamily, LabPrepared, LabRecipe } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { usePrefs } from "../../../lib/prefs";
import { AdminBar, useAdmin } from "../../server/admin";
import { Dialog, FlipList, LoadError, SectionTitle, Segmented, Skeleton } from "../../ui";
import { calm } from "../api";
import { Person } from "../people";
import { useClock } from "./Atelier";
import { baseName, percent, useAct, useHost, useRecipes, type Order } from "./api";
import { Atlas, Star, type Shown, type Sign } from "./Atlas";
import { FIRST, IDEAS } from "./ideas";
import "../lab.css";
import "./models.css";

/** Read behind the administrator's door. */
const CLOSED = ["commits", "notes", "folders", "names", "fixes"];
type Show = "all" | "ready" | "fast";

export const useIdea = () => {
  const { lang } = usePrefs();
  return (id: string) => {
    const i = IDEAS[id];
    const [name = id, what = "", give = "", before = "", after = "", truth = ""] = i?.[lang === "en" ? "en" : "fr"] ?? [];
    return { name, what, give, before, after, truth, pose: i?.pose ?? ("idle" as const), hold: i?.hold ?? null };
  };
};
const enough = (r: LabRecipe) => (r.ready ?? 0) >= r.need || (r.id === "log-odd" && r.options.length > 0);
const state = (r: LabRecipe): Sign => (r.line?.working || r.small?.working ? "working" : r.line || r.small ? "trained" : enough(r) ? "ready" : r.ready ? "short" : "empty");
/** Fifteen notes, three days, twelve weeks: what is counted depends on the idea. */
const countKey = (r: LabRecipe): MessageKey =>
  r.id === "disk-full" ? "md.i.readyDays" : r.id === "spending-ahead" ? "md.i.readyWeeks" : r.kind === "forecast" ? "md.i.readyHours" : r.kind === "odd" ? "md.i.readyPoints" : "md.i.ready";

/** Concrete uses, ready to start with what is really here. */
export function Ideas({ onOrder, onSmall, onWrite, onRun }: { onOrder: (o: Order) => void; onSmall: (id: string) => void; onWrite: (set: string) => void; onRun: () => void }) {
  const t = useT();
  const idea = useIdea();
  const recipes = useRecipes();
  const host = useHost();
  const [family, setFamily] = useState<LabFamily | "all">("all");
  const [show, setShow] = useState<Show>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [look, setLook] = useState<string | null>(null);
  if (!recipes.data) return recipes.isError ? <LoadError onRetry={() => void recipes.refetch()} /> : <Skeleton className="h-[42rem]" />;
  const all = recipes.data;
  const first = FIRST.map((id) => all.find((r) => r.id === id)!).filter((r) => r && state(r) === "ready").slice(0, 3);
  const part = (r: LabRecipe) => Math.min(1, (r.ready ?? 0) / r.need);
  const soon = all
    .filter((r) => state(r) === "short")
    .sort((a, b) => part(b) - part(a))
    .slice(0, 4 - first.length);
  const words = plain(q).split(" ").filter(Boolean);
  const stars: Shown[] = all.map((r) => {
    const { name, what, give } = idea(r.id);
    const text = plain(`${name} ${what} ${give}`);
    return { r, name, sign: state(r), part: part(r), on: (show === "all" || (show === "ready" ? enough(r) : r.kind !== "lora")) && words.every((x) => text.includes(x)) };
  });
  const asked = family !== "all" || show !== "all" || words.length > 0;
  const seen = stars
    .filter((s) => s.on && (family === "all" || s.r.family === family))
    .map((s) => s.r)
    .sort((a, b) => Number(enough(b)) - Number(enough(a)) || a.level - b.level);
  const sheet = all.find((r) => r.id === open);
  const job = host.data?.job;
  const under = all.find((r) => r.id === look);
  const count = (...signs: Sign[]) => stars.filter((s) => signs.includes(s.sign)).length;
  return (
    <>
      {job && (job.kind === "train" || job.kind === "export") && (
        <p className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-1 border-l-[3px] border-crimson-500 pl-4 text-[15px] text-ivory-200" role="status">
          {t("md.i.running", { name: job.name })}
          <button className="pill-ghost min-h-10" onClick={onRun}>
            {t("md.i.runningSee")}
          </button>
        </p>
      )}
      <section className="lab-atlas night" aria-label={t("md.tab.ideas")}>
        <div className="lab-atlas-top">
          <input
            type="search"
            className="field min-w-0 flex-1 basis-56 sm:max-w-80"
            value={q}
            placeholder={t("md.i.search")}
            aria-label={t("md.i.search")}
            onChange={(e) => (setQ(e.target.value), setFamily("all"))}
            onKeyDown={(e) => (e.key === "Enter" && seen[0] ? setOpen(seen[0].id) : e.key === "Escape" && setQ(""))}
          />
          <Segmented
            label={t("md.i.show")}
            value={show}
            options={[
              ["all", t("md.i.showAll")],
              ["ready", t("md.i.showReady")],
              ["fast", t("md.i.showFast")],
            ]}
            onChange={setShow}
          />
        </div>
        <Atlas all={stars} family={family} first={first.map((r) => r.id)} onFamily={setFamily} onOpen={setOpen} onLook={setLook} />
        {/* the cartouche: what the pointer is on, or how to read the chart */}
        <div className="lab-atlas-foot">
          {under ? (
            <p key={under.id} className="lab-atlas-say">
              <Star sign={state(under)} part={part(under)} />
              <span className="min-w-0 flex-1">
                <span className="block text-[15.5px] font-semibold text-ivory-50">{idea(under.id).name}</span>
                <span className="mt-0.5 block text-[14px] leading-snug text-ivory-300">{idea(under.id).what}</span>
              </span>
              <Where r={under} />
            </p>
          ) : (
            <ul className="lab-atlas-key">
              {(
                [
                  ["trained", count("trained", "working")],
                  ["ready", count("ready")],
                  ["short", count("short")],
                  ["empty", count("empty")],
                ] as const
              ).map(([k, n]) => (
                <li key={k}>
                  <Star sign={k} part={0.6} />
                  <span>
                    <b className="num">{n}</b> {t(`md.i.key.${k}` as MessageKey, { n })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      {asked && (
        <section className="mt-10" aria-live="polite">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6">
            <SectionTitle>{family === "all" ? t("md.i.found", { n: seen.length }) : t(`md.f.${family}` as MessageKey)}</SectionTitle>
            <button className="pill-ghost min-h-10" onClick={() => (setFamily("all"), setShow("all"), setQ(""))}>
              {t("md.i.whole")}
            </button>
          </div>
          {!seen.length && <p className="py-6 text-[15px] text-ivory-300">{t(words.length ? "md.i.notFound" : "md.i.none")}</p>}
          <FlipList as="ul" className="grid gap-x-12 lg:grid-cols-2 lg:[&>li:nth-child(2)]:border-t-0">
            {seen.map((r) => (
              <Row key={r.id} r={r} onOpen={() => setOpen(r.id)} />
            ))}
          </FlipList>
        </section>
      )}
      {!asked && first.length > 0 && (
        <section className="mt-14">
          <SectionTitle>{t("md.i.first")}</SectionTitle>
          <p className="voice -mt-2 mb-6 max-w-[62ch] text-[clamp(1rem,1.4vw,1.15rem)] text-ivory-300">{t("md.i.firstLead")}</p>
          <div className="grid items-stretch gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <button className="lab-plate lit night group block min-w-0 text-left" onClick={() => setOpen(first[0]!.id)}>
              <span className="title block text-[1.5rem] leading-tight text-ivory-50">{idea(first[0]!.id).name}</span>
              <span className="mt-2 block max-w-[54ch] text-[15px] leading-relaxed text-ivory-300">{idea(first[0]!.id).what}</span>
              <Relay key={first[0]!.id} id={first[0]!.id} />
            </button>
            <div className="self-center">
              <ul>
                {first.slice(1).map((r) => (
                  <Row key={r.id} r={r} big onOpen={() => setOpen(r.id)} />
                ))}
              </ul>
              {soon.length > 0 && (
                <>
                  <p className={`text-[15px] font-semibold text-ivory-100 ${first.length > 1 ? "mt-6" : ""}`}>{t("md.i.soon")}</p>
                  <ul>
                    {soon.map((r) => (
                      <Row key={r.id} r={r} onOpen={() => setOpen(r.id)} />
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>
        </section>
      )}
      {sheet && <IdeaSheet key={sheet.id} r={sheet} onClose={() => setOpen(null)} onOrder={onOrder} onSmall={onSmall} onWrite={onWrite} onLine={onRun} />}
    </>
  );
}

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** Where an idea stands, and how long it takes. */
function Where({ r }: { r: LabRecipe }) {
  const t = useT();
  const clock = useClock();
  const s = state(r);
  const ready = s !== "empty" && s !== "short";
  return (
    <span className="num w-[5.6rem] shrink-0 text-right text-[13px] leading-snug">
      <span className={`block ${ready ? "font-semibold text-ivory-100" : "text-ivory-400"}`}>{r.ready === null && s === "empty" ? "" : t(`md.i.state.${s}` as MessageKey, { p: Math.min(99, Math.round(((r.ready ?? 0) / r.need) * 100)) })}</span>
      {r.estimate && <span className="block text-ivory-400">{clock(r.estimate.seconds)}</span>}
    </span>
  );
}

function Row({ r, onOpen, big = false }: { r: LabRecipe; onOpen: () => void; big?: boolean }) {
  const i = useIdea()(r.id);
  const s = state(r);
  const ready = s !== "empty" && s !== "short";
  return (
    <li className="row">
      <button className="flex w-full items-center gap-4 py-3.5 text-left" onClick={onOpen}>
        <Person size={big ? 68 : 56} still={!big && s !== "working"} pose={ready ? i.pose : "sleep"} hold={ready ? i.hold : null} cloak={s === "working" ? "crimson" : ready ? "ivory" : "ink"} seed={r.id.length * 7} />
        <span className="min-w-0 flex-1">
          <span className="block text-[15.5px] font-semibold leading-snug text-ivory-50">{i.name}</span>
          <span className="mt-0.5 block text-[13.5px] leading-relaxed text-ivory-400">{i.what}</span>
        </span>
        <Where r={r} />
      </button>
    </li>
  );
}

/** What goes in, who carries it, what comes out: the sheet crosses once, then the answer is there. */
function Relay({ id }: { id: string }) {
  const t = useT();
  const i = useIdea()(id);
  const lane = useRef<HTMLDivElement>(null);
  const walker = useRef<HTMLDivElement>(null);
  const [there, setThere] = useState(() => calm());
  useEffect(() => {
    if (there || !lane.current || !walker.current) return;
    const go = walker.current.animate([{ transform: "translateX(0)" }, { transform: `translateX(${lane.current.clientWidth - 72}px)` }], { duration: 2400, delay: 350, easing: "linear", fill: "both" });
    // Held by the animation until the page itself puts the walker on the right.
    go.onfinish = () => setThere(true);
    return () => go.cancel();
  }, [id, there]);
  return (
    <span className="mt-6 grid items-stretch gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_minmax(5rem,.55fr)_minmax(0,1fr)]">
      <span className="block min-w-0 rounded-md bg-ivory-100 px-4 py-3 text-ink-950 shadow-[4px_4px_0_#7C1423]">
        <span className="block text-[12.5px] font-semibold text-ink-700">{t("md.i.give")}</span>
        <span className="mt-1 line-clamp-6 block whitespace-pre-line break-words text-[14px] leading-relaxed">{i.give}</span>
      </span>
      <span ref={lane} className="relative block h-[76px] min-w-0 self-center border-b border-ivory-100/30">
        <span ref={walker} className={`absolute bottom-0 block ${there ? "right-0" : "left-0"}`}>
          <Person size={72} pose={there ? "cheer" : "walk"} hold={there ? null : i.hold ?? "paper"} cloak="crimson" seed={id.length} still={there && calm()} />
        </span>
      </span>
      <span className={`block min-w-0 rounded-md px-4 py-3 transition-colors duration-500 ${there ? "bg-crimson-700 text-ivory-50" : "border border-dashed border-ivory-100/25 text-transparent"}`}>
        <span className={`block text-[12.5px] font-semibold ${there ? "text-ivory-200" : "text-ivory-500"}`}>{t("md.i.after")}</span>
        <span className="mt-1 line-clamp-6 block whitespace-pre-line break-words text-[14px] font-medium leading-relaxed">{i.after}</span>
      </span>
    </span>
  );
}

function Fact({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="row grid gap-x-6 gap-y-0.5 py-2.5 sm:grid-cols-[9.5rem_minmax(0,1fr)]">
      <dt className="text-[13.5px] text-ivory-400">{k}</dt>
      <dd className="num text-[14.5px] leading-relaxed text-ivory-100">{children}</dd>
    </div>
  );
}

function IdeaSheet({ r, onClose, onOrder, onSmall, onWrite, onLine }: { r: LabRecipe; onClose: () => void; onOrder: (o: Order) => void; onSmall: (id: string) => void; onWrite: (set: string) => void; onLine: () => void }) {
  const t = useT();
  const clock = useClock();
  const admin = useAdmin();
  const host = useHost();
  const i = useIdea()(r.id);
  const [option, setOption] = useState(r.options[0]?.id ?? "");
  const closed = (r.source && CLOSED.includes(r.source)) || (r.kind !== "lora" && r.admin);
  const go = useAct(
    (_: void) => api<LabPrepared>(`/api/lab/recipes/${r.id}/prepare`, { body: { name: r.options.length > 1 && option ? `${i.name} (${r.options.find((o) => o.id === option)?.label})`.slice(0, 100) : i.name, option: option || null } }),
    (p) => {
      if (p.small) return onSmall(p.small);
      if (r.source === "replies" && !r.ready) return onWrite(p.dataset!);
      toast(p.added ? t("md.i.prepared", { n: p.added }) : t("md.i.preparedOld"));
      if (p.dataset && p.settings) onOrder({ dataset: p.dataset, settings: p.settings });
    },
  );
  const lora = r.kind === "lora";
  const write = r.source === "replies" && !r.ready;
  const ok = enough(r);
  // A handful is enough to try, never to promise.
  const could = ok || write || (r.ready ?? 0) >= (r.id === "machine-odd" ? 36 : 12) || (r.kind === "forecast" && (r.ready ?? 0) >= 8) || (r.ready === null && closed);
  const e = r.estimate;
  return (
    <Dialog
      wide
      title={i.name}
      onClose={onClose}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <span className="min-w-0 max-w-[46ch] text-[13.5px] leading-relaxed text-ivory-300">{!could ? t(r.kind === "forecast" || r.kind === "odd" ? "md.i.wait" : "md.i.waitYou") : ""}</span>
          <span className="flex flex-wrap gap-2">
            {(r.small || r.line) && (
              <button className={could ? "pill-line" : "pill-red"} onClick={() => (r.small ? onSmall(r.small.id) : onLine())}>
                {t("md.i.see")}
              </button>
            )}
            {could && (
              <button className={ok || write ? "pill-red" : "pill-line"} disabled={go.isPending || (!!closed && !admin.open)} onClick={() => go.mutate()}>
                {t(go.isPending ? (lora ? "md.i.going" : "md.i.goingSmall") : write ? "md.i.goWrite" : r.small || r.line ? "md.i.again" : !ok ? "md.i.try" : lora ? "md.i.goLora" : "md.i.goSmall")}
              </button>
            )}
          </span>
        </div>
      }
    >
      <p className="max-w-[62ch] text-[15.5px] leading-relaxed text-ivory-200">{i.what}</p>
      <Relay id={r.id} />
      <p className="mt-3 text-[14px] leading-relaxed text-ivory-400">
        <span className="font-medium text-ivory-300">{t(lora ? "md.i.before" : "md.i.today")} : </span>
        {i.before}
      </p>
      <p className="mt-1 text-[13px] text-ivory-500">{t("md.i.sample")}</p>
      {r.options.length > 1 && (
        <label className="mt-6 block max-w-sm">
          <span className="mb-1.5 block text-sm font-medium text-ivory-200">{t("md.i.on")}</span>
          <select className="field w-full" value={option} onChange={(e) => setOption(e.target.value)}>
            {r.options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <dl className="mt-6">
        <Fact k={t("md.i.learnsFrom")}>
          {r.source && `${t(`lab.x.${r.source}.what` as MessageKey)} `}
          <span className="text-ivory-50">{r.ready !== null ? t(countKey(r), { n: r.ready.toLocaleString("fr-FR"), m: r.need }) : t(r.id === "log-odd" ? "md.i.uncountedLog" : "md.i.uncounted", { m: r.need })}.</span>
          {r.ready !== null && (
            <span className="mt-2 block h-1.5 max-w-xs overflow-hidden rounded-full border border-ivory-100/25" aria-hidden="true">
              <span className={`block h-full ${ok ? "bg-ivory-100" : "bg-ivory-500"}`} style={{ width: `${Math.min(100, (r.ready / r.need) * 100)}%` }} />
            </span>
          )}
          {r.made && <span className="mt-1.5 block text-[13.5px] text-ivory-400">{t("md.i.made")}</span>}
        </Fact>
        <Fact k={t("md.i.works")}>{t(`md.p.${r.place}` as MessageKey)}</Fact>
        <Fact k={t("md.i.size")}>{r.base ? baseName(host.data?.bases, r.base) : t(`md.k.${r.kind}` as MessageKey)}</Fact>
        {e && (
          <Fact k={t("md.i.time")}>
            {clock(e.seconds)}
            {lora && `, ${t(e.measured ? "md.i.measured" : "md.i.guessed")}`}
          </Fact>
        )}
        <Fact k={t("md.i.heat")}>{lora ? (e?.heat ? t("md.i.heatNow", { n: e.heat }) : t("md.i.heatUnknown")) : t("md.i.heatNone")}</Fact>
        <Fact k={t("md.i.level")}>{t(`md.i.level.${r.level}` as MessageKey)}</Fact>
        {(r.line ?? r.small)?.score != null && <Fact k={t("md.s.exam")}>{percent((r.line ?? r.small)!.score!)}</Fact>}
      </dl>
      <p className="mt-6 max-w-[66ch] border-l-2 border-crimson-500 pl-4 text-[15px] leading-relaxed text-ivory-100">{i.truth}</p>
      {closed && !admin.open && (
        <div className="mt-6">
          <p className="mb-2 text-[14px] text-ivory-300">{t("md.i.closed")}</p>
          <AdminBar />
        </div>
      )}
    </Dialog>
  );
}
