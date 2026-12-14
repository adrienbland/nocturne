import { useEffect, useState } from "react";
import { useMailStatus } from "../components/MailBox";
import { PageHeader, SectionTitle } from "../components/ui";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { setPrefs, usePrefs } from "../lib/prefs";
import { queryClient } from "../lib/queries";

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4 border-t border-ink-700/80 py-2 first:border-t-0">
      <span className="text-[15px]">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? "bg-crimson-500" : "bg-ink-800 ring-1 ring-inset ring-ink-600"}`}
      >
        <span className={`absolute left-0.5 top-0.5 size-5 rounded-full transition-transform ${checked ? "translate-x-5 bg-white" : "translate-x-0 bg-ivory-400"}`} />
      </button>
    </label>
  );
}

function Choice<T extends string | number>({ label, value, options, onChange, render }: { label: string; value: T; options: T[]; onChange: (v: T) => void; render: (v: T) => string }) {
  return (
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-3 border-t border-ink-700/80 py-2">
      <span className="text-[15px]">{label}</span>
      <div className="flex gap-1" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => onChange(o)} className={`h-8 rounded-full border px-3 text-sm ${value === o ? "border-ivory-200 text-ivory-100" : "border-ink-600 text-ivory-400 hover:border-ivory-500"}`}>
            {render(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
}

export function SettingsPage({ onLogout }: { onLogout: () => void }) {
  const t = useT();
  const p = usePrefs();
  const mail = useMailStatus();
  const build = __APP_BUILD__;
  const [install, setInstall] = useState<InstallPrompt | null>(null);
  useEffect(() => {
    const h = (e: Event) => (e.preventDefault(), setInstall(e as InstallPrompt));
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);

  const logout = async (all: boolean) => {
    await api(all ? "/api/auth/logout-all" : "/api/auth/logout", { method: "POST" }).catch(() => undefined);
    if (all) await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    queryClient.clear();
    onLogout();
  };

  return (
    <>
      <PageHeader title={t("settings.title")} lead={t("settings.lead")} />
      <div className="max-w-xl space-y-10">
        <section>
          <Choice label={t("settings.language")} value={p.lang} options={["fr", "en"]} onChange={(lang) => setPrefs({ lang })} render={(v) => (v === "fr" ? "Français" : "English")} />
          <Toggle label={t("settings.ambient")} checked={p.ambient} onChange={(ambient) => setPrefs({ ambient })} />
          <Toggle label={t("settings.sound")} checked={p.sound} onChange={(sound) => setPrefs({ sound })} />
          <Choice label={t("settings.focus")} value={p.focusMinutes} options={[15, 25, 50]} onChange={(focusMinutes) => setPrefs({ focusMinutes })} render={(n) => t("settings.minutes", { n })} />
        </section>
        <section>
          <SectionTitle>{t("settings.connections")}</SectionTitle>
          <dl className="divide-y divide-ink-800 border-y border-ink-800 text-sm">
            {[
              [t("settings.mail"), mail.data ? (mail.data.configured ? `${t("settings.on")} · ${mail.data.account}` : t("settings.off")) : "…"],
              [t("settings.discord"), mail.data ? (mail.data.notify ? t("settings.on") : t("settings.off")) : "…"],
              [t("settings.version"), `${build.commit} · ${new Date(build.date).toLocaleDateString(p.lang === "fr" ? "fr-FR" : "en-GB")}`],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-ivory-400">{k}</dt>
                <dd className="num truncate text-ivory-100">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section>
          <SectionTitle>{t("settings.account")}</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {install && (
              <button className="pill-ivory" onClick={() => void install.prompt()}>
                {t("settings.install")}
              </button>
            )}
            <button className="pill-line" onClick={() => void logout(false)}>{t("auth.logout")}</button>
            <button className="pill-ghost text-ivory-400" onClick={() => void logout(true)}>{t("auth.logoutAll")}</button>
          </div>
        </section>
      </div>
    </>
  );
}
