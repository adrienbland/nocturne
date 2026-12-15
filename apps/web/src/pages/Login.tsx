import { useState } from "react";
import { MoonRing } from "../components/MoonRing";
import { useT } from "../i18n";
import { api, ApiError } from "../lib/api";

export function Login({ onSuccess }: { onSuccess: () => void }) {
  const t = useT();
  const [password, setPassword] = useState("");
  // Second step: the password was right, the server asks for the code.
  const [needCode, setNeedCode] = useState(false);
  const [code, setCode] = useState("");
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
              await api("/api/auth/login", { body: needCode ? { password, code } : { password } });
              onSuccess();
            } catch (err) {
              const twoFactor = err instanceof ApiError && (err.body as { twoFactor?: boolean } | null)?.twoFactor;
              if (twoFactor && !needCode) {
                setNeedCode(true);
                return;
              }
              setError(
                err instanceof ApiError
                  ? err.status === 429
                    ? t("auth.tooMany")
                    : err.status === 401
                      ? t(needCode ? "auth.wrongCode" : "auth.wrong")
                      : t("auth.offline")
                  : t("auth.offline"),
              );
              if (needCode) setCode("");
              else setPassword("");
            } finally {
              setBusy(false);
            }
          }}
        >
          {needCode ? (
            <>
              <label className="block text-center text-sm text-ivory-300" htmlFor="code">
                {t("auth.codeLabel")}
              </label>
              <input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123 456"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "pw-err" : "code-hint"}
                className="field num h-12 text-center text-xl tracking-[0.3em]"
              />
              <p id="code-hint" className="text-center text-xs text-ivory-500">
                {t("auth.codeHint")}
              </p>
            </>
          ) : (
            <>
              <label className="sr-only" htmlFor="pw">
                {t("auth.password")}
              </label>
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
            </>
          )}
          {error && (
            <p id="pw-err" role="alert" className="text-center text-sm text-crimson-400">
              {error}
            </p>
          )}
          <button className="pill-red h-12 w-full text-base" disabled={busy || !password || (needCode && !code)}>
            {t("auth.submit")}
          </button>
        </form>
      </div>
    </main>
  );
}
