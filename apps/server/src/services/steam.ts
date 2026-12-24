import { createSocket } from "node:dgram";

/** The question Steam's server browser asks (A2S): how many people play, and who. ARK, Valheim, Rust answer it. */

const HEAD = Buffer.from([0xff, 0xff, 0xff, 0xff]);
const INFO = Buffer.concat([HEAD, Buffer.from("TSource Engine Query\0", "latin1")]);

function ask(host: string, port: number, first: Buffer, again: (challenge: Buffer) => Buffer, want: number, timeout: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const s = createSocket("udp4");
    let asked = 0;
    const done = (e: Error | null, b?: Buffer) => {
      clearTimeout(t);
      s.close();
      if (e) reject(e);
      else resolve(b!);
    };
    const t = setTimeout(() => done(new Error("timeout")), timeout);
    s.on("error", (e) => done(e));
    s.on("message", (m) => {
      if (m.length < 5 || !m.subarray(0, 4).equals(HEAD)) return;
      // 'A': the server gives a number to say back, so that nobody asks in someone else's name.
      if (m[4] === 0x41 && asked++ < 2) return void s.send(again(m.subarray(5, 9)), port, host);
      if (m[4] === want) done(null, m.subarray(5));
    });
    s.send(first, port, host, (e) => e && done(e));
  });
}
const text = (b: Buffer, at: number): [string, number] => {
  const end = b.indexOf(0, at);
  if (end < 0) throw new Error("bad answer");
  return [b.toString("utf8", at, end), end + 1];
};

export async function pingSteam(host: string, port: number, timeout = 1500): Promise<{ online: number; max: number; names: string[] }> {
  const b = await ask(host, port, INFO, (c) => Buffer.concat([INFO, c]), 0x49, timeout);
  let at = 1;
  for (let i = 0; i < 4; i++) at = text(b, at)[1];
  const [online, max] = [b.readUInt8(at + 2), b.readUInt8(at + 3)];
  if (!online) return { online, max, names: [] };
  const who = (c: Buffer) => Buffer.concat([HEAD, Buffer.from([0x55]), c]);
  const names: string[] = [];
  try {
    const p = await ask(host, port, who(HEAD), who, 0x44, timeout);
    let i = 1;
    for (let n = p.readUInt8(0); n > 0; n--) {
      const [name, next] = text(p, i + 1);
      if (name) names.push(name);
      i = next + 8;
    }
  } catch {
    /* the count alone is enough */
  }
  return { online, max, names };
}
