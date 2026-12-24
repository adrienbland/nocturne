import type { DiscordBotState } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { toast } from "../../lib/menu";
import { Field, LoadError, SectionTitle, Segmented, Skeleton } from "../ui";
import { useAdmin } from "./admin";
import { Horn } from "./engine/Gears";
import { Confirm, StateDot, useSend } from "./kit";

/** The user's own Discord server: three steps to make it, then a line per channel. */

type Mode = "on" | "silent" | "off";

export function DiscordView() {
  const t = useT();
  const admin = useAdmin();
  const [token, setToken] = useState("");
  const [editing, setEditing] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const q = useQuery({
    queryKey: ["discord"],
    queryFn: () => api<DiscordBotState>("/api/discord"),
    // While the invitation is awaited, the server shows up by itself.
    refetchInterval: (x) => (x.state.data?.token && !x.state.data.guilds.length ? 5000 : 30_000),
  });
  const save = useSend((v: string | null) => api<DiscordBotState>("/api/discord/token", { method: "PUT", body: { token: v } }), ["discord"], (s) => (setToken(""), setEditing(false), s.name && void toast(t("dc.saved", { name: s.name }))));
  const make = useSend((guild: string) => api<DiscordBotState>("/api/discord/setup", { body: { guild, home: location.origin } }), ["discord"], () => void toast(t("dc.done")));
  const modes = useSend((m: Record<string, Mode>) => api("/api/discord/modes", { method: "PUT", body: { modes: m } }), ["discord"]);
  const tryIt = useSend((channel: string) => api("/api/discord/test", { body: { channel } }), [], () => void toast(t("dc.tried")));
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const s = q.data;
  const can = admin.open && s.live;
  const ready = s.channels.some((c) => c.ready);
  const guild = pick ?? s.guild ?? s.guilds[0]?.id ?? null;
  const here = s.guilds.find((g) => g.id === guild);
  const groups = [...new Set(s.channels.map((c) => c.group))];
  const form = (
    <form className="mt-3 flex max-w-xl flex-wrap items-end gap-2" onSubmit={(e) => (e.preventDefault(), save.mutate(token.trim()))}>
      <div className="min-w-0 flex-1 basis-64">
        <Field label={t("dc.token")} hint={t("dc.tokenHint")}>
          <input className="field" type="password" autoComplete="off" value={token} disabled={!admin.open} onChange={(e) => setToken(e.target.value)} />
        </Field>
      </div>
      <button className="pill-red mb-6" disabled={!admin.open || !token.trim() || save.isPending}>
        {t("dc.save")}
      </button>
    </form>
  );

  return (
    <>
      {!s.live && <p className="mb-6 text-[13px] text-ember-400">{t("dc.dev")}</p>}
      {s.error && (
        <p role="alert" className="mb-6 text-sm text-crimson-400">
          {s.error}
        </p>
      )}
      {!ready ? (
        <section className="max-w-3xl">
          <p className="voice mb-9 text-[clamp(1.2rem,2.2vw,1.6rem)] text-ivory-100">{t("dc.lead")}</p>
          <ol className="space-y-9">
            <Step n={1} done={!!s.name} title={t("dc.s1")}>
              {s.name && !editing ? (
                <p>
                  {t("dc.saved", { name: s.name })}{" "}
                  <button className="link" onClick={() => setEditing(true)}>
                    {t("dc.change")}
                  </button>
                </p>
              ) : (
                <>
                  <p>{t("dc.s1a")}</p>
                  <p>{t("dc.s1b")}</p>
                  <a className="pill-line mt-3 inline-flex" href="https://discord.com/developers/applications" target="_blank" rel="noopener">
                    {t("dc.portal")}
                  </a>
                  {form}
                  {!admin.open && <p className="text-[13px] text-ivory-500">{t("server.needAdmin")}</p>}
                </>
              )}
            </Step>
            <Step n={2} done={!!here} off={!s.name} title={t("dc.s2")}>
              {s.guilds.length > 1 ? (
                <Field label={t("dc.which")}>
                  <select className="field max-w-xs" value={guild ?? ""} onChange={(e) => setPick(e.target.value)}>
                    {s.guilds.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : here ? (
                <p>{t("dc.invited", { name: here.name })}</p>
              ) : (
                <p>{t("dc.wait")}</p>
              )}
              {s.invite && !here && (
                <a className="pill-red mt-3 inline-flex" href={s.invite} target="_blank" rel="noopener">
                  {t("dc.invite")}
                </a>
              )}
            </Step>
            <Step n={3} off={!here} title={t("dc.s3")}>
              <p>{t("dc.s3lead", { n: s.channels.length })}</p>
              <button className="pill-red mt-3" disabled={!can || !here || make.isPending} onClick={() => make.mutate(guild!)}>
                {make.isPending ? t("dc.making") : t("dc.make")}
              </button>
            </Step>
          </ol>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-x-14 gap-y-12 lg:grid-cols-[1.5fr_1fr]">
          <section>
            <SectionTitle
              action={
                <button className="pill-line" disabled={!can || make.isPending} onClick={() => make.mutate(s.guild!)}>
                  {make.isPending ? t("dc.connecting") : t("dc.repair")}
                </button>
              }
            >
              {here?.name ?? t("dc.channels")}
            </SectionTitle>
            <p className="mb-6 flex items-center gap-2 text-sm text-ivory-300">
              <StateDot tone={s.line === "on" ? "on" : s.line === "connecting" ? "wait" : "bad"} /> {t(`dc.${s.line}`)}
            </p>
            <p className="mb-6 max-w-[60ch] text-[13px] leading-relaxed text-ivory-400">{t("dc.channelsLead")}</p>
            {groups.map((g) => (
              <div key={g} className="mb-8">
                <h3 className="title mb-2 text-[17px] text-ivory-50">{g}</h3>
                <ul className="e-tubes">
                  {s.channels
                    .filter((c) => c.group === g)
                    .map((c) => (
                      <li key={c.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2">
                        <Horn mode={c.mode} ready={c.ready} />
                        <span className="min-w-0 flex-1 basis-44">
                          <span className="block text-[15px] text-ivory-100">
                            <span className="text-ivory-500"># </span>
                            {c.name} {!c.ready && <span className="text-[13px] text-ember-400">{t("dc.missing")}</span>}
                          </span>
                          <span className="block text-[13px] text-ivory-500">{c.topic}</span>
                        </span>
                        {c.key !== "commands" && <Segmented<Mode>
                          label={t("dc.modeOf", { name: c.name })}
                          value={modes.isPending && modes.variables[c.key] ? modes.variables[c.key]! : c.mode}
                          // The board never makes a sound: it is shown, or not.
                          options={(c.key === "board" ? (["on", "off"] as const) : (["on", "silent", "off"] as const)).map((m) => [m, t(c.key === "board" && m === "on" ? "dc.mode.shown" : `dc.mode.${m}`)] as const)}
                          onChange={(v) => can && modes.mutate({ [c.key]: v })}
                        />}
                        {!["board", "commands"].includes(c.key) && <button className="link min-h-10 text-[13px]" disabled={!can || !c.ready || c.mode === "off"} onClick={() => tryIt.mutate(c.key)}>
                          {t("dc.try")}
                        </button>}
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </section>
          <section>
            <SectionTitle>{t("dc.commands")}</SectionTitle>
            <p className="mb-4 text-[13px] leading-relaxed text-ivory-400">{t("dc.commandsLead")}</p>
            <dl>
              {s.commands.map((c) => (
                <div key={c.name} className="row py-2.5">
                  <dt className="font-mono text-sm text-ivory-100">/{c.name}</dt>
                  <dd className="text-[13px] text-ivory-400">{c.description}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-8">
              {editing ? form : <button className="pill-line" onClick={() => setEditing(true)}>{t("dc.change")}</button>}
              <button className="pill-ghost ml-2 text-crimson-400" disabled={!admin.open} onClick={() => setLeaving(true)}>
                {t("dc.unlink")}
              </button>
            </div>
          </section>
        </div>
      )}
      {leaving && (
        <Confirm title={t("dc.unlinkTitle")} action={t("dc.unlink")} onYes={() => save.mutate(null)} onClose={() => setLeaving(false)}>
          <p>{t("dc.unlinkLead")}</p>
        </Confirm>
      )}
    </>
  );
}

function Step({ n, title, done, off, children }: { n: number; title: string; done?: boolean; off?: boolean; children: ReactNode }) {
  return (
    <li className={`flex gap-5 ${off ? "opacity-50" : ""}`}>
      <span className={`figure w-8 shrink-0 text-4xl ${done ? "text-sage-400" : "text-ivory-500"}`} aria-hidden="true">
        {n}
      </span>
      <div className="min-w-0 flex-1 text-[15px] leading-relaxed text-ivory-300">
        <h3 className="title mb-1 text-[17px] text-ivory-50">{title}</h3>
        {children}
      </div>
    </li>
  );
}
