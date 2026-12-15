import type Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, posix, resolve, sep } from "node:path";
import { logActivity } from "./activity.js";
import { safeFileName } from "./inbox.js";

/** A title as a file name: "PKI / VPN" stays whole ("PKI - VPN"). */
const nameSafe = (t: string) => safeFileName(t.replace(/\s*[\\/]\s*/g, " - "));
import { unitId, type LibraryIndex } from "./library.js";

/**
 * A block's "parcours" (a Scenari publication launched from Moodle): every page and tab of the
 * prosits, with the date each tab was unlocked, comes in one file (session.txt). Each prosit
 * becomes one readable HTML file in its folder, workshops and resource pages next to it, the
 * block pages in "<Bloc>/Parcours", images downloaded once; tab dates feed the unit dates.
 */

export interface ParcoursSource {
  /** The publication's folder, e.g. https://host/scenari/…/ */
  depot: string;
  get(url: string): Promise<Response>;
}

type Tab = { text?: string; date?: string; url?: string };
type Session = Record<string, Record<string, Tab | string>>;

const TAB_LABEL: Record<string, string> = {
  topic: "Sujet",
  intro: "Introduction",
  obj: "Objectifs",
  pre: "Prérequis",
  res: "Ressources",
  synth: "Synthèse",
  eval: "Évaluation",
};
const TAB_ORDER = ["intro", "pre", "topic", "res", "obj", "synth", "eval"];
const tabLabel = (k: string) => TAB_LABEL[k] ?? k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

const UNIT_PAGE = /^(\d{1,2})_-_(Prosit|Workshop|TP|Cours|Atelier)_?(.*)\.html$/i;
const MARK: Record<string, string> = { acute: "\u0301", grave: "\u0300", circ: "\u0302", uml: "\u0308", cedil: "\u0327", tilde: "\u0303", ring: "\u030a" };
const NAMED: Record<string, string> = { oelig: "œ", aelig: "æ", rsquo: "’", lsquo: "‘", laquo: "«", raquo: "»", hellip: "…", ndash: "–", mdash: "—" };
const decode = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    // Named accents (&eacute; &Ccedil; …), as the publications write them.
    .replace(/&([a-zA-Z])(acute|grave|circ|uml|cedil|tilde|ring);/g, (_, l: string, k: string) => (l + MARK[k]).normalize("NFC"))
    .replace(/&(oelig|aelig|rsquo|lsquo|laquo|raquo|hellip|ndash|mdash);/g, (_, n: string) => NAMED[n]!)
    .replace(/&amp;/g, "&")
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
export function pageTitle(file: string): string {
  return decode(
    file
      .replace(/\.html$/i, "")
      .replace(/^\d{1,2}_-_/, "")
      .replace(/_+/g, " ")
      .replace(/\s+\d{2}-\d{2}\s*$/, "")
      .trim(),
  );
}

/** "V1", "v1", "_2025", "24-26" are publication versions, not part of the name. */
const cleanTitle = (t: string) =>
  t
    .replace(/\s+v\d+(\s+\d+)?$/i, "")
    .replace(/\s+(20\d\d|\d\d-\d\d)$/, "")
    .replace(/\s+v\d+$/i, "")
    .trim();
/** A prosit's name from its page: "Mini_prosit_Theorie_des_jeux_V1.html" → "Theorie des jeux". */
export const unitName = (file: string) => cleanTitle(pageTitle(file).replace(/^(mini\s+)?prosit\s*/i, ""));

const plain = (w: string) =>
  w
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/**
 * "Theorie des graphes" → "Théorie des graphes", "Problemes d optimisation" → "Problèmes
 * d'optimisation": each word takes the spelling the text uses most ("la" stays "la").
 */
