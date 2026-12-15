import { useEffect, useState } from "react";
import { useMailStatus } from "../components/MailBox";
import { MoodlePanel } from "../components/MoodlePanel";
import { PageHeader, SectionTitle } from "../components/ui";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { setPrefs, usePrefs } from "../lib/prefs";
import { queryClient } from "../lib/queries";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { askNotifyPermission, desktopChangeServer, desktopCheckUpdates, desktopInfo, isDesktopApp, notify, notifyPermission } from "../lib/notify";

/** Reminders on/off + test, and the Windows app (download, or version / updates / server when inside it). */
function NotifyAndDesktop() {
  const t = useT();
  const p = usePrefs();
  const [perm, setPerm] = useState(notifyPermission());
  const desktop = isDesktopApp();
  const info = useQuery({ queryKey: ["desktop-info"], queryFn: desktopInfo, enabled: desktop });
  const health = useQuery({ queryKey: ["health"], queryFn: () => api<{ desktopDownloadUrl: string | null }>("/api/health"), staleTime: 3600_000 });
  const enable = async (on: boolean) => {
    if (on && perm !== "granted") {
      const ok = await askNotifyPermission();
      setPerm(notifyPermission());
      if (!ok) return;
    }
    setPrefs({ notify: on });
  };
  return (
    <section>
      <SectionTitle>{t("settings.notifyTitle")}</SectionTitle>
      <Toggle label={t("settings.notify")} checked={p.notify && perm === "granted"} onChange={(v) => void enable(v)} />
      <p className="mb-3 mt-1 text-sm leading-relaxed text-ivory-500">
        {perm === "denied"
          ? t("settings.notifyDenied")
          : perm === "unsupported"
            ? t("settings.notifyUnsupported")
            : desktop
              ? t("settings.notifyDesktop")
              : t("settings.notifyWeb")}
      </p>
      <div className="flex flex-wrap gap-2">
        {perm === "granted" && (
          <button className="pill-ghost" onClick={() => notify("Nocturne", t("settings.notifyTestBody"), { force: true })}>
            {t("settings.notifyTest")}
          </button>
        )}
        {desktop ? (
          <>
            <button className="pill-line" onClick={() => void desktopCheckUpdates()}>
              {t("settings.desktopUpdate")}
            </button>
            <button className="pill-ghost text-ivory-400" onClick={() => void desktopChangeServer()}>
              {t("settings.desktopServer")}
            </button>
          </>
        ) : (
          health.data?.desktopDownloadUrl && (
            <a className="pill-line" href={health.data.desktopDownloadUrl} target="_blank" rel="noopener">
              {t("settings.desktopDownload")}
            </a>
          )
        )}
      </div>
      {desktop && info.data && <p className="num mt-3 text-xs text-ivory-500">{t("settings.desktopVersion", { v: info.data.version })}</p>}
    </section>
  );
}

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
        <span
          className={`absolute left-0.5 top-0.5 size-5 rounded-full transition-transform ${checked ? "translate-x-5 bg-white" : "translate-x-0 bg-ivory-400"}`}
        />
      </button>
    </label>
  );
}

function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
  render,
}: {
  label: string;
  value: T;
  options: T[];
  onChange: (v: T) => void;
  render: (v: T) => string;
}) {
  return (
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-3 border-t border-ink-700/80 py-2">
      <span className="text-[15px]">{label}</span>
      <div className="flex gap-1" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={value === o}
            onClick={() => onChange(o)}
            className={`h-8 rounded-full border px-3 text-sm ${value === o ? "border-ivory-200 text-ivory-100" : "border-ink-600 text-ivory-400 hover:border-ivory-500"}`}
          >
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
          <Choice
            label={t("settings.language")}
            value={p.lang}
            options={["fr", "en"]}
            onChange={(lang) => setPrefs({ lang })}
            render={(v) => (v === "fr" ? "Français" : "English")}
          />
          <Toggle label={t("settings.ambient")} checked={p.ambient} onChange={(ambient) => setPrefs({ ambient })} />
          <Toggle label={t("settings.sound")} checked={p.sound} onChange={(sound) => setPrefs({ sound })} />
          <Choice
            label={t("settings.focus")}
            value={p.focusMinutes}
            options={[15, 25, 50]}
            onChange={(focusMinutes) => setPrefs({ focusMinutes })}
            render={(n) => t("settings.minutes", { n })}
          />
        </section>
        <NotifyAndDesktop />
        <MoodlePanel />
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
        <TwoFactorPanel />
        <section>
          <SectionTitle>{t("settings.account")}</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {install && (
              <button className="pill-ivory" onClick={() => void install.prompt()}>
                {t("settings.install")}
              </button>
            )}
            <button className="pill-line" onClick={() => void logout(false)}>
              {t("auth.logout")}
            </button>
            <button className="pill-ghost text-ivory-400" onClick={() => void logout(true)}>
              {t("auth.logoutAll")}
            </button>
          </div>
        </section>
      </div>
    </>
  );
}

