import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Threshold } from "../components/realm/moon/Threshold";
import { useT } from "../i18n";
import { api, ApiError } from "../lib/api";
import { askPasskey, faceName, passkeyHere, passkeyOptions, passkeysSupported } from "../lib/passkey";
import { setSky } from "../lib/sky";

export function Login({ onSuccess }: { onSuccess: () => void }) {
  const t = useT();
  const [password, setPassword] = useState("");
  // Second step: the password was right, the server asks for the code.
  const [needCode, setNeedCode] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [tried, setTried] = useState(0);

  // The light stands right behind the moon.
  useLayoutEffect(() => setSky(0.55), []);

  // Face ID and the like. The options are asked ahead: the browser wants its window to follow the tap at once.
  const [face, setFace] = useState<PublicKeyCredentialRequestOptionsJSON | null>(null);
  const prepare = useCallback(() => (passkeysSupported() ? passkeyOptions().then((o) => (setFace(o), o), () => null) : Promise.resolve(null)), []);
  const enter = useCallback(
    async (options: PublicKeyCredentialRequestOptionsJSON) => {
      setBusy(true);
      setError(null);
      try {
        if (await askPasskey("login", options)) return setOpen(true);
      } catch (err) {
        setTried((n) => n + 1);
        setError(t(err instanceof ApiError ? (err.status === 429 ? "auth.tooMany" : "auth.faceWrong") : "auth.offline"));
      } finally {
        setBusy(false);
      }
      // Each challenge serves once.
      void prepare();
    },
    [prepare, t],
  );
  // On a device that has its key, asked at once.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void prepare().then((o) => o && passkeyHere() && void enter(o));
  }, [prepare, enter]);
  // They last five minutes; a page left open gets new ones.
  useEffect(() => {
    const id = setInterval(() => void prepare(), 4 * 60_000);
    return () => clearInterval(id);
  }, [prepare]);

  return (
    <Threshold open={open} tried={tried} level={needCode ? 0.5 + Math.min(1, code.replace(/\D/g, "").length / 6) / 2 : Math.min(1, password.length / 16) * 0.5} onIn={onSuccess}>
      <main className="gate-words">
        <h1 className="display-wide gate-name">NOCTURNE</h1>
        <p className="voice gate-voice">{t("auth.title")}</p>
        <form
          className="gate-lock space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await api("/api/auth/login", { body: needCode ? { password, code } : { password } });
              setOpen(true);
            } catch (err) {
              const twoFactor = err instanceof ApiError && (err.body as { twoFactor?: boolean } | null)?.twoFactor;
              if (twoFactor && !needCode) {
                setNeedCode(true);
                return;
              }
              setTried((n) => n + 1);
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
          <button className="pill-red h-12 w-full text-base" disabled={busy || open || !password || (needCode && !code)}>
            {t("auth.submit")}
          </button>
          {face && !needCode && (
            <button type="button" className="pill-line h-12 w-full text-base" disabled={busy || open} onClick={() => void enter(face)}>
              {t("auth.face", { name: faceName(t("auth.fingerprint")) })}
            </button>
          )}
        </form>
      </main>
    </Threshold>
  );
}
