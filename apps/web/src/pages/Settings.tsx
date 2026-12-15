import { useEffect, useState } from "react";
import { useMailStatus } from "../components/MailBox";
import { MoodlePanel } from "../components/MoodlePanel";
import { PageHeader, SectionTitle } from "../components/ui";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { setPrefs, usePrefs } from "../lib/prefs";
import { queryClient } from "../lib/queries";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminBar } from "../components/server/admin";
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
        <ConnectionsPanel />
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

/** Discord webhooks by channel and the Pterodactyl panel: pasted here, stored encrypted, never shown back. */
function ConnectionsPanel() {
  const t = useT();
  const qc = useQueryClient();
  type Ch = "default" | "deadlines" | "git" | "homelab" | "rpg";
  const st = useQuery({
    queryKey: ["connections"],
    queryFn: () => api<{ discord: Record<Ch, boolean>; pterodactyl: { url: string | null; key: boolean } }>("/api/connections"),
  });
  const [draft, setDraft] = useState<Partial<Record<Ch, string>>>({});
  const [ptero, setPtero] = useState<{ url?: string; key?: string }>({});
  const [msg, setMsg] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (body: object) => api("/api/connections", { method: "PUT", body }),
    onSuccess: () => (setDraft({}), setPtero({}), setMsg(t("conn.saved")), void qc.invalidateQueries({ queryKey: ["connections"] })),
    onError: (e) => setMsg(String((e as Error).message)),
  });
  const test = async (channel: Ch) => {
    try {
      await api("/api/connections/discord-test", { body: { channel } });
      setMsg(t("conn.testSent"));
    } catch (e) {
      setMsg(String((e as Error).message));
    }
  };
  const channels: [Ch, string][] = [
    ["default", t("conn.ch.default")],
    ["deadlines", t("conn.ch.deadlines")],
    ["git", "Git"],
    ["homelab", t("conn.ch.homelab")],
    ["rpg", t("conn.ch.rpg")],
  ];
  return (
    <section>
      <SectionTitle>{t("conn.title")}</SectionTitle>
      <p className="mb-3 text-sm text-ivory-400">{t("conn.lead")}</p>
      <AdminBar />
      <h3 className="mb-2 text-sm text-ivory-200">Discord</h3>
      <ul className="space-y-2">
        {channels.map(([ch, label]) => (
          <li key={ch} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="w-32 shrink-0 text-ivory-300">{label}</span>
            <input
              className="field h-9 min-w-0 flex-1 text-xs"
              type="password"
              autoComplete="off"
              placeholder={st.data?.discord[ch] ? t("conn.set") : t("conn.webhookHint")}
              value={draft[ch] ?? ""}
              onChange={(e) => setDraft({ ...draft, [ch]: e.target.value })}
              aria-label={`${label} webhook`}
            />
            {st.data?.discord[ch] && (
              <>
                <button className="pill-ghost h-9 px-2 text-xs" onClick={() => void test(ch)}>
                  {t("conn.test")}
                </button>
                <button
                  className="pill-ghost h-9 px-2 text-xs text-crimson-300"
                  onClick={() => save.mutate({ discord: { [ch]: null } })}
                  aria-label={t("conn.remove")}
                >
                  ×
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      <h3 className="mb-2 mt-5 text-sm text-ivory-200">Pterodactyl</h3>
      <div className="flex flex-wrap gap-2 text-sm">
        <input
          className="field h-9 min-w-[14rem] flex-1 text-xs"
          placeholder={st.data?.pterodactyl.url || "http://192.168.x.x:8085"}
          value={ptero.url ?? ""}
          onChange={(e) => setPtero({ ...ptero, url: e.target.value })}
          aria-label={t("conn.pteroUrl")}
        />
        <input
          className="field h-9 min-w-[14rem] flex-1 text-xs"
          type="password"
          autoComplete="off"
          placeholder={st.data?.pterodactyl.key ? t("conn.set") : "ptlc_…"}
          value={ptero.key ?? ""}
          onChange={(e) => setPtero({ ...ptero, key: e.target.value })}
          aria-label={t("conn.pteroKey")}
        />
      </div>
      <p className="mt-1 text-xs text-ivory-500">{t("conn.pteroHint")}</p>
      <div className="mt-4 flex items-center gap-3">
        <button
          className="pill-red h-9 px-4 text-sm"
          disabled={save.isPending || (!Object.values(draft).some(Boolean) && !ptero.url && !ptero.key)}
          onClick={() =>
            save.mutate({
              ...(Object.values(draft).some(Boolean) ? { discord: Object.fromEntries(Object.entries(draft).filter(([, v]) => v)) } : {}),
              ...(ptero.url || ptero.key ? { pterodactyl: { ...(ptero.url ? { url: ptero.url } : {}), ...(ptero.key ? { key: ptero.key } : {}) } } : {}),
            })
          }
        >
          {t("conn.save")}
        </button>
        {msg && <span className="text-sm text-ivory-300">{msg}</span>}
      </div>
    </section>
  );
}
