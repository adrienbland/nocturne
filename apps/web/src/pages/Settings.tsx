import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { setLife } from "../components/realm/alive";
import { Keeper } from "../components/hall/keeper/Keeper";
import { useMailStatus } from "../components/MailBox";
import { Icon } from "../components/Icon";
import { MoodlePanel } from "../components/MoodlePanel";
import { Group, PageHeader, Segmented, SwitchRow } from "../components/ui";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { askText, copyText, toast } from "../lib/menu";
import { getPrefs, setPrefs, usePrefs, type Prefs } from "../lib/prefs";
import { queryClient } from "../lib/queries";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminBar, useAdmin } from "../components/server/admin";
import { addPasskey, faceName, leave, passkeysSupported } from "../lib/passkey";
import { THEME_IDS } from "../lib/themes";
import { askNotifyPermission, desktopChangeServer, desktopCheckUpdates, desktopInfo, isDesktopApp, notify, notifyPermission } from "../lib/notify";

const ThemeChoice = lazy(() => import("../components/realm/secrets/ThemeChoice").then((m) => ({ default: m.ThemeChoice })));

/** Reminders on/off + test, and the Windows app (download, or version / updates / server when inside it). */
function NotifyAndDesktop({ perm, enable }: { perm: ReturnType<typeof notifyPermission>; enable: (on: boolean) => Promise<void> }) {
  const t = useT();
  const p = usePrefs();
  const desktop = isDesktopApp();
  const info = useQuery({ queryKey: ["desktop-info"], queryFn: desktopInfo, enabled: desktop });
  const health = useQuery({ queryKey: ["health"], queryFn: () => api<{ desktopDownloadUrl: string | null }>("/api/health"), staleTime: 3600_000 });
  return (
    <Group title={t("settings.notifyTitle")}>
      <SwitchRow
        label={t("settings.notify")}
        checked={p.notify && perm === "granted"}
        onChange={(v) => void enable(v)}
        hint={t(perm === "denied" ? "settings.notifyDenied" : perm === "unsupported" ? "settings.notifyUnsupported" : desktop ? "settings.notifyDesktop" : "settings.notifyWeb")}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        {perm === "granted" && (
          <button className="pill-line" onClick={() => notify("Nocturne", t("settings.notifyTestBody"), { force: true })}>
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
    </Group>
  );
}

/** A line of settings: words on the left, a choice on the right (under them when there is no room). */
function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="row flex min-h-14 flex-wrap items-center justify-between gap-x-5 gap-y-1.5 py-2">
      <span className="text-[15px] text-ivory-100">{label}</span>
      {children}
    </div>
  );
}

/** The settings of this device as a code to paste on another one, and the way back to the first ones. */
const CARRIED = ["lang", "life", "sound", "theme", "focusMinutes"] as const;
function Carry() {
  const t = useT();
  const copy = () => {
    const p = getPrefs();
    void copyText(btoa(JSON.stringify(Object.fromEntries(CARRIED.map((k) => [k, p[k]])))), t("keeper.copied"));
  };
  const paste = async () => {
    const v = await askText({ title: t("keeper.pasteAsk"), value: "" });
    if (!v) return;
    try {
      const g = JSON.parse(atob(v.trim())) as Partial<Prefs>;
      const n = Number(g.focusMinutes);
      const ok = { ...(g.lang === "fr" || g.lang === "en" ? { lang: g.lang } : {}), ...(typeof g.sound === "boolean" ? { sound: g.sound } : {}), ...(g.theme && THEME_IDS.includes(g.theme) ? { theme: g.theme } : {}), ...(n >= 5 && n <= 180 ? { focusMinutes: n } : {}) };
      if (g.life === 0 || g.life === 1 || g.life === 2) setLife(g.life);
      setPrefs(ok);
      toast(t("keeper.pasted"));
    } catch {
      toast(t("keeper.bad"), { tone: "err" });
    }
  };
  const reset = () => {
    const old = getPrefs();
    const back = Object.fromEntries(CARRIED.map((k) => [k, old[k]])) as Partial<Prefs>;
    setLife(2);
    setPrefs({ theme: "nocturne", sound: false, focusMinutes: 25 });
    toast(t("keeper.resetDone"), { action: { label: t("ops.undo"), run: () => (setLife(old.life), setPrefs(back)) } });
  };
  return (
    <div className="row py-4">
      <p className="text-[15px] text-ivory-100">{t("keeper.carry")}</p>
      <p className="mt-0.5 text-[13.5px] text-ivory-400">{t("keeper.carryLead")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="pill-line" onClick={copy}>
          {t("keeper.copy")}
        </button>
        <button className="pill-line" onClick={() => void paste()}>
          {t("keeper.paste")}
        </button>
        <button className="pill-ghost text-ivory-400" onClick={reset}>
          {t("keeper.reset")}
        </button>
      </div>
    </div>
  );
}

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
}

