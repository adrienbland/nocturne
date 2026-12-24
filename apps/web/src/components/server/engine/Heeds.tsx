import { Link } from "wouter";
import { useState } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { useAdmin } from "../admin";
import { Impact, VITAL } from "../docker/common";
import { Confirm, useSend } from "../kit";
import { type Heed, useHush } from "./watch";

const LAMP = { bad: "#d8273f", soon: "#ef8b3c", note: "#b9b2a6" };
/** A signal lamp: full when something is wrong, an ember for soon, a ring for a word in passing. */
export function Lamp({ level }: { level: Heed["level"] }) {
  return (
    <svg viewBox="0 0 24 24" className="size-6 shrink-0" aria-hidden="true">
      <circle cx="12" cy="12" r="10.500" fill="#28272c" stroke="#0c0b0d" strokeWidth="1.500" />
      <circle cx="12" cy="12" r="7" fill={level === "note" ? "#141316" : LAMP[level]} stroke={LAMP[level]} strokeWidth="1.500" />
      {level !== "note" && <path d="M8 9.500A5 5 0 0 1 12 7" stroke="#fff" strokeOpacity=".75" strokeWidth="1.600" fill="none" strokeLinecap="round" />}
    </svg>
  );
}

/** What asks for a hand, the worst first, each with the way to it; a container can be put back up from here. */
export function Heeds({ list, calm, hush = false }: { list: Heed[]; calm?: React.ReactNode; hush?: boolean }) {
  const t = useT();
  const admin = useAdmin();
  const quiet = useHush();
  const [ask, setAsk] = useState<Heed["mend"] | null>(null);
  const [all, setAll] = useState(false);
  const mend = useSend((m: NonNullable<Heed["mend"]>) => api(`/api/server/containers/${m.name}`, { body: { action: m.action } }), ["containers", "container", "hub-events"], (_r, m) => void toast(t(`server.done.${m.action}`, { name: m.name })));
  const shown = hush ? list.filter((h) => !quiet.is(h.id)) : list;
  const aside = list.length - shown.length;
  const press = (m: NonNullable<Heed["mend"]>) => (m.action === "restart" ? setAsk(m) : mend.mutate(m));
  return (
    <>
      {!shown.length && calm}
      <ul>
        {(all ? list : shown).map((h) => (
          <li key={h.id} className="row group flex items-start gap-3 py-3">
            <span className="mt-px">
              <Lamp level={h.level} />
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-[15px] leading-snug [overflow-wrap:anywhere] ${h.level === "note" ? "text-ivory-300" : "font-semibold text-ivory-50"}`}>{h.text}</p>
              {h.hint && <p className="mt-0.5 text-[13px] leading-snug text-ivory-400">{h.hint}</p>}
              <p className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1">
                {h.mend && (
                  <button className="link font-semibold !text-ivory-100" disabled={!admin.open || mend.isPending} title={admin.open ? undefined : t("server.needAdmin")} onClick={() => press(h.mend!)}>
                    {mend.isPending && mend.variables?.name === h.mend.name ? t("dk.doing") : t(`server.do.${h.mend.action}`)}
                  </button>
                )}
                <Link href={h.to} className="link">
                  {h.go}
                </Link>
                {hush && (
                  <button className="link ml-auto text-[13px] md:opacity-0 md:focus-visible:opacity-100 md:group-hover:opacity-100" onClick={() => quiet.set(h.id, !quiet.is(h.id))}>
                    {t(quiet.is(h.id) ? "eng.heed.back" : "eng.heed.hush")}
                  </button>
                )}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {aside > 0 && (
        <button className="link mt-3 text-[13px]" aria-expanded={all} onClick={() => setAll(!all)}>
          {t(all ? "eng.heed.fold" : aside > 1 ? "eng.heed.asides" : "eng.heed.aside", { n: aside })}
        </button>
      )}
      {ask && (
        <Confirm title={t("server.restart.title", { name: ask.name })} action={t("server.do.restart")} onYes={() => mend.mutate(ask)} onClose={() => setAsk(null)}>
          <p>{t(VITAL.test(ask.name) ? "server.vital.lead" : "dk.restart.lead")}</p>
          <Impact names={[ask.name]} restart />
        </Confirm>
      )}
    </>
  );
}
