import { createCipheriv, randomBytes } from "node:crypto";

/** The same envelope as the browser's (apps/web/src/lib/seal.ts): iv, then AES-256-GCM bytes, then the tag. */
export function seal(data: Buffer, meta: { name: string; type: string }) {
  const key = randomBytes(32);
  const box = (b: Buffer) => {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", key, iv);
    return Buffer.concat([iv, c.update(b), c.final(), c.getAuthTag()]);
  };
  return { key: key.toString("base64url"), meta: box(Buffer.from(JSON.stringify(meta))).toString("base64url"), body: box(data) };
}
