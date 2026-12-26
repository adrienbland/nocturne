import { browserSupportsWebAuthn, startAuthentication, startRegistration, type AuthenticationResponseJSON, type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { api, ApiError } from "./api";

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
export const passkeyOptions = () => api<{ options: PublicKeyCredentialRequestOptionsJSON | null }>("/api/auth/passkey/options", { method: "POST" }).then((r) => r.options);

/** Asks the device, then the server. False when the person closed the window. */
export async function askPasskey(what: "login" | "admin", ready?: PublicKeyCredentialRequestOptionsJSON | null): Promise<boolean> {
  const options = ready ?? (await passkeyOptions());
  if (!options) return false;
  let response: AuthenticationResponseJSON;
  try {
    response = await startAuthentication({ optionsJSON: options });
  } catch {
    return false;
  }
  await api(`/api/auth/passkey/${what}`, { body: { response } });
  remember();
  return true;
}

/** False when the person closed the window. */
export async function addPasskey(): Promise<boolean> {
  const options = await api<PublicKeyCredentialCreationOptionsJSON>("/api/auth/passkeys/options", { method: "POST" });
  try {
    const response = await startRegistration({ optionsJSON: options });
    await api("/api/auth/passkeys", { body: { response, name: deviceName() } });
  } catch (e) {
    if (e instanceof ApiError) throw e;
    // Already known on this device: nothing to add, it can be used
    if (e instanceof Error && e.name === "InvalidStateError") return (remember(), true);
    return false;
  }
  remember();
  return true;
}
