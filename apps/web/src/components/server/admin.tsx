import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { Empty } from "../ui";

/** The admin mode: a fresh two-step code opens the sensitive tools for 15 minutes. */

interface AdminState {
  available: boolean;
  until: string | null;
}
export const useAdmin = () => {
  const q = useQuery({ queryKey: ["admin"], queryFn: () => api<AdminState>("/api/auth/admin"), refetchInterval: 30_000 });
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const left = q.data?.until ? Math.max(0, Date.parse(q.data.until) - Date.now()) : 0;
  return { ...q, open: left > 0, left };
};

export function AdminBar() {
  const t = useT();
  const a = useAdmin();
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [asking, setAsking] = useState(false);
  const open = useMutation({
    mutationFn: () => api<{ until: string }>("/api/auth/admin", { body: { code } }),
    onSuccess: () => (setCode(""), setAsking(false), void qc.invalidateQueries({ queryKey: ["admin"] })),
  });
  const close = useMutation({
    mutationFn: () => api("/api/auth/admin", { method: "DELETE" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin"] }),
  });
  if (!a.data) return null;
  const mm = Math.floor(a.left / 60000);
  const ss = String(Math.floor((a.left % 60000) / 1000)).padStart(2, "0");
  return (
    <div
      className={`mb-8 flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-sm ${a.open ? "panel shadow-[inset_3px_0_0_#D7263D]" : "panel-quiet"}`}
      role="status"
    >
      {a.open ? (
        <>
          <span className="text-ivory-100">
            {t("admin.open")} <span className="num text-crimson-400">{`${mm}:${ss}`}</span>
          </span>
          <button className="pill-ghost ml-auto" onClick={() => close.mutate()}>
            {t("admin.close")}
          </button>
        </>
      ) : !a.data.available ? (
        <>
          <span className="text-ivory-300">{t("admin.need2fa")}</span>
          <Link href="/settings" className="pill-line ml-auto">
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
          <button className="pill-red" disabled={!code || open.isPending}>
            {t("admin.unlock")}
          </button>
          {open.isError && <span className="text-crimson-400">{open.error instanceof ApiError ? t("tfa.badCode") : String(open.error)}</span>}
        </form>
      ) : (
        <>
          <span className="min-w-0 flex-1 basis-60 text-ivory-300">{t("admin.closed")}</span>
          <button className="pill-red ml-auto" onClick={() => setAsking(true)}>
            {t("admin.openBtn")}
          </button>
        </>
      )}
    </div>
  );
}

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
  const u = ["o", "Ko", "Mo", "Go", "To"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) ((n /= 1024), i++);
  return `${n.toLocaleString(undefined, { maximumFractionDigits: n < 10 ? 1 : 0 })} ${u[i]}`;
}
