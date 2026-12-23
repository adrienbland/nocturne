import type { LangPack, LearnLanguage } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { Dialog, Skeleton } from "../../ui";
import { said, useLang } from "./api";

/** Themed words, ready to add: work, interviews, daily life. */
export function Packs({ language, onClose }: { language: LearnLanguage; onClose: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const q = useLang<LangPack[]>(language.id, "packs");
  const add = useMutation({
    mutationFn: (id: string) => api<{ added: number }>(`/api/lang/${language.id}/packs/${id}`, { body: {} }),
    onSuccess: (r) => {
      toast(t("lang.added", { n: r.added }));
      void qc.invalidateQueries({ queryKey: ["learn"] });
    },
    onError: (e) => toast(said(e, t("common.error")), { tone: "err" }),
  });
  return (
    <Dialog title={t("lg.packs")} onClose={onClose} wide>
      <p className="mb-3 max-w-[60ch] text-sm leading-relaxed text-ivory-300">{t("lg.packsLead", { n: language.newPerDay })}</p>
      {!q.data ? (
        <Skeleton className="h-60" />
      ) : (
        <ul>
          {q.data.map((p) => (
            <li key={p.id} className="row flex items-center gap-4 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ivory-50">{p.title}</p>
                <p className="mt-0.5 text-[13px] leading-relaxed text-ivory-400">{p.lead}</p>
                <p className="num mt-0.5 text-[13px] text-ivory-500">{p.have ? t("lg.packHave", { l: p.level, n: p.words, h: p.have }) : t("lg.packLine", { l: p.level, n: p.words })}</p>
              </div>
              {p.have < p.words ? (
                <button className="pill-line shrink-0" disabled={add.isPending} onClick={() => add.mutate(p.id)}>
                  {t("lang.addIt")}
                </button>
              ) : (
                <span className="shrink-0 text-sm text-sage-400">{t("lg.packDone")}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