export function accentFixer(text: string): (name: string) => string {
  const counts = new Map<string, Map<string, number>>();
  const words = decode(text.replace(/<[^>]+>/g, " ")).match(/[\p{L}]+/gu) ?? [];
  for (const w of words) {
    const low = w.toLowerCase();
    const m = counts.get(plain(low)) ?? new Map<string, number>();
    m.set(low, (m.get(low) ?? 0) + 1);
    counts.set(plain(low), m);
  }
  return (name) =>
    name.replace(/\b([dlDL]) (?=[aeiouyhéèêAEIOUYHÉ])/g, "$1'").replace(/\p{L}+/gu, (w) => {
      const m = counts.get(plain(w));
      if (!m || w !== plain(w).replace(/^./, (c) => (w[0] === w[0]!.toUpperCase() ? c.toUpperCase() : c))) return w;
      const best = [...m].sort((a, b) => b[1] - a[1])[0]![0];
      return w[0] === w[0]!.toUpperCase() ? best[0]!.toUpperCase() + best.slice(1) : best;
    });
}

export interface ParcoursResult {
  prosits: number;
  pages: number;
  images: number;
}

export async function importParcours(
  db: Database.Database,
  o: { coursesDir: string; index: LibraryIndex; group: number; groupFolder: string; courseId: number },
  src: ParcoursSource,
): Promise<ParcoursResult> {
  const root = resolve(o.coursesDir);
  const inside = (rel: string) => {
    const abs = resolve(root, rel);
    if (!abs.startsWith(root + sep)) throw new Error(`refused path ${rel}`);
    return abs;
  };
  const r = await src.get(new URL("session.txt", src.depot).href);
  if (!r.ok) throw new Error(`parcours: HTTP ${r.status}`);
  const session = (await r.json()) as Session;
  const pages = Object.keys(session);
  const res: ParcoursResult = { prosits: 0, pages: 0, images: 0 };

  // Which prosit each page goes with. Two publication styles:
  // - numbered pages ("3_-_Prosit_Sauvegarde.html"): the number is the prosit's;
  // - unnumbered ("Assemblage_Burnout_V1.html" → phase_1 Prosit_Burnout_V1, phase_2 its workshop…):
  //   prosits are numbered in the order of their "Assemblage" pages.
  const phases = (p: string) =>
    Object.entries(session[p] ?? {})
      .filter(([k, t]) => /^phase_/.test(k) && typeof t === "object" && t.url)
      .map(([, t]) => (t as Tab).url!);
  const isAssembly = (p: string) => /^Assemblages?_/i.test(p) && phases(p).length > 0;
  const owner = new Map<string, number>();
  const mainOf = new Map<number, string>();
  const numbered = pages.some((p) => /prosit/i.test(UNIT_PAGE.exec(p)?.[2] ?? ""));
  if (numbered) {
    for (const p of pages) {
      const m = UNIT_PAGE.exec(p);
      if (!m) continue;
      owner.set(p, Number(m[1]));
      if (/prosit/i.test(m[2]!) && !mainOf.has(Number(m[1]))) mainOf.set(Number(m[1]), p);
    }
    for (const p of pages.filter(isAssembly)) {
      const urls = phases(p);
      const n = urls.map((u) => UNIT_PAGE.exec(u)).find((m) => m && /prosit/i.test(m[2]!))?.[1];
      if (n) for (const u of urls) if (!owner.has(u)) owner.set(u, Number(n));
    }
    let last: number | null = null;
    for (const p of pages) {
      const m = UNIT_PAGE.exec(p);
      if (m && /prosit/i.test(m[2]!)) last = Number(m[1]);
      else if (!owner.has(p) && /^Corbeille/i.test(p) && last !== null) owner.set(p, last);
    }
  } else {
    let n = 0;
    for (const p of pages.filter(isAssembly)) {
      const [main, ...rest] = phases(p);
      if (!main || owner.has(main)) continue;
      n++;
      owner.set(main, n);
      mainOf.set(n, main);
      for (const u of rest) if (!owner.has(u)) owner.set(u, n);
    }
  }
  // Other pages that gather pages (preparation, project versions) keep them in one block file.
  const bundled = new Map<string, string[]>();
  for (const p of pages) {
    if (isAssembly(p) || owner.has(p)) continue;
    const kids = phases(p).filter((u) => !owner.has(u) && u in session);
    if (kids.length) bundled.set(p, kids);
  }
  const inBundle = new Set([...bundled.values()].flat());

  // Images: downloaded once into "<Bloc>/Parcours/res".
  const resDir = `${o.groupFolder}/Parcours/res`;
  const fetched = new Set<string>();
  const image = async (rel: string) => {
    const name = safeFileName(decodeURIComponent(rel.replace(/^res\//, "")));
    const out = `${resDir}/${name}`;
    if (fetched.has(out)) return out;
    fetched.add(out);
    const abs = inside(out);
    if (!existsSync(abs)) {
      try {
        const x = await src.get(new URL(rel, src.depot).href);
        if (x.ok) {
          mkdirSync(dirname(abs), { recursive: true });
          writeFileSync(abs, Buffer.from(await x.arrayBuffer()));
          res.images++;
        }
      } catch {
        /* an image less */
      }
    }
    return out;
  };

  const write = async (
    key: string,
    fileRel: string,
    title: string,
    parts: { page: string; tabs: [string, Tab][] }[],
    unit: string | null,
    isProsit: boolean,
  ) => {
    let body = "";
    const tabs: string[] = [];
    for (const part of parts) {
      if (parts.length > 1) body += `<h1 class="page">${decode(pageTitle(part.page))}</h1>`;
      for (const [k, t] of part.tabs) {
        if (!t.text) continue;
        tabs.push(`${part.page}#${k}`);
        body += `<section><h2>${tabLabel(k)}${t.date ? ` <small>à partir du ${t.date.split("-").reverse().join("/")}</small>` : ""}</h2>${t.text}</section>`;
      }
    }
    if (!tabs.length) return;
    const hash = createHash("sha1").update(body).digest().readUInt32BE(0);
    const prev = db.prepare("SELECT path, size, timemodified, ref_id FROM moodle_items WHERE key = ?").get(key) as
      { path: string | null; size: number | null; timemodified: number | null; ref_id: string | null } | undefined;
    if (prev && prev.timemodified === hash && prev.path && existsSync(inside(prev.path))) return;
    // Images, relative to the file; collapsed blocks opened, script handlers dropped.
    for (const m of [...body.matchAll(/(src|href)="(res\/[^"]+)"/g)]) {
      const local = await image(m[2]!);
      body = body.split(`${m[1]}="${m[2]}"`).join(`${m[1]}="${posix.relative(posix.dirname(fileRel), local)}"`);
    }
    body = body.replace(/\son(click|keydown|keyup)="[^"]*"/g, "").replace(/href="#"/g, "");
    const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><title>${title}</title><style>
body{font-family:system-ui,sans-serif;max-width:54rem;margin:2rem auto;padding:0 1rem;line-height:1.6;color:#1d1d1f}
h1{font-size:1.6rem}h1.page{font-size:1.25rem;margin-top:3rem;border-top:1px solid #ddd;padding-top:1.5rem}
h2{font-size:1.15rem;margin-top:2rem}h2 small{font-weight:400;color:#888;font-size:.8rem;margin-left:.5rem}
img{max-width:100%;height:auto}.collapsed_co{display:block!important}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:.3rem .5rem}
</style><body><h1>${title}</h1>${body}</body></html>`;
    // Rewrite in place only if untouched since Nocturne wrote it, else next to it.
    let rel = fileRel;
    if (prev?.path) {
      const abs = inside(prev.path);
      rel = existsSync(abs) && statSync(abs).size === prev.size ? prev.path : prev.path.replace(/(\.html)$/, " (Moodle)$1");
    }
    const abs = inside(rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, html);
    db.prepare("INSERT OR REPLACE INTO moodle_items (key, kind, unit_id, path, size, timemodified, ref_id) VALUES (?, 'parcours', ?, ?, ?, ?, ?)").run(
      key,
      unit,
      rel,
      statSync(abs).size,
      hash,
      JSON.stringify(tabs),
    );
    res.pages++;
    const before: string[] = prev?.ref_id ? JSON.parse(prev.ref_id) : [];
    const added = tabs.filter((t) => !before.includes(t)).map((t) => tabLabel(t.split("#")[1]!));
    const link = unit ? `/courses/${unit}` : "/courses";
    if (!prev) {
      if (isProsit) res.prosits++;
      logActivity(db, { kind: isProsit ? "prosit" : "file", title: `${title} disponible`, detail: added.join(", "), unitId: unit, link });
    } else if (added.length)
      logActivity(db, { kind: "prosit-tab", title: `${title} : ${added.join(", ")}`, detail: "Nouvel onglet débloqué", unitId: unit, link });
  };

  // File names lost their accents and apostrophes: put them back from the course's own words.
  const fix = accentFixer(
    Object.values(session)
      .flatMap((tabs) => Object.values(tabs))
      .map((t) => (typeof t === "object" && t.text ? t.text : ""))
      .join(" "),
  );

  // Reading order: introduction, prerequisites, subject, then objectives.
  const rank = (k: string) => {
    const i = TAB_ORDER.indexOf(k);
    return i < 0 ? TAB_ORDER.length : i;
  };
  const tabsOf = (p: string) =>
    (Object.entries(session[p] ?? {}).filter(([k, t]) => k && typeof t === "object" && (t as Tab).text) as [string, Tab][]).sort(
      (a, b) => rank(a[0]) - rank(b[0]),
    );

  // Prosits (with their workshops and resource pages).
  const numbers = [...new Set([...owner.values()])].sort((a, b) => a - b);
  // A publication that unlocks every prosit on the same day gives no dates.
  const topicDays = numbers.map((n) => {
    const m = mainOf.get(n);
    return m ? (Object.entries(session[m] ?? {}).find(([k]) => k === "topic")?.[1] as Tab | undefined)?.date : undefined;
  });
  const sameDay = topicDays.filter((d) => d && topicDays.filter((x) => x === d).length >= 3).length >= 3;
  for (const n of numbers) {
    const own = pages.filter((p) => owner.get(p) === n && !isAssembly(p));
    const main = mainOf.get(n) ?? own[0]!;
    if (!main) continue;
    const uid = unitId(o.group, n);
    const name = fix(unitName(main));
    const title = `Prosit ${n}${name ? ` - ${name}` : ""}`;
    const folder = o.index.units.get(uid)?.folder ?? `${o.groupFolder}/${nameSafe(title).slice(0, 90)}`;
    const ordered = [main, ...own.filter((p) => p !== main)];
    await write(
      `scenari:${o.courseId}:${n}`,
      `${folder}/Parcours - ${nameSafe(title).slice(0, 90)}.html`,
      title,
      ordered.map((p) => ({ page: p, tabs: tabsOf(p) })),
      uid,
      true,
    );

    // Dates: subject unlocked = start ("aller"), objectives unlocked = end ("retour"); never over the user's own.
    const topic = tabsOf(main).find(([k]) => k === "topic")?.[1].date ?? null;
    const obj = tabsOf(main).find(([k]) => k === "obj")?.[1].date ?? null;
    if ((topic || obj) && !sameDay) {
      const row = db.prepare("SELECT starts_on, ends_on FROM unit_dates WHERE unit_id = ?").get(uid) as
        { starts_on: string | null; ends_on: string | null } | undefined;
      if (!row) db.prepare("INSERT INTO unit_dates (unit_id, starts_on, ends_on) VALUES (?, ?, ?)").run(uid, topic, obj);
      else
        db.prepare("UPDATE unit_dates SET starts_on = COALESCE(starts_on, ?), ends_on = COALESCE(ends_on, ?) WHERE unit_id = ? AND origin = 'parcours'").run(
          topic,
          obj,
          uid,
        );
    }
  }
  // Block pages: introduction, preparation, project, anything not tied to a prosit.
  for (const p of pages) {
    if (owner.has(p) || isAssembly(p) || inBundle.has(p)) continue;
    const parts = [p, ...(bundled.get(p) ?? [])].map((x) => ({ page: x, tabs: tabsOf(x) })).filter((x) => x.tabs.length);
    if (!parts.length) continue;
    const title = p === "index.html" ? "Présentation du bloc" : fix(cleanTitle(pageTitle(p.replace(/^_?\d{1,2}_-_/, "").replace(/^Assemblages?_/i, ""))));
    await write(`scenari:${o.courseId}:${p}`, `${o.groupFolder}/Parcours/${nameSafe(title).slice(0, 90)}.html`, title, parts, unitId(o.group, null), false);
  }
  return res;
}
