import { useState } from "react";
import { MoonRing } from "../components/MoonRing";
import { useT } from "../i18n";
import { api, ApiError } from "../lib/api";

export function Login({ onSuccess }: { onSuccess: () => void }) {
  const t = useT();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <main className="relative z-[1] grid min-h-dvh place-items-center px-6 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-10 flex flex-col items-center text-center">
          <MoonRing progress={0} className="size-36" label="Nocturne" />
          <h1 className="display-wide mt-8 text-[clamp(2.6rem,12vw,3.6rem)]">NOCTURNE</h1>
          <p className="mt-3 text-ivory-400">{t("auth.title")}</p>
        </div>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await api("/api/auth/login", { body: { password } });
              onSuccess();
            } catch (err) {
              setError(err instanceof ApiError ? (err.status === 429 ? t("auth.tooMany") : err.status === 401 ? t("auth.wrong") : t("auth.offline")) : t("auth.offline"));
              setPassword("");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="sr-only" htmlFor="pw">{t("auth.password")}</label>
          <input
            id="pw"
            type="password"
            autoComplete="current-password"
            autoFocus
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t("auth.password")}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "pw-err" : undefined}
            className="field h-12 text-center text-base"
          />
          {error && <p id="pw-err" role="alert" className="text-center text-sm text-crimson-400">{error}</p>}
          <button className="pill-red h-12 w-full text-base" disabled={busy || !password}>{t("auth.submit")}</button>
        </form>
      </div>
    </main>
  );
}
