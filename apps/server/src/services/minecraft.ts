import { connect } from "node:net";

/** The Minecraft server list ping: how many people are playing, without any plugin or password. */

export function varint(n: number): Buffer {
  const out: number[] = [];
  let v = n >>> 0;
  do {
    const b = v & 0x7f;
    v >>>= 7;
    out.push(v ? b | 0x80 : b);
  } while (v);
  return Buffer.from(out);
}
export function readVarint(b: Buffer, at = 0): { value: number; next: number } | null {
  let v = 0;
  for (let i = 0; i < 5; i++) {
    const x = b[at + i];
    if (x === undefined) return null;
    v |= (x & 0x7f) << (7 * i);
    if (!(x & 0x80)) return { value: v >>> 0, next: at + i + 1 };
  }
  throw new Error("bad varint");
}
const packet = (...parts: Buffer[]) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([varint(body.length), body]);
};

export function pingMinecraft(host: string, port: number, timeout = 4000): Promise<{ online: number; max: number; names: string[] }> {
  return new Promise((resolve, reject) => {
    const s = connect({ host, port });
    let buf = Buffer.alloc(0);
    const done = (e: Error | null, v?: { online: number; max: number; names: string[] }) => {
      clearTimeout(t);
      s.destroy();
      if (e) reject(e);
      else resolve(v!);
    };
    const t = setTimeout(() => done(new Error("timeout")), timeout);
    s.on("error", (e) => done(e));
    s.on("close", () => done(new Error("closed")));
    s.on("connect", () => {
      const h = Buffer.from(host, "utf8");
      const p = Buffer.alloc(2);
      p.writeUInt16BE(port);
      s.write(Buffer.concat([packet(varint(0), varint(767), varint(h.length), h, p, varint(1)), packet(varint(0))]));
    });
    s.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      if (buf.length > 1_000_000) return done(new Error("too big"));
      try {
        const len = readVarint(buf);
        if (!len || buf.length < len.next + len.value) return;
        const id = readVarint(buf, len.next)!;
        const n = readVarint(buf, id.next)!;
        const j = JSON.parse(buf.subarray(n.next, n.next + n.value).toString("utf8")) as { players?: { online?: number; max?: number; sample?: { name: string }[] } };
        if (typeof j.players?.online !== "number") return done(new Error("no player count"));
        done(null, { online: j.players.online, max: j.players.max ?? 0, names: (j.players.sample ?? []).map((x) => x.name) });
      } catch (e) {
        done(e as Error);
      }
    });
  });
}
