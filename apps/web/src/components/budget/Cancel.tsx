import type { BudgetRecurring } from "@nocturne/shared";
import { dtf } from "../../lib/intl";
import { useMemo, useState, type ReactNode } from "react";
import { useT } from "../../i18n";
import { todayLocal } from "../../lib/date";
import { copyText, toast } from "../../lib/menu";
import { Dialog, Switch } from "../ui";
import { euro, fmtDay, fmtSpan, send, useBudgetAction } from "./data";

/** The page of each service where a subscription is stopped, checked one by one in December 2026. */
const PAGES: Record<string, string> = {
  Netflix: "https://www.netflix.com/cancelplan",
  Spotify: "https://www.spotify.com/fr/account/subscription/",
  "Disney+": "https://www.disneyplus.com/account",
  Deezer: "https://www.deezer.com/account/subscription",
  Crunchyroll: "https://www.crunchyroll.com/account/membership",
  "YouTube Premium": "https://www.youtube.com/paid_memberships",
  "Prime Video": "https://www.amazon.fr/mc",
  "Amazon Prime": "https://www.amazon.fr/mc",
  Apple: "https://support.apple.com/fr-fr/118428",
  "Apple Music": "https://support.apple.com/fr-fr/118428",
  "Apple TV": "https://support.apple.com/fr-fr/118428",
  "iCloud+": "https://support.apple.com/fr-fr/118428",
  "Google One": "https://play.google.com/store/account/subscriptions",
  Microsoft: "https://account.microsoft.com/services",
  Xbox: "https://account.microsoft.com/services",
  Adobe: "https://account.adobe.com/plans",
  OpenAI: "https://chatgpt.com/#settings/Subscription",
  Dropbox: "https://www.dropbox.com/account/plan",
  "Basic-Fit": "https://www.basic-fit.com/fr-fr/",
  "Free Mobile": "https://mobile.free.fr",
};
const APPLE = "https://support.apple.com/fr-fr/118428";
const PLAY = "https://play.google.com/store/account/subscriptions";
const LAW = "https://www.economie.gouv.fr/dgccrf/actualites-dgccrf/resilier-ses-contrats-conclus-sur-internet-est-desormais-plus-facile";
const RENEWAL = "https://www.inc-conso.fr/content/reconduction-tacite-du-contrat";
/** The kinds of contract that are left in another way than by asking for it. */
const SPECIAL: Record<string, "insurance" | "phone" | "energy"> = { insurance: "insurance", "home-insurance": "insurance", "health-insurance": "insurance", mobile: "phone", internet: "phone", energy: "energy" };