export function SettingsPage() {
  const t = useT();
  const p = usePrefs();
  const mail = useMailStatus();
  const build = __APP_BUILD__;
  const [perm, setPerm] = useState(notifyPermission());
  const enable = async (on: boolean) => {
    if (on && perm !== "granted") {
      const ok = await askNotifyPermission();
      setPerm(notifyPermission());
      if (!ok) return;
    }
    setPrefs({ notify: on });
  };
  // What the table shows: the same questions as the drawers, asked once.
  const tfa = useQuery({ queryKey: ["2fa"], queryFn: () => api<{ enabled: boolean; recoveryLeft: number }>("/api/auth/2fa") });
  const conn = useQuery({ queryKey: ["connections"], queryFn: () => api<{ discord: Record<string, boolean>; pterodactyl: { url: string | null; key: boolean } }>("/api/connections") });
  const keys = conn.data ? Object.values(conn.data.discord).filter(Boolean).length + Number(conn.data.pterodactyl.key) : 0;
  const ownMinutes = async () => {
    const v = await askText({ title: t("keeper.ownAsk"), value: String(p.focusMinutes) });
    const n = Math.round(Number(v));
    if (v && n >= 5 && n <= 180) setPrefs({ focusMinutes: n });
  };
  const [install, setInstall] = useState<InstallPrompt | null>(null);
  useEffect(() => {
    const h = (e: Event) => (e.preventDefault(), setInstall(e as InstallPrompt));
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);

  const logout = async (all: boolean) => {
    await api(all ? "/api/auth/logout-all" : "/api/auth/logout", { method: "POST" }).catch(() => undefined);
    if (all) await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    leave();
    // "me" is emptied, not removed: the app listens to that very query to show the login page.
    queryClient.setQueryData(["me"], null);
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
  };

  return (
    <>
      <PageHeader title={t("settings.title")} />
      <Keeper
        notify={p.notify && perm === "granted"}
        locked={Boolean(tfa.data?.enabled)}
        keys={keys}
        onNotify={(on) => void enable(on)}
        drawers={{
          device: (<Group title={t("settings.device")} lead={t("settings.lead")}>
        <Line label={t("settings.language")}>
          <Segmented
            label={t("settings.language")}
            value={p.lang}
            options={[
              ["fr", "Français"],
              ["en", "English"],
            ]}
            onChange={(lang) => setPrefs({ lang })}
          />
        </Line>
        <Line label={t("settings.focus")}>
          <Segmented label={t("settings.focus")} value={p.focusMinutes} options={[...[...new Set([15, 25, 50, p.focusMinutes])].sort((a, b) => a - b).map((n) => [n, t("settings.minutes", { n })] as const), [0, t("keeper.other")] as const]} onChange={(n) => (n ? setPrefs({ focusMinutes: n }) : void ownMinutes())} />
        </Line>
        <Line label={t("settings.ambient")}>
          <Segmented
            label={t("settings.ambient")}
            value={p.life}
            options={[
              [0, t("realm.life.0")],
              [1, t("realm.life.1")],
              [2, t("realm.life.2")],
            ]}
            onChange={setLife}
          />
        </Line>
        <Suspense fallback={<div className="h-96" />}>
          <ThemeChoice />
        </Suspense>
        <SwitchRow label={t("settings.sound")} checked={p.sound} onChange={(sound) => setPrefs({ sound })} />
        <Carry />
      </Group>),
          notify: <NotifyAndDesktop perm={perm} enable={enable} />,
          lights: (<Group title={t("lights.settings")} lead={t("lights.settingsLead")}>
        <Link href="/lights" className="pill-line">
          {t("lights.settingsOpen")}
        </Link>
      </Group>),
          moodle: <MoodlePanel />,
          conn: <ConnectionsPanel />,
          tfa: (
            <div className="space-y-9">
              <TwoFactorPanel />
              <PasskeyPanel />
            </div>
          ),
          account: (<Group title={t("settings.account")}>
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
      </Group>),
          state: (<Group title={t("settings.state")}>
        <dl>
          {[
            [t("settings.mail"), mail.data ? (mail.data.configured ? `${t("settings.on")}, ${mail.data.account}` : t("settings.off")) : "…"],
            [t("settings.discord"), mail.data ? (mail.data.notify ? t("settings.on") : t("settings.off")) : "…"],
            [t("settings.version"), `${build.commit}, ${new Date(build.date).toLocaleDateString(p.lang === "fr" ? "fr-FR" : "en-GB")}`],
          ].map(([k, v]) => (
            <div key={k} className="row flex flex-wrap items-baseline justify-between gap-x-5 gap-y-0.5 py-3 text-[15px]">
              <dt className="text-ivory-400">{k}</dt>
              <dd className="num min-w-0 break-words text-ivory-100">{v}</dd>
            </div>
          ))}
        </dl>
      </Group>),
        }}
      />
    </>
  );
}

interface PasskeyList {
  possible: boolean;
  host: string;
  keys: { id: string; name: string; host: string; createdAt: string; usedAt: string | null }[];
}
/** Face ID, a fingerprint or Windows Hello in place of the password and its code. */
function PasskeyPanel() {
  const t = useT();
  const p = usePrefs();
  const qc = useQueryClient();
  const admin = useAdmin();
  const tfa = useQuery({ queryKey: ["2fa"], queryFn: () => api<{ enabled: boolean }>("/api/auth/2fa") });
  const list = useQuery({ queryKey: ["passkeys"], queryFn: () => api<PasskeyList>("/api/auth/passkeys") });
  const again = () => void qc.invalidateQueries({ queryKey: ["passkeys"] });
  const add = useMutation({ mutationFn: addPasskey, onSuccess: (ok) => ok && (toast(t("pk.added")), again()) });
  const remove = useMutation({ mutationFn: (id: string) => api(`/api/auth/passkeys/${encodeURIComponent(id)}`, { method: "DELETE" }), onSuccess: again });
  const name = faceName(t("auth.fingerprint"));
  // The codes come first: they are what gets you back in without the device.
  if (!list.data || !tfa.data?.enabled) return null;
  const day = (d: string) => new Date(d).toLocaleDateString(p.lang === "fr" ? "fr-FR" : "en-GB");
  const usable = list.data.possible && passkeysSupported();
  return (
    <Group title={t("pk.title", { name })} lead={t("pk.lead")}>
      <div className="space-y-4 text-sm">
        {list.data.keys.length > 0 && (
          <ul>
            {list.data.keys.map((k) => (
              <li key={k.id} className="row flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] text-ivory-100">{k.name}</span>
                  <span className="block text-[13px] text-ivory-400">
                    {t("pk.since", { date: day(k.createdAt) })}
                    {k.usedAt && `, ${t("pk.used", { date: day(k.usedAt) })}`}
                  </span>
                </span>
                {admin.open && (
                  <button className="pill-ghost min-h-10 text-ivory-400" disabled={remove.isPending} onClick={() => remove.mutate(k.id)} aria-label={t("pk.removeOf", { name: k.name })}>
                    {t("pk.remove")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!usable ? (
          <p className="text-ivory-400">{t("pk.https")}</p>
        ) : admin.open ? (
          <button className="pill-red min-h-10" disabled={add.isPending} onClick={() => add.mutate()}>
            {t("pk.add", { name })}
          </button>
        ) : (
          <AdminBar />
        )}
        {(add.isError || remove.isError) && (
          <p role="alert" className="text-crimson-400">
            {t("pk.failed")}
          </p>
        )}
      </div>
    </Group>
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
    onSuccess: () => (setTurningOff(false), done(), void qc.invalidateQueries({ queryKey: ["passkeys"] }), void qc.invalidateQueries({ queryKey: ["admin"] })),
    onError: () => setError(t("tfa.badCode")),
  });
  const codeField = (
    <input
      inputMode="text"
      autoComplete="one-time-code"
      className="field num w-44 text-center tracking-[0.2em]"
      placeholder="123 456"
      value={code}
      onChange={(e) => setCode(e.target.value)}
      aria-label={t("tfa.code")}
      aria-invalid={Boolean(error)}
    />
  );
  return (
    <Group title={t("tfa.title")} lead={st.data?.enabled ? undefined : t("tfa.lead")}>
      {!st.data ? (
        <p className="text-sm text-ivory-500">…</p>
      ) : recovery ? (
        <div className="panel p-5">
          <p className="title mb-1.5 text-ivory-50">{t("tfa.recoveryTitle")}</p>
          <p className="mb-3 text-sm text-ivory-300">{t("tfa.recoveryLead")}</p>
          <ul className="num mb-5 grid grid-cols-2 gap-x-6 gap-y-2 text-[17px] text-ivory-100">
            {recovery.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button className="pill-line" onClick={() => void copyText(recovery.join("\n"), t("ops.copied"))}>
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
            <button className="pill-line" onClick={() => setTurningOff(true)}>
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
          <button className="pill-red" onClick={() => start.mutate()} disabled={start.isPending}>
            {t("tfa.turnOn")}
          </button>
        </div>
      )}
    </Group>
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
    <Group title={t("conn.title")} lead={t("conn.lead")}>
      <AdminBar />
      <h3 className="title mb-1 text-[15px] text-ivory-100">Discord</h3>
      <p className="mb-2 max-w-[60ch] text-[13px] text-ivory-400">
        {t("dc.settingsHint")}{" "}
        <Link href="/server/automations?t=discord" className="link">
          {t("dc.settingsLink")}
        </Link>
      </p>
      <ul>
        {channels.map(([ch, label]) => (
          <li key={ch} className="row flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2 text-sm">
            <span className="w-full text-ivory-200 sm:w-28 sm:shrink-0">{label}</span>
            <input
              className="field min-w-0 flex-1"
              type="password"
              autoComplete="off"
              placeholder={st.data?.discord[ch] ? t("conn.set") : t("conn.webhookHint")}
              value={draft[ch] ?? ""}
              onChange={(e) => setDraft({ ...draft, [ch]: e.target.value })}
              aria-label={`${label} webhook`}
            />
            {st.data?.discord[ch] && (
              <>
                <button className="pill-line" onClick={() => void test(ch)}>
                  {t("conn.test")}
                </button>
                <button
                  className="pill-ghost size-10 px-0 text-ivory-400 hover:text-crimson-300"
                  onClick={() => save.mutate({ discord: { [ch]: null } })}
                  aria-label={t("conn.remove")}
                >
                  <Icon name="trash" className="size-4" />
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      <h3 className="title mb-3 mt-7 text-[15px] text-ivory-100">Pterodactyl</h3>
      <div className="flex flex-wrap gap-2 text-sm">
        <input
          className="field min-w-[14rem] flex-1"
          placeholder={st.data?.pterodactyl.url || "http://192.168.x.x:8085"}
          value={ptero.url ?? ""}
          onChange={(e) => setPtero({ ...ptero, url: e.target.value })}
          aria-label={t("conn.pteroUrl")}
        />
        <input
          className="field min-w-[14rem] flex-1"
          type="password"
          autoComplete="off"
          placeholder={st.data?.pterodactyl.key ? t("conn.set") : "ptlc_…"}
          value={ptero.key ?? ""}
          onChange={(e) => setPtero({ ...ptero, key: e.target.value })}
          aria-label={t("conn.pteroKey")}
        />
      </div>
      <p className="mt-2 text-[13px] text-ivory-400">{t("conn.pteroHint")}</p>
      <div className="mt-5 flex items-center gap-3">
        <button
          className="pill-red"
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
        {msg && (
          <span role="status" className="min-w-0 break-words text-sm text-ivory-300">
            {msg}
          </span>
        )}
      </div>
    </Group>
  );
}
