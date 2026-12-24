import type { StarDetail, StarLink } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { fmtShortDate } from "../../../lib/date";
import { copyText } from "../../../lib/menu";
import { Icon } from "../../Icon";
import { Segmented } from "../../ui";
import { Side, Sign, StarRow, useWhere } from "./kit";
import { kin } from "./evening";
import { markOf, type Model } from "./model";

export const useNote = (path: string | null, depth = 1) =>
  useQuery({
    queryKey: ["constellation", "note", path, depth],
    queryFn: () => api<StarDetail>(`/api/constellation/note?depth=${depth}&path=${encodeURIComponent(path!)}`),
    enabled: path !== null,
    staleTime: 60_000,
  });

export const obsidianUrl = (vault: string, path: string) => `obsidian://open?vault=${encodeURIComponent(vault)}&file=${encodeURIComponent(path.replace(/\.md$/, ""))}`;

function Links({ title, model, list, onPick }: { title: string; model: Model; list: number[]; onPick: (i: number) => void }) {
  const t = useT();
  const where = useWhere();
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const shown = all ? list : list.slice(0, 7);
  return (
    <section className="mt-6">
      <h3 className="title flex items-baseline gap-2 text-[15px]">
        {title} <span className="num text-[13px] font-normal text-ivory-500">{list.length}</span>
      </h3>
      <ul className="mt-1">
        {shown.map((i) => (
          <StarRow key={model.stars[i]!.id} star={model.stars[i]!} sub={where(model.stars[i]!)} onPick={() => onPick(i)} />
        ))}
      </ul>
      {shown.length < list.length && (
        <button className="link mt-2" onClick={() => setAll(true)}>
          {t("sky.s.all", { n: list.length })}
        </button>
      )}
    </section>
  );
}

const quick = "pill-line h-9 px-3.5";

