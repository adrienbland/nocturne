import type { LabBrain } from "@nocturne/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { askText, toast } from "../../lib/menu";
import { MenuButton, useMenu } from "../ContextMenu";
import { Empty, FlipList, LoadError, Skeleton } from "../ui";
import { brainApi } from "./api";

const LAPSE: Record<string, MessageKey> = { labyrinthe: "lab.ep", equilibre: "lab.upd", ecosysteme: "lab.yr", village: "lab.day" };
export const lapse = (world: string) => LAPSE[world] ?? "lab.gen";
/** "1,8 tour", "24,5 m": the score with its unit. */
export function scoreText(world: string, v: number) {
  const f = (d: number) => (+v.toFixed(d) || 0).toLocaleString("fr-FR", { maximumFractionDigits: d });
  return { circuit: `${f(2)} tours`, marcheurs: `${f(1)} m`, labyrinthe: f(2), chasse: `${f(0)} / 100`, equilibre: `${f(1)} s`, ecosysteme: f(0), cachecache: `${f(0)} / 100`, village: `${f(0)} / 100`, football: f(1) }[world] ?? f(1);
}

function BrainRow({ b, onRemove, onRename }: { b: LabBrain; onRemove: () => void; onRename: () => void }) {
  const t = useT();
  const entries = () => [{ label: t("lab.rename"), icon: "note" as const, run: onRename }, "sep" as const, { label: t("lab.delete"), icon: "trash" as const, danger: true, run: onRemove }];
  const menu = useMenu(entries, b.name);
  return (
    <li className="row flex items-center gap-4 py-2.5" {...menu}>
      <Link href={`/simulations/${b.world}?cerveau=${b.id}`} className="group flex min-w-0 flex-1 items-center gap-4 rounded-md">
        <span className="h-14 w-[5.6rem] shrink-0 overflow-hidden rounded-[4px] bg-ink-900">{b.thumb && <img src={b.thumb} alt="" className="size-full object-cover" />}</span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold text-ivory-50 group-hover:underline">{b.name}</span>
          <span className="mt-0.5 block text-[13px] text-ivory-400">
            {t(`lab.w.${b.world}` as MessageKey)}, {t(lapse(b.world), { n: b.generation })}
          </span>
        </span>
      </Link>
      <span className="num shrink-0 text-sm text-ivory-200">{scoreText(b.world, b.score)}</span>
      <MenuButton build={entries} label={t("lab.actions", { name: b.name })} />
    </li>
  );
}

export function BrainList({ brains, loading, error, onRetry }: { brains?: LabBrain[]; loading: boolean; error: boolean; onRetry: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const again = () => qc.invalidateQueries({ queryKey: ["lab"] });
  if (loading) return <Skeleton className="h-24" />;
  if (error) return <LoadError onRetry={onRetry} />;
  if (!brains?.length) return <Empty compact>{t("lab.savedEmpty")}</Empty>;
  return (
    <FlipList as="ul">
      {brains.map((b) => (
        <BrainRow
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
