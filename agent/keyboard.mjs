// The laptop's own keyboard lights (N-KEY devices, USB vendor 0b05), one colour per key or per zone.
// Packet layouts as documented by the asusctl and OpenRGB projects. Needs write access to one
// hidraw node (scripts/host-setup.sh adds the udev rule); without it the area says so.
import { execFile } from "node:child_process";
import { accessSync, closeSync, constants, mkdirSync, openSync, readdirSync, readFileSync, writeFileSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const HID = "/sys/class/hidraw";
const REPORT = 0x5d;
let ctx;
let CONF;
let fd = null;
let lit = null; // what is on the keyboard now, as a string: identical pictures are not sent twice
let backlight = null; // the brightness found before the first picture
let idle = null;

export function init(c) {
  ctx = c;
  CONF = ctx.env.AGENT_KEYBOARD_CONF ?? join(homedir(), ".config", "nocturne", "keyboard.json");
}

/** KeyboardEvent.code → [row, column] in the per-key packets. A wide key has several lights. */
const LEDS = {
  Escape: [[1, 24]], F1: [[1, 30]], F2: [[1, 33]], F3: [[1, 36]], F4: [[1, 39]], F5: [[1, 45]], F6: [[1, 48]], F7: [[1, 51]], F8: [[1, 54]],
  F9: [[2, 12]], F10: [[2, 15]], F11: [[2, 18]], F12: [[2, 21]], Delete: [[2, 24]],
  Backquote: [[2, 39]], Digit1: [[2, 42]], Digit2: [[2, 45]], Digit3: [[2, 48]], Digit4: [[2, 51]], Digit5: [[2, 54]],
  Digit6: [[3, 9]], Digit7: [[3, 12]], Digit8: [[3, 15]], Digit9: [[3, 18]], Digit0: [[3, 21]], Minus: [[3, 24]], Equal: [[3, 27]],
  Backspace: [[3, 30], [3, 33], [3, 36]], Tab: [[3, 54]],
  KeyQ: [[4, 9]], KeyW: [[4, 12]], KeyE: [[4, 15]], KeyR: [[4, 18]], KeyT: [[4, 21]], KeyY: [[4, 24]], KeyU: [[4, 27]], KeyI: [[4, 30]],
  KeyO: [[4, 33]], KeyP: [[4, 36]], BracketLeft: [[4, 39]], BracketRight: [[4, 42]],
  CapsLock: [[5, 21]], KeyA: [[5, 24]], KeyS: [[5, 27]], KeyD: [[5, 30]], KeyF: [[5, 33]], KeyG: [[5, 36]], KeyH: [[5, 39]], KeyJ: [[5, 42]],
  KeyK: [[5, 45]], KeyL: [[5, 48]], Semicolon: [[5, 51]], Quote: [[5, 54]],
  Backslash: [[4, 45], [6, 9]], Enter: [[6, 12], [6, 15], [6, 18]],
  ShiftLeft: [[6, 36]], IntlBackslash: [[6, 39]], KeyZ: [[6, 42]], KeyX: [[6, 45]], KeyC: [[6, 48]], KeyV: [[6, 51]], KeyB: [[6, 54]],
  KeyN: [[7, 9]], KeyM: [[7, 12]], Comma: [[7, 15]], Period: [[7, 18]], Slash: [[7, 21]], ShiftRight: [[7, 24], [7, 27], [7, 30], [7, 33]],
  ControlLeft: [[7, 51]], MetaLeft: [[8, 9]], AltLeft: [[8, 12]], Space: [[8, 15], [8, 18], [8, 21], [8, 24], [8, 27]], AltRight: [[8, 30]],
  ControlRight: [[8, 36]], ArrowUp: [[8, 42]], ArrowLeft: [[9, 54]], ArrowDown: [[10, 9]], ArrowRight: [[10, 12]],
};
/** Four bands, left to right, for the keyboards lit by zones. */
const ZONES = [
  ["Escape", "Backquote", "Digit1", "Digit2", "Digit3", "Tab", "KeyQ", "KeyW", "KeyE", "CapsLock", "KeyA", "KeyS", "ShiftLeft", "IntlBackslash", "KeyZ", "ControlLeft"],
  ["Digit4", "Digit5", "Digit6", "Digit7", "KeyR", "KeyT", "KeyY", "KeyD", "KeyF", "KeyG", "KeyX", "KeyC", "KeyV", "KeyB"],
  ["Digit8", "Digit9", "Digit0", "Minus", "KeyU", "KeyI", "KeyO", "KeyP", "KeyH", "KeyJ", "KeyK", "KeyL", "KeyN", "KeyM", "Comma", "Period"],
  ["Equal", "Backspace", "BracketLeft", "BracketRight", "Enter", "Semicolon", "Quote", "Backslash", "Slash", "ShiftRight", "ControlRight", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"],
];
export const KINDS = ["keys", "zones", "zones-basic"];

const conf = () => {
  try {
    return JSON.parse(readFileSync(CONF, "utf8"));
  } catch {
    return {};
  }
};

/** The hidraw node whose descriptor holds the lighting reports (usage page FF31, usage 79). */
function device() {
  try {
    for (const n of readdirSync(HID)) {
      if (!/:00000B05:/i.test(readFileSync(join(HID, n, "device", "uevent"), "utf8"))) continue;
      if (readFileSync(join(HID, n, "device", "report_descriptor")).includes(Buffer.from([0x06, 0x31, 0xff, 0x09, 0x79]))) return `/dev/${n}`;
    }
  } catch {}
  return null;
}

/** What this model is known to have (asusctl's list): the G512L is lit by four zones, not by keys. */
function usual() {
  try {
    return /G512L|G712L|G532L/.test(readFileSync("/sys/class/dmi/id/board_name", "utf8")) ? "zones-basic" : "keys";
  } catch {
    return "keys";
  }
}

export function status() {
  const path = device();
  if (!path) return { available: false, perKey: false, zones: 0, kind: null, chosen: false, reason: "no-device" };
  const c = conf();
  const kind = KINDS.includes(c.kind) ? c.kind : usual();
  let ok = true;
  try {
    accessSync(path, constants.W_OK);
  } catch {
    ok = false;
  }
  return { available: ok, perKey: kind === "keys", zones: kind === "keys" ? 0 : 4, kind, chosen: !!c.kind, ...(ok ? {} : { reason: "no-access" }) };
}

const packet = (...bytes) => {
  const b = Buffer.alloc(64);
  Buffer.from([REPORT, ...bytes]).copy(b);
  return b;
};
const send = (b) => {
  if (fd === null) {
    const path = device();
    if (!path) throw new ctx.Bad("no keyboard with lights here", 404);
    try {
      fd = openSync(path, "r+");
    } catch {
      throw new ctx.Bad("the keyboard lights are not writable: run scripts/host-setup.sh", 403);
    }
  }
  try {
    writeSync(fd, b);
  } catch (e) {
    try {
      closeSync(fd);
    } catch {}
    fd = null;
    throw new ctx.Bad(`keyboard: ${e.message}`, 502);
  }
};
/**
 * The brightness belongs to the kernel (report 5a, root only): UPower sets it for us. Without this the
 * colours arrive on a keyboard that is off, and nothing is seen. The packet stays for hosts without UPower.
 */
const brightness = (n) =>
  new Promise((done) => {
    const kbd = "org.freedesktop.UPower.KbdBacklight";
    execFile("busctl", ["--system", "call", "org.freedesktop.UPower", "/org/freedesktop/UPower/KbdBacklight", kbd, "SetBrightness", "i", String(n)], { timeout: 3000 }, (e) => {
      if (e) {
        try {
          send(packet(0xba, 0xc5, 0xc4, n));
        } catch {}
      }
      done();
    });
  });
const readBacklight = () => {
  const dir = "/sys/class/leds";
  try {
    const n = readdirSync(dir).find((x) => x.endsWith("::kbd_backlight"));
    return n ? Number(readFileSync(join(dir, n, "brightness"), "utf8")) : null;
  } catch {
    return null;
  }
};

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** The packets of one picture. Pure: tested without a keyboard. */
export function picture(kind, keys, base) {
  const of = (code) => rgb(keys[code] ?? base);
  if (kind === "keys") {
    const rows = Array.from({ length: 11 }, (_, i) => {
      const b = packet(0xbc, 0, 1, 1, 1, i << 4, i === 10 ? 8 : 16, 0);
      for (let c = 9; c < 9 + 3 * b[7]; c += 3) b.set(rgb(base), c);
      return b;
    });
    for (const [code, leds] of Object.entries(LEDS)) for (const [r, c] of leds) rows[r].set(of(code), c);
    return rows;
  }
  const bands = ZONES.map((codes) => {
    // The mean of what is asked for in the band; the keys left at the base only count when all are.
    const set = codes.filter((c) => keys[c]);
    const list = (set.length ? set : codes).map(of);
    return [0, 1, 2].map((i) => Math.round(list.reduce((a, c) => a + c[i], 0) / list.length));
  });
  if (kind === "zones") {
    const b = packet(0xbc, 1, 1, 4);
    bands.forEach((c, i) => b.set(c, 9 + 3 * i));
    return [b];
  }
  return [...bands.map((c, i) => packet(0xb3, i + 1, 0, ...c, 0xe1)), packet(0xb5), packet(0xb4)];
}

function show(kind, keys, base) {
  const sig = JSON.stringify([kind, base, Object.entries(keys).sort()]);
  clearTimeout(idle);
  // Nobody asked for 5 minutes (page closed without saying so): back to the usual lights.
  idle = setTimeout(() => {
    try {
      restore();
    } catch {}
  }, 300_000);
  idle.unref();
  if (sig === lit) return;
  if (lit === null) {
    backlight ??= readBacklight(); // not the brightness we set ourselves a moment ago
    void brightness(3);
    if (kind !== "zones-basic") send(packet(0xbc));
  }
  for (const p of picture(kind, keys, base)) send(p);
  lit = sig;
}

function restore() {
  clearTimeout(idle);
  if (lit === null) return;
  lit = null;
  const r = conf().rest;
  if (r) send(packet(0xb3, 0, r.mode ?? 0, ...rgb(r.color ?? "#d7263d"), 0xe1));
  send(packet(0xb5));
  send(packet(0xb4));
  if (backlight !== null) void brightness(backlight);
  backlight = null;
}

const HEX = /^#[0-9a-f]{6}$/i;
/* Every finger its own band of colour, to see at a glance which kind of keyboard this is. */
const TEST = { KeyA: "#ff0000", KeyS: "#00ff00", KeyD: "#0000ff", KeyF: "#ffff00", KeyJ: "#ff00ff", KeyK: "#00ffff", KeyL: "#ff6600", Semicolon: "#ffffff" };

export async function handle(method, path, query, readBody) {
  if (path === "/keyboard" && method === "GET") return status();
  if (!path.startsWith("/keyboard/") || method !== "POST") return undefined;
  const b = await readBody();
  if (path === "/keyboard/lights") {
    const keys = Object.fromEntries(Object.entries(b.keys ?? {}).filter(([k, v]) => LEDS[k] && HEX.test(v)));
    show(status().kind, keys, HEX.test(b.base) ? b.base : "#000000");
    return { ok: true };
  }
  if (path === "/keyboard/restore") return (restore(), { ok: true });
  if (path === "/keyboard/test") {
    if (!KINDS.includes(b.kind)) throw new ctx.Bad("unknown kind");
    lit = null;
    show(b.kind, TEST, "#000000");
    return { ok: true };
  }
  if (path === "/keyboard/kind") {
    if (!KINDS.includes(b.kind)) throw new ctx.Bad("unknown kind");
    mkdirSync(dirname(CONF), { recursive: true });
    writeFileSync(CONF, JSON.stringify({ ...conf(), kind: b.kind }, null, 2));
    restore();
    return status();
  }
  return undefined;
}
