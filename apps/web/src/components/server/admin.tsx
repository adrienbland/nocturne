import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { Empty } from "../ui";
import { askPasskey, faceName, passkeyHere, passkeysSupported } from "../../lib/passkey";
import { lng } from "./engine/lng";

/** The admin mode: a fresh two-step code opens the sensitive tools for the chosen time, 12 hours by default. */

interface AdminState {
  available: boolean;
  /** Length chosen in the bar; each use starts it again. */
  hours: number;
  until: string | null;
}
/** Is the admin mode open? Pages only hear of it when it closes; `live` is for whoever shows the time left. */
export const useAdmin = (live = false) => {
  const { data, isPending, refetch } = useQuery({ queryKey: ["admin"], queryFn: () => api<AdminState>("/api/auth/admin"), refetchInterval: 30_000 });
  const [, tick] = useState(0);
  const left = data?.until ? Math.max(0, Date.parse(data.until) - Date.now()) : 0;
  const open = left > 0;
  const until = data?.until;
  useEffect(() => {
    if (!open) return;
    const again = () => tick((n) => n + 1);
    if (live) {
      const id = setInterval(again, 20_000);
      return () => clearInterval(id);
    }
    const id = setTimeout(again, Math.min(2 ** 31 - 1, Date.parse(until!) - Date.now() + 50));
    return () => clearTimeout(id);
  }, [open, until, live]);
  return { data, isPending, refetch, open, left };
};

/** `tucked`: open, it stands at the end of the tabs instead of taking a line. */
export function AdminBar({ tucked = false }: { tucked?: boolean }) {
  const t = useT();
  const a = useAdmin(true);
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [asking, setAsking] = useState(false);
  const open = useMutation({
    mutationFn: () => api<{ until: string }>("/api/auth/admin", { body: { code } }),
    onSuccess: () => (setCode(""), setAsking(false), void qc.invalidateQueries({ queryKey: ["admin"] })),
  });
  // Face ID and the like, on a device that already has its key
  const face = useMutation({
    mutationFn: () => askPasskey("admin"),
    onSuccess: (ok) => (ok ? void qc.invalidateQueries({ queryKey: ["admin"] }) : setAsking(true)),
    onError: () => setAsking(true),
  });
  const close = useMutation({
    mutationFn: () => api("/api/auth/admin", { method: "DELETE" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin"] }),
  });
  const hours = useMutation({
    mutationFn: (h: number) => api("/api/auth/admin", { method: "PUT", body: { hours: h } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin"] }),
  });
  if (!a.data) return null;
  if (a.open)
    return (
      <div className={`mb-6 flex items-center gap-x-3 text-[13px] text-ivory-400 ${tucked ? "max-md:-mt-3 md:relative md:z-[1] md:-mt-[5rem] md:mb-10 md:ml-auto md:h-10 md:w-fit" : "md:-mt-3"}`} role="status">
        <span className="size-2 rounded-full bg-crimson-500" aria-hidden="true" />
        <span className="whitespace-nowrap">
          <span className="max-[379px]:hidden">{t("admin.open")}</span> <span className="num text-ivory-100">{timeLeft(a.left)}</span>
        </span>
        <span className="ml-auto flex items-center gap-1">
          <select className="field h-9 !w-[4.9rem] border-0 bg-transparent py-0 text-[13px]" aria-label={t("admin.hours")} title={t("admin.hours")} value={hours.isPending ? hours.variables : a.data.hours} onChange={(e) => hours.mutate(Number(e.target.value))}>
            {[1, 12, 24, 168].map((h) => (
              <option key={h} value={h}>
                {h === 168 ? t("admin.week") : `${h} h`}
              </option>
            ))}
          </select>
          <button className="pill-ghost h-9 px-3 text-[13px] max-md:min-h-10" onClick={() => close.mutate()}>
            {t("admin.close")}
          </button>
        </span>
      </div>
    );
  return (
    <div
      className="panel-quiet mb-8 flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-sm"
      role="status"
    >
      {!a.data.available ? (
        <>
          <span className="text-ivory-300">{t("admin.need2fa")}</span>
          <Link href="/settings#tfa" className="pill-line ml-auto">
            {t("code.go2fa")}
          </Link>
        </>
      ) : asking ? (
        <form className="flex flex-1 flex-wrap items-center gap-2" onSubmit={(e) => (e.preventDefault(), open.mutate())}>
          <label htmlFor="admin-code" className="text-ivory-300">
            {t("admin.codeLabel")}
          </label>
          <input
            id="admin-code"
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            className="field num w-36 text-center tracking-[0.2em]"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            aria-invalid={open.isError}
          />
          <button className="pill-red min-h-10" disabled={!code || open.isPending}>
            {t("admin.unlock")}
          </button>
          {open.isError && <span className="text-crimson-400">{open.error instanceof ApiError ? t("tfa.badCode") : String(open.error)}</span>}
        </form>
      ) : (
        <>
          <span className="min-w-0 flex-1 basis-60 text-ivory-300">{t("admin.closed")}</span>
          <button className="pill-red ml-auto min-h-10" disabled={face.isPending} onClick={() => (passkeysSupported() && passkeyHere() ? face.mutate() : setAsking(true))}>
            {passkeysSupported() && passkeyHere() ? t("auth.faceOpen", { name: faceName(t("auth.fingerprint")) }) : t("admin.openBtn")}
          </button>
        </>
      )}
    </div>
  );
}

/** "6 j", "11 h 58", "14 min". */
const timeLeft = (ms: number) => {
  const m = Math.floor(ms / 60_000);
  return m >= 2880 ? `${Math.floor(m / 1440)} j` : m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${Math.max(1, m)} min`;
};

/** Shown in place of a tool that needs the admin mode while it is closed. */
export function AdminGate({ children }: { children: ReactNode }) {
  const t = useT();
  const a = useAdmin();
  if (a.open) return <>{children}</>;
  return (
    <Empty title={t("admin.gateTitle")}>{t("admin.gateLead")}</Empty>
  );
}

/** "12 Go", "1,4 To". */
export function bytes(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  const u = lng() === "fr-FR" ? ["o", "Ko", "Mo", "Go", "To"] : ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) ((n /= 1024), i++);
  return `${n.toLocaleString(lng(), { maximumFractionDigits: n < 10 ? 1 : 0 })} ${u[i]}`;
}
