import { browserSupportsWebAuthn, startAuthentication, startRegistration, type AuthenticationResponseJSON, type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { api } from "./api";

/** Passkeys: the device recognises its owner instead of the password and its code. */

/** On this device since a key was made or used here: the login page may ask at once. */
const HERE = "nocturne.passkey";
const remember = () => {
  try {
    localStorage.setItem(HERE, "1");
  } catch {
    // private window
  }
};
export const passkeyHere = () => {
  try {
    return localStorage.getItem(HERE) === "1";
  } catch {
    return false;
  }
};
/** Left on purpose: the login page then waits to be asked, or it would let you straight back in. */
let left = false;
export const leave = () => void (left = true);
export const passkeyAtOnce = () => passkeyHere() && !left;
export const passkeysSupported = () => window.isSecureContext && browserSupportsWebAuthn();

/** What the person knows it by. */
export function faceName(fallback: string): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "Face ID";
  if (/iPad|Macintosh/.test(ua)) return "Touch ID";
  if (/Windows/.test(ua)) return "Windows Hello";
  return fallback;
}
/** "iPhone", "Windows"…: the name a new key gets. */
export const deviceName = () => /iPhone|iPad|Android|Windows|Macintosh|Linux/.exec(navigator.userAgent)?.[0].replace("Macintosh", "Mac") ?? "Passkey";

/** Null when this address has no key yet. */
export const passkeyOptions = (what: "login" | "admin" = "login") =>
  api<{ options: PublicKeyCredentialRequestOptionsJSON | null }>(what === "admin" ? "/api/auth/passkey/admin/options" : "/api/auth/passkey/options", { method: "POST" }).then((r) => r.options);

/** Asks the device, then the server. False when the person closed the window. */
export async function askPasskey(what: "login" | "admin", ready?: PublicKeyCredentialRequestOptionsJSON | null): Promise<boolean> {
  const options = ready ?? (await passkeyOptions(what));
  if (!options) return false;
  let response: AuthenticationResponseJSON;
  try {
    response = await startAuthentication({ optionsJSON: options });
  } catch {
    return false;
  }
  await api(`/api/auth/passkey/${what}`, { body: { response } });
  remember();
  left = false;
  return true;
}

/** False when the person closed the window. */
export async function addPasskey(): Promise<boolean> {
  const options = await api<PublicKeyCredentialCreationOptionsJSON>("/api/auth/passkeys/options", { method: "POST" });
  try {
    const response = await startRegistration({ optionsJSON: options });
    await api("/api/auth/passkeys", { body: { response, name: deviceName() } });
  } catch (e) {
    // Already known on this device: nothing to add, it can be used
    if (e instanceof Error && e.name === "InvalidStateError") return (remember(), true);
    if (e instanceof Error && (e.name === "NotAllowedError" || e.name === "AbortError")) return false;
    throw e;
  }
  remember();
  return true;
}