/** Two-step login: scan the QR code, confirm with a code, keep the recovery codes. */
function TwoFactorPanel() {
  const t = useT();
  const qc = useQueryClient();
  const st = useQuery({ queryKey: ["2fa"], queryFn: () => api<{ enabled: boolean; recoveryLeft: number }>("/api/auth/2fa") });
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [turningOff, setTurningOff] = useState(false);
  const done = () => (setCode(""), setError(null), void qc.invalidateQueries({ queryKey: ["2fa"] }));
  const start = useMutation({ mutationFn: () => api<{ secret: string; qr: string }>("/api/auth/2fa/setup", { method: "POST" }), onSuccess: setSetup });
  const enable = useMutation({
    mutationFn: () => api<{ recovery: string[] }>("/api/auth/2fa/enable", { body: { code } }),
    onSuccess: (r) => (setRecovery(r.recovery), setSetup(null), done()),
    onError: () => setError(t("tfa.badCode")),
  });
  const disable = useMutation({
    mutationFn: () => api("/api/auth/2fa/disable", { body: { code } }),
    onSuccess: () => (setTurningOff(false), done()),
    onError: () => setError(t("tfa.badCode")),
  });
  const codeField = (
    <input
      inputMode="text"
      autoComplete="one-time-code"
      className="field num h-10 w-40 text-center tracking-[0.2em]"
      placeholder="123 456"
      value={code}
      onChange={(e) => setCode(e.target.value)}
      aria-label={t("tfa.code")}
      aria-invalid={Boolean(error)}
    />
  );
  return (
    <section>
      <SectionTitle>{t("tfa.title")}</SectionTitle>
      {!st.data ? (
        <p className="text-sm text-ivory-500">…</p>
      ) : recovery ? (
        <div className="rounded-xl border border-amber-700/60 bg-amber-950/20 p-4">
          <p className="mb-1 font-medium text-ivory-50">{t("tfa.recoveryTitle")}</p>
          <p className="mb-3 text-sm text-ivory-300">{t("tfa.recoveryLead")}</p>
          <ul className="num mb-4 grid grid-cols-2 gap-x-6 gap-y-1 text-ivory-100">
            {recovery.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button className="pill-line" onClick={() => void navigator.clipboard?.writeText(recovery.join("\n"))}>
              {t("tfa.copy")}
            </button>
            <button className="pill-red" onClick={() => setRecovery(null)}>
              {t("tfa.saved")}
            </button>
          </div>
        </div>
      ) : st.data.enabled ? (
        <div className="space-y-3 text-sm">
          <p className="text-ivory-200">{t("tfa.on", { n: st.data.recoveryLeft })}</p>
          {turningOff ? (
            <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => (e.preventDefault(), disable.mutate())}>
              {codeField}
              <button className="pill-line" disabled={!code || disable.isPending}>
                {t("tfa.turnOff")}
              </button>
            </form>
          ) : (
            <button className="pill-ghost text-ivory-400" onClick={() => setTurningOff(true)}>
              {t("tfa.turnOff")}
            </button>
          )}
          {error && (
            <p role="alert" className="text-crimson-400">
              {error}
            </p>
          )}
        </div>
      ) : setup ? (
        <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
          <div className="size-[180px] overflow-hidden rounded-lg [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: setup.qr }} />
          <div className="space-y-3 text-sm">
            <p className="text-ivory-200">{t("tfa.scan")}</p>
            <p className="text-ivory-400">
              {t("tfa.manual")} <span className="num select-all break-all text-ivory-100">{setup.secret}</span>
            </p>
            <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => (e.preventDefault(), enable.mutate())}>
              {codeField}
              <button className="pill-red" disabled={!code || enable.isPending}>
                {t("tfa.confirm")}
              </button>
            </form>
            {error && (
              <p role="alert" className="text-crimson-400">
                {error}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3 text-sm">
          <p className="text-ivory-300">{t("tfa.lead")}</p>
          <button className="pill-red" onClick={() => start.mutate()} disabled={start.isPending}>
            {t("tfa.turnOn")}
          </button>
        </div>
      )}
    </section>
  );
}