/** What is known of the star that is picked, and what can be done with it. */
export function StarPanel({ model, at, inside, depth, more, onPick, onOpen, onEnter, onLeave, onPath, onClose }: { model: Model; at: number; inside: boolean; depth: number; more: number; onPick: (i: number) => void; onOpen: () => void; onEnter: (depth: number) => void; onLeave: () => void; onPath: () => void; onClose: () => void }) {
  const t = useT();
  const where = useWhere();
  const s = model.stars[at]!;
  const q = useNote(s.item ? null : s.id);
  const d = q.data;
  const ids = (l: StarLink[] | undefined) => (l ?? []).flatMap((x) => model.find(x.path) ?? []);
  const vault = model.graph.vaultName;
  const alike = useMemo(() => (s.item || model.near[at]!.length > 1 ? [] : kin(model, at)), [model, at, s]);
  const head = (
    <div className="flex min-w-0 flex-1 items-start gap-3 pt-1">
      <Sign star={s} size={30} className="-ml-1 mt-0.5" />
      <div className="min-w-0 flex-1">
        <h2 className="title break-words text-[20px] leading-[1.15] text-ivory-50">{s.title}</h2>
        <p className="mt-1 truncate text-[13px] text-ivory-400" title={s.folder}>
          {where(s)}
          {!s.item && <span className="text-ivory-500">, {t(`sky.m.${markOf(s)}`).toLowerCase()}</span>}
        </p>
      </div>
    </div>
  );
  const buttons: ReactNode = s.item ? (
    <Link href={s.item.link} className="pill-red">
      {t("sky.s.page")}
    </Link>
  ) : (
    <>
      <button className="pill-red" onClick={onOpen}>
        {t("sky.s.open")}
      </button>
      {vault && (
        <a className={quick} href={obsidianUrl(vault, s.id)}>
          {t("sky.s.obsidian")}
        </a>
      )}
      {d?.unit && (
        <Link className={quick} href={`/courses/${d.unit.id}`}>
          {t("sky.s.revise", { unit: d.unit.label })}
        </Link>
      )}
    </>
  );
  return (
    <Side title={s.title} head={head} onClose={onClose}>
      {s.item ? (
        <>
          {s.item.detail && <p className="mt-2 text-[14.5px] leading-relaxed text-ivory-300">{s.item.detail}</p>}
          <p className="num mt-2 text-[13px] text-ivory-400">
            {[s.item.hp !== undefined && t("sky.s.hp", { n: Math.round(s.item.hp * 100) }), s.item.at && fmtShortDate(s.item.at)].filter(Boolean).join(", ")}
          </p>
        </>
      ) : (
        <>
          <p className="num mt-1 text-[13px] text-ivory-400">
            {[t("sky.s.born", { date: fmtShortDate(new Date(s.born * 1000).toISOString()) }), t("sky.s.changed", { date: fmtShortDate(new Date(s.modified * 1000).toISOString()) }), t("sky.s.words", { n: s.words })].join(", ")}
          </p>
          {d?.excerpt && <p className="mt-3 line-clamp-6 text-[14.5px] leading-relaxed text-ivory-200">{d.excerpt}</p>}
          {s.tags.length > 0 && (
            <p className="mt-3 flex flex-wrap gap-1.5">
              {s.tags.slice(0, 8).map((x) => (
                <span key={x} className="chip">
                  {x}
                </span>
              ))}
            </p>
          )}
        </>
      )}
      <div className="mt-4 flex flex-wrap gap-2">{buttons}</div>

      {s.degree > 0 && (
        <section className="mt-5 border-t border-ivory-100/[.09] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            {inside ? (
              <Segmented label={t("sky.s.depth")} value={depth} options={[[1, "1"], [2, "2"], [3, "3"]] as const} onChange={(v) => onEnter(v)} />
            ) : (
              <button className={quick} onClick={() => onEnter(depth)}>
                {t("sky.s.around")}
              </button>
            )}
            {inside ? (
              <button className="link" onClick={onLeave}>
                {t("sky.s.leave")}
              </button>
            ) : (
              at < model.n && (
                <button className={quick} onClick={onPath}>
                  {t("sky.s.pathFrom")}
                </button>
              )
            )}
          </div>
          {inside && more > 0 && <p className="mt-2 text-[13px] text-ivory-400">{t("sky.s.more", { n: more })}</p>}
        </section>
      )}

      {s.item ? (
        model.near[at]!.length ? (
          <Links title={t("sky.s.notes")} model={model} list={model.near[at]!} onPick={onPick} />
        ) : (
          <p className="mt-5 text-sm text-ivory-400">{t("sky.l.unnamed")}</p>
        )
      ) : (
        d && (
          <>
            <Links title={t("sky.s.out")} model={model} list={ids(d.out)} onPick={onPick} />
            <Links title={t("sky.s.in")} model={model} list={ids(d.in)} onPick={onPick} />
            {d.broken.length > 0 && (
              <section className="mt-6">
                <h3 className="title text-[15px]">{t("sky.s.broken")}</h3>
                <ul className="mt-1.5 space-y-1 text-[14px] text-ivory-400">
                  {d.broken.slice(0, 12).map((b) => (
                    <li key={b} className="flex items-center gap-2">
                      <Icon name="link" className="size-4 shrink-0 text-ivory-500" />
                      <span className="truncate line-through decoration-ivory-500">{b}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <Links title={t("sky.s.kin")} model={model} list={alike} onPick={onPick} />
            {alike.length > 0 && (
              <button
                className={`${quick} mt-3`}
                onClick={() => void copyText(alike.map((i) => `[[${model.stars[i]!.title}]]`).join(" "), t("sky.s.kinDone"))}
              >
                {t("sky.s.kinCopy")}
              </button>
            )}
            {s.orphan && !alike.length && !d.broken.length && <p className="mt-5 text-sm leading-relaxed text-ivory-400">{t("sky.s.alone")}</p>}
          </>
        )
      )}
    </Side>
  );
}
