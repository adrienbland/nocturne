import { createPrivateKey, createPublicKey, generateKeyPair, randomBytes, sign, X509Certificate } from "node:crypto";
import { promisify } from "node:util";

/**
 * A key pair and its self-signed certificate, made here so the private half never has to travel. Node signs
 * but does not write certificates: the few DER structures one needs are laid out by hand (RFC 5280).
 */
const der = (tag: number, ...parts: Buffer[]): Buffer => {
  const body = Buffer.concat(parts);
  const n = body.length;
  const length = n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255];
  return Buffer.concat([Buffer.from([tag, ...length]), body]);
};
const seq = (...p: Buffer[]) => der(0x30, ...p);
const int = (b: Buffer) => der(0x02, b[0]! & 0x80 ? Buffer.concat([Buffer.from([0]), b]) : b);
const SHA256_RSA = seq(Buffer.from("06092a864886f70d01010b", "hex"), Buffer.from("0500", "hex"));
const COMMON_NAME = Buffer.from("0603550403", "hex");
/** UTCTime until 2049, GeneralizedTime after. */
const time = (d: Date) => {
  const s = `${d.toISOString().replace(/[-:T]|\.\d+/g, "")}`;
  return d.getUTCFullYear() < 2050 ? der(0x17, Buffer.from(s.slice(2))) : der(0x18, Buffer.from(s));
};
const pem = (b: Buffer, what: string) => `-----BEGIN ${what}-----\n${b.toString("base64").replace(/.{64}(?=.)/g, "$&\n")}\n-----END ${what}-----\n`;

export function selfSigned(privateKey: string, name: string, from: Date, years = 10): string {
  const spki = createPublicKey(createPrivateKey(privateKey)).export({ type: "spki", format: "der" });
  const who = seq(der(0x31, seq(COMMON_NAME, der(0x0c, Buffer.from(name)))));
  const until = new Date(from);
  until.setUTCFullYear(until.getUTCFullYear() + years);
  const serial = randomBytes(16);
  serial[0] = (serial[0]! & 0x7f) | 0x40;
  const tbs = seq(der(0xa0, int(Buffer.from([2]))), int(serial), SHA256_RSA, who, seq(time(from), time(until)), who, spki);
  const out = pem(seq(tbs, SHA256_RSA, der(0x03, Buffer.from([0]), sign("RSA-SHA256", tbs, privateKey))), "CERTIFICATE");
  if (!new X509Certificate(out).verify(createPublicKey(privateKey))) throw new Error("certificate: bad signature");
  return out;
}
/** `name` is public: nothing personal in it. */
export async function makeKey(name: string, now = new Date(), bits = 4096): Promise<{ key: string; certificate: string }> {
  const { privateKey } = await promisify(generateKeyPair)("rsa", { modulusLength: bits, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  // A day of margin: the clock of the other side may be late.
  return { key: privateKey, certificate: selfSigned(privateKey, name, new Date(now.getTime() - 86_400_000)) };
}
