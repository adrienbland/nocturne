import { useLayoutEffect, useState } from "react";
import { Etching } from "../components/Etching";
import { useT } from "../i18n";
import { api, ApiError } from "../lib/api";
import { setSky } from "../lib/sky";

export function Login({ onSuccess }: { onSuccess: () => void }) {
  const t = useT();
  const [password, setPassword] = useState("");
  // Second step: the password was right, the server asks for the code.
  const [needCode, setNeedCode] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // The light stands right behind the moon.
  useLayoutEffect(() => setSky(0.55), []);

  return (
    <main className="relative z-[1] flex min-h-dvh flex-col items-center justify-center overflow-x-clip px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      <div className="over-moon">
        <Etching lines={104} className="moon" />
        <h1 className="word display-wide text-ivory-50" data-text="NOCTURNE">
          <span>NOCTURNE</span>
        </h1>
      </div>
      <p className="voice mb-7 mt-3 text-center text-[clamp(1.1rem,2.4vw,1.5rem)] text-ivory-200 md:mt-5">{t("auth.title")}</p>
      <div className="w-full max-w-[21rem]">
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
              <p id="code-hint" className="text-center text-[13px] text-ivory-400">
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
