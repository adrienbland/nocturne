import type { GameFile, GameKind, GameSetting } from "@nocturne/shared";

/** The settings files of the games Nocturne knows: read, and changed line by line so that everything else stays as it was. */

type Format = "properties" | "ini" | "palworld";
interface Known {
  path: string;
  format: Format;
  /** The game writes this file again when it stops. */
  stopFirst?: boolean;
}
export const FILES: Partial<Record<GameKind, Known[]>> = {
  minecraft: [{ path: "/server.properties", format: "properties" }],
  palworld: [{ path: "/Pal/Saved/Config/LinuxServer/PalWorldSettings.ini", format: "palworld" }],
  ark: [
    { path: "/ShooterGame/Saved/Config/LinuxServer/GameUserSettings.ini", format: "ini", stopFirst: true },
    { path: "/ShooterGame/Saved/Config/LinuxServer/Game.ini", format: "ini", stopFirst: true },
  ],
};
const SECRET = /pass(word|phrase)?$|token|secret|webhook/i;

interface Entry {
  section: string;
  key: string;
  value: string;
}
/** Palworld keeps everything in one line: OptionSettings=(A=1,B="x, y",C=(1,2)). */
function options(text: string): { start: number; end: number; items: { key: string; value: string; from: number; to: number }[] } | null {
  const m = /^\s*OptionSettings\s*=\s*\(/m.exec(text);
  if (!m) return null;
  const start = m.index + m[0].length;
  const items: { key: string; value: string; from: number; to: number }[] = [];
  let [depth, quoted, at, i] = [0, false, start, start];
  const push = (end: number) => {
    const piece = text.slice(at, end);
    const eq = piece.indexOf("=");
    if (eq > 0) items.push({ key: piece.slice(0, eq).trim(), value: piece.slice(eq + 1).trim(), from: at + eq + 1, to: end });
    at = end + 1;
  };
  for (; i < text.length; i++) {
    const c = text[i];
    if (c === '"') quoted = !quoted;
    else if (quoted) continue;
    else if (c === "(") depth++;
    else if (c === ")" && depth-- === 0) break;
    else if (c === "," && depth === 0) push(i);
  }
  push(i);
  return { start, end: i, items };
}
/** Minecraft writes é as \\u00e9: shown as the letter, written back its way. */
const letters = (v: string) => v.replace(/\\u([0-9a-f]{4})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
const codes = (v: string) => v.replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
const unquote = (v: string) => (/^".*"$/s.test(v) ? v.slice(1, -1) : v);

export function readSettings(format: Format, text: string): Entry[] {
  if (format === "palworld") return (options(text)?.items ?? []).map((o) => ({ section: "", key: o.key, value: unquote(o.value) }));
  const out: Entry[] = [];
  let section = "";
  for (const line of text.split(/\r?\n/)) {
    const head = format === "ini" && /^\s*\[(.+)\]\s*$/.exec(line);
    if (head) section = head[1]!;
    const m = /^\s*([^#;=\s[][^=]*?)\s*=(.*)$/.exec(line);
    if (m && !head) out.push({ section, key: m[1]!, value: format === "properties" ? letters(m[2]!.trim()) : m[2]!.trim() });
  }
  return out;
}

/** The same text with these values; a setting that is not there yet is added to its section. */
export function writeSettings(format: Format, text: string, changes: Entry[]): string {
  if (format === "palworld") {
    let out = text;
    for (const c of changes) {
      const o = options(out);
      if (!o) throw new Error("Ce fichier n'a pas encore la ligne OptionSettings : lance le serveur une fois.");
      const was = o.items.find((x) => x.key === c.key);
      const quoted = was ? was.value.startsWith('"') : !/^(-?[\d.]+|True|False)$/.test(c.value);
      const v = quoted ? `"${c.value.replaceAll('"', "")}"` : c.value;
      if (!quoted && !/^[\w.()=,-]*$/.test(v)) throw new Error(`Valeur refusée pour ${c.key}.`);
      out = was ? out.slice(0, was.from) + v + out.slice(was.to) : `${out.slice(0, o.end)}${o.items.length ? "," : ""}${c.key}=${v}${out.slice(o.end)}`;
    }
    return out;
  }
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  for (const asked of changes) {
    const c = format === "properties" ? { ...asked, value: codes(asked.value) } : asked;
    let section = "";
    let last = -1;
    let done = false;
    for (let i = 0; i < lines.length && !done; i++) {
      const head = format === "ini" && /^\s*\[(.+)\]\s*$/.exec(lines[i]!);
      if (head) section = head[1]!;
      if (section !== c.section) continue;
      if (lines[i]!.trim()) last = i;
      const m = /^(\s*)([^#;=\s[][^=]*?)(\s*=)/.exec(lines[i]!);
      if (m && !head && m[2] === c.key) {
        lines[i] = m[1]! + m[2]! + m[3]! + c.value;
        done = true;
      }
    }
    if (done) continue;
    if (last < 0 && c.section) lines.push(`[${c.section}]`, `${c.key}=${c.value}`);
    else lines.splice(last + 1, 0, `${c.key}=${c.value}`);
  }
  return lines.join(eol);
}

export const isSecret = (key: string) => SECRET.test(key);
/** For the page: a password is never sent, only whether there is one. */
export const forPage = (k: Known, text: string): GameFile => ({
  path: k.path,
  stopFirst: !!k.stopFirst,
  settings: readSettings(k.format, text).map((e): GameSetting => ({ section: e.section, key: e.key, value: isSecret(e.key) ? null : e.value, filled: !!e.value })),
});