/** Always in French: it goes to a company in France. */
function letter(r: BudgetRecurring, unwarned: boolean) {
  const day = dtf("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${todayLocal()}T00:00:00Z`));
  return `[Prénom Nom]
[Adresse]
[Code postal et ville]

${r.brand ?? r.label}
Service clients
[Adresse indiquée dans le contrat]

[Ville], le ${day}

Objet : résiliation de mon abonnement
Numéro de client ou de contrat : [à compléter]

Madame, Monsieur,

${
  unwarned
    ? `Mon contrat a été reconduit sans que j'aie reçu l'information prévue à l'article L. 215-1 du Code de la consommation. Cet article me permet d'y mettre fin gratuitement, à tout moment à compter de la date de reconduction. Je vous demande donc de le résilier dès réception de cette lettre.`
    : `Je vous demande de résilier mon contrat à la première date possible${r.notice ? ", en tenant compte du préavis prévu" : ""}.`
}

Merci de me confirmer par écrit la date à laquelle la résiliation prend effet, et de ne plus rien prélever après cette date.${unwarned ? " Je vous demande aussi de me rembourser les sommes versées d'avance pour la période qui suit la résiliation." : ""}

Je vous prie d'agréer, Madame, Monsieur, mes salutations distinguées.

[Signature]
`;
}

/** How to leave: what it saves, where to click, what the law gives, and a letter when a page is not enough. */
export function CancelDialog({ r, onClose, onEnded }: { r: BudgetRecurring; onClose: () => void; onEnded: (r: BudgetRecurring) => void }) {
  const t = useT();
  const [unwarned, setUnwarned] = useState(false);
  const [open, setOpen] = useState(false);
  const text = useMemo(() => letter(r, unwarned), [r, unwarned]);
  const special = r.service ? SPECIAL[r.service] : undefined;
  const page = r.brand ? PAGES[r.brand] : undefined;
  const end = useBudgetAction(
    () => send("PATCH", `/recurring/${r.id}`, { endedOn: todayLocal() }),
    () => (toast(t("budget.endedDone", { name: r.label })), onClose(), onEnded(r)),
  );
  const bound = r.commitUntil && r.commitUntil > todayLocal() ? r.commitUntil : null;
  const out = (href: string, label: string, main = false) => (
    <a className={main ? "pill-line" : "link"} href={href} target="_blank" rel="noreferrer noopener">
      {label}
    </a>
  );
  return (
    <Dialog
      title={t("budget.cancelTitle", { name: r.label })}
      onClose={onClose}
      wide
      footer={
        <button className="pill-red" disabled={end.isPending} onClick={() => end.mutate(undefined)}>
          {t("budget.cancelDone")}
        </button>
      }
    >
      <p className="voice max-w-[46ch] text-[19px] text-ivory-200">
        {t("budget.cancelSaves", { amount: euro(-r.yearCents, { round: true }) })} {r.cancelBy && t("budget.cancelBefore", { date: fmtSpan(r.cancelBy) })}
      </p>
      {bound && <p className="mt-3 text-[15px] leading-relaxed text-ember-400">{t("budget.cancelBound", { date: fmtSpan(bound) })}</p>}
      <ol className="mt-8 space-y-8">
        <Step title={t("budget.cancelWhere")}>
          {special ? <p>{t(`budget.leave.${special}`)}</p> : <p>{t(page ? "budget.cancelPage" : "budget.cancelNoPage", { name: r.brand ?? r.label })}</p>}
          <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
            {page && out(page, t("budget.openPage", { name: r.brand! }), true)}
            {!page && r.brand && out(`https://duckduckgo.com/?q=${encodeURIComponent(`${r.brand} résilier abonnement`)}`, t("budget.searchPage", { name: r.brand }))}
          </p>
          {!special && page !== APPLE && page !== PLAY && (
            <p className="mt-3 text-[13px] text-ivory-400">
              {t("budget.cancelStores")} {out(APPLE, "Apple")}, {out(PLAY, "Google Play")}
            </p>
          )}
        </Step>
        {special !== "insurance" && (
          <Step title={t("budget.cancelLaw")}>
            <p>{t("budget.cancelLawText")}</p>
            <p className="mt-2 text-[13px]">{out(LAW, t("budget.cancelLawLink"))}</p>
          </Step>
        )}
        <Step title={t("budget.cancelLetter")}>
          <p>{t("budget.cancelLetterText")}</p>
          {special !== "insurance" && (
            <div className="mt-4 flex items-start justify-between gap-4">
              <label htmlFor="unwarned" className="max-w-[52ch] text-[15px] text-ivory-200">
                {t("budget.unwarned")}
                <span className="mt-1 block text-[13px] leading-relaxed text-ivory-400">
                  {t("budget.unwarnedHint")} {out(RENEWAL, "inc-conso.fr")}
                </span>
              </label>
              <Switch id="unwarned" checked={unwarned} onChange={setUnwarned} />
            </div>
          )}
          <p className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="pill-line" onClick={() => void copyText(text, t("budget.copied"))}>
              {t("budget.copyLetter")}
            </button>
            <a className="pill-ghost" download={`resiliation-${(r.brand ?? r.label).normalize("NFD").replace(/[^A-Za-z0-9]+/g, "-").toLowerCase()}.txt`} href={`data:text/plain;charset=utf-8,${encodeURIComponent(`\ufeff${text}`)}`}>
              {t("budget.download")}
            </a>
            <button type="button" className="pill-ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
              {t(open ? "budget.less" : "budget.readLetter")}
            </button>
          </p>
          {open && <pre className="panel-quiet mt-4 whitespace-pre-wrap p-5 font-sans text-[13px] leading-relaxed text-ivory-300">{text}</pre>}
        </Step>
      </ol>
      <p className="mt-8 text-[13px] leading-relaxed text-ivory-500">{t("budget.cancelWatch", { date: fmtDay(todayLocal()) })}</p>
    </Dialog>
  );
}
const Step = ({ title, children }: { title: string; children: ReactNode }) => (
  <li>
    <h3 className="title mb-2 text-[17px] text-ivory-50">{title}</h3>
    <div className="max-w-[60ch] text-[15px] leading-relaxed text-ivory-300">{children}</div>
  </li>
);
