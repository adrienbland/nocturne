import type { LabBrain } from "@nocturne/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { askText, toast } from "../../lib/menu";
import { MenuButton, useMenu } from "../ContextMenu";
import { FlipList, LoadError, Skeleton } from "../ui";
import { WorldSign } from "../rooms/signs";
import { brainApi } from "./api";

const LAPSE: Record<string, MessageKey> = { labyrinthe: "lab.ep", equilibre: "lab.upd", ecosysteme: "lab.yr", village: "lab.day" };
export const lapse = (world: string) => LAPSE[world] ?? "lab.gen";
/** "1,8 tour", "24,5 m": the score with its unit. */
export function scoreText(world: string, v: number) {
  const f = (d: number) => (+v.toFixed(d) || 0).toLocaleString("fr-FR", { maximumFractionDigits: d });
  return { circuit: `${f(2)} tours`, marcheurs: `${f(1)} m`, labyrinthe: f(2), chasse: `${f(0)} / 100`, equilibre: `${f(1)} s`, ecosysteme: f(0), cachecache: `${f(0)} / 100`, village: `${f(0)} / 100`, football: f(1) }[world] ?? f(1);
}

/** A mind kept in glass: its last picture glows inside, its name hangs on the neck. */
function Jar({ b, onRemove, onRename }: { b: LabBrain; onRemove: () => void; onRename: () => void }) {
  const t = useT();
  const entries = () => [{ label: t("lab.rename"), icon: "note" as const, run: onRename }, "sep" as const, { label: t("lab.delete"), icon: "trash" as const, danger: true, run: onRemove }];
  const menu = useMenu(entries, b.name);
  return (
    <li className="lab-jar-place" {...menu}>
      <Link href={`/simulations/${b.world}?cerveau=${b.id}`} className="lab-jar">
        <span className="lab-jar-glass">
          {b.thumb ? <img src={b.thumb} alt="" /> : <WorldSign world={b.world} />}
        </span>
        <span className="lab-jar-tag">
          <span className="block truncate text-[14px] font-semibold text-ivory-50">{b.name}</span>
          <span className="mt-0.5 block truncate text-[12.5px] text-ivory-400">{t(`lab.w.${b.world}` as MessageKey)}</span>
          <span className="num mt-0.5 block truncate text-[12.5px] text-ivory-200">
            {scoreText(b.world, b.score)}, {t(lapse(b.world), { n: b.generation })}
          </span>
        </span>
      </Link>
      <span className="lab-jar-more">
        <MenuButton build={entries} label={t("lab.actions", { name: b.name })} />
      </span>
    </li>
  );
}

export function BrainList({ brains, loading, error, onRetry }: { brains?: LabBrain[]; loading: boolean; error: boolean; onRetry: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const again = () => qc.invalidateQueries({ queryKey: ["lab"] });
  if (loading) return <Skeleton className="h-24" />;
  if (error) return <LoadError onRetry={onRetry} />;
  if (!brains?.length)
    return (
      <div className="lab-shelf night" data-empty>
        {[0, 1, 2].map((i) => (
          <span key={i} className="lab-jar-glass" aria-hidden="true" />
        ))}
        <p className="voice max-w-[34ch] self-center text-[1.05rem] text-ivory-200">{t("lab.savedEmpty")}</p>
      </div>
    );
  return (
    <FlipList as="ul" className="lab-shelf night">
      {brains.map((b) => (
        <Jar
          key={b.id}
          b={b}
          onRename={() =>
            void askText({ title: t("lab.rename"), value: b.name, label: t("lab.saveName") }).then(async (name) => {
              if (name?.trim()) await brainApi.rename(b.id, name.trim()).then(again);
            })
          }
          onRemove={() => void brainApi.remove(b.id).then(() => (toast(t("lab.deleted")), again()))}
        />
      ))}
    </FlipList>
  );
}
