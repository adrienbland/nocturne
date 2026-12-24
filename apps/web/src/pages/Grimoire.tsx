import type { RpgStat, XpChange } from "@nocturne/shared";
import { useState } from "react";
import { useSearch } from "wouter";
import { Armour } from "../components/hall/Armour";
import { Chronicle } from "../components/hall/Chronicle";
import { Stair } from "../components/hall/Stair";
import { Thread } from "../components/hall/Thread";
import "../components/hall/hall.css";
import { Bestiary } from "../components/realm/creatures/Bestiary";
import { InRoom, useRoom } from "../components/rooms/Room";
import { Dialog, Field, LoadError, PageHeader, PlusIcon, Segmented, Skeleton, StatPicker, STATS } from "../components/ui";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { useAction, useRpg } from "../lib/queries";

/** The sheet of the character: their armour, the thread of the essence, its book, the ranks, the beasts. */
export function GrimoirePage() {
  const t = useT();
  const rpg = useRpg();
  const asked = new URLSearchParams(useSearch()).get("stat") as RpgStat | null;
  const [picked, setPicked] = useState<{ from: string | null; stat: RpgStat | null }>({ from: null, stat: null });
  // A banner of the room was pressed: its attribute is looked at, until another is.
  const stat = picked.from === asked ? picked.stat : asked && STATS.includes(asked) ? asked : null;
  const setStat = (s: RpgStat | null) => setPicked({ from: asked, stat: s });
  const [day, setDay] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const p = rpg.data;
  const open = (d: string) => {
    setDay(d);
    document.getElementById("chronicle")?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const add = (
    <button className="pill-line" onClick={() => setAdding(true)}>
      <PlusIcon />
      {t("hall.note")}
    </button>
  );
  return (
    <>
      <Head title={t("grimoire.title")} lead={t("grimoire.lead")} />
      {rpg.isError ? (
        <LoadError onRetry={() => void rpg.refetch()} />
      ) : !p ? (
        <Skeleton className="h-96" />
      ) : (
        <div className="space-y-20 md:space-y-24">
          <Armour p={p} stat={stat} onStat={setStat} />
          <Thread stat={stat} onStat={setStat} onDay={open} />
          <div>
            <Chronicle stat={stat} day={day} onDay={setDay} />
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
              {add}
              <p className="text-[14px] text-ivory-400">{t("hall.noteLead")}</p>
            </div>
          </div>
          <Stair p={p} />
          <section>
            <h2 className="title text-[clamp(1.5rem,2.6vw,2.1rem)] text-ivory-50">{t("beast.title")}</h2>
            <p className="voice mb-7 mt-2 max-w-[52ch] text-[17px] text-ivory-300">{t("beast.lead")}</p>
            <Bestiary stats={p.stats} />
          </section>
        </div>
      )}
      {adding && <NoteDialog first={stat ?? "vitality"} onClose={() => setAdding(false)} />}
    </>
  );
}

/** Before the throne the words stand at the top of the wall, over the armours. */
function Head({ title, lead }: { title: string; lead: string }) {
  const room = useRoom();
  if (!room || room.phone) return <PageHeader title={title} lead={lead} />;
  return (
    <InRoom>
      <header>
        <h1 className="display text-[clamp(1.9rem,4.6vw,3.5rem)]">{title}</h1>
        <p className="voice mt-2.5 max-w-[37ch] text-[17px] text-ivory-300">{lead}</p>
      </header>
    </InRoom>
  );
}

const EFFORT = [10, 25, 40] as const;
/** What was done away from the app: a run, a talk, a night's sleep. */
function NoteDialog({ first, onClose }: { first: RpgStat; onClose: () => void }) {
  const t = useT();
  const [label, setLabel] = useState("");
  const [stat, setStat] = useState<RpgStat>(first);
  const [xp, setXp] = useState<(typeof EFFORT)[number]>(25);
  const save = useAction(async () => ({ rpg: await api<XpChange | null>("/api/rpg/award", { body: { stat, deltaXp: xp, label: label.trim() } }) }));
  return (
    <Dialog
      title={t("hall.note")}
      onClose={onClose}
      footer={
        <button form="hall-note" className="pill-red" disabled={!label.trim() || save.isPending}>
          {t("hall.noteSave")}
        </button>
      }
    >
      <form
        id="hall-note"
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (label.trim()) save.mutate(undefined as never, { onSuccess: onClose });
        }}
      >
        <Field label={t("hall.noteWhat")}>
          <input className="field" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t("hall.notePlaceholder")} maxLength={200} required autoFocus />
        </Field>
        <StatPicker value={stat} onChange={setStat} />
        <div>
          <p className="mb-2 text-sm text-ivory-300">{t("hall.noteEffort")}</p>
          <Segmented label={t("hall.noteEffort")} value={xp} onChange={setXp} options={EFFORT.map((n, i) => [n, t(`hall.effort${i as 0 | 1 | 2}`)] as const)} />
        </div>
      </form>
    </Dialog>
  );
}
