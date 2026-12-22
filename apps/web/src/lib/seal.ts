/**
 * Sharing by secret link: AES-GCM in the browser. The key is only ever in the part of the link
 * after "#", which browsers never send: the server holds bytes it cannot read.
 */
const b64 = (b: Uint8Array) => btoa(Array.from(b, (c) => String.fromCharCode(c)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const un64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export interface Meta {
  name: string;
  type: string;
}
const box = async (key: CryptoKey, data: BufferSource) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const enc = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data));
  const out = new Uint8Array(12 + enc.length);
  out.set(iv);
  out.set(enc, 12);
  return out;
};
const unbox = (key: CryptoKey, b: Uint8Array) => crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, key, b.slice(12));

/** crypto.subtle only exists on https (and localhost). */
export const canSeal = () => typeof crypto !== "undefined" && !!crypto.subtle;

export async function seal(data: BufferSource, meta: Meta) {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
  return { key: b64(raw), meta: b64(await box(key, new TextEncoder().encode(JSON.stringify(meta)))), body: await box(key, data) };
}
export async function opener(k: string) {
  const key = await crypto.subtle.importKey("raw", un64(k), "AES-GCM", false, ["decrypt"]);
  return {
    meta: async (m: string) => JSON.parse(new TextDecoder().decode(await unbox(key, un64(m)))) as Meta,
    body: (b: ArrayBuffer) => unbox(key, new Uint8Array(b)),
  };
}
