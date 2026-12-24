import type { LabJobId, LabJobInput, LabSourceId, LabSourcePair, LabSourcePreview } from "@nocturne/shared";
import type Database from "better-sqlite3";
import type { Agent } from "./agent.js";
import { LONG, promptKey } from "./lab-data.js";
import { commands, english, receipts, rules } from "./lab-made.js";
import { features } from "./lab-math.js";
import { DIALOGUES } from "./lang-dialogues.js";
import { EN_TEXTS } from "./lang-texts-en.js";
import { EN_DECK } from "./learn-deck-en.js";

/**
 * Examples made from what the hub already holds. Everything is only read, here and on this machine.
 * A job is asked its question with the very words its examples were written with: both use `ask`.
 */

export const SYSTEM: Record<LabJobId, string> = {
  category: "Tu ranges des dépenses. Réponds seulement par le nom de la catégorie.",
  commit: "Tu écris des messages de commit. À partir du résumé des changements, écris le message, et rien d'autre.",
  capture: "Tu ranges des notes. Réponds en trois lignes : Titre, Dossier, Tags.",
  alert: "Tu tries les messages d'un serveur. Réponds par « important » ou « normal ».",
  ask: "",
  command: "Tu traduis une demande en une seule commande Linux, qui lit ou relance, sans rien expliquer.",
  rule: "Tu transformes une phrase en automatisation. Réponds ligne par ligne : Quand, Contient, Heure, Jours, Action, Avec. N'écris que les lignes utiles.",
  receipt: "Tu lis un ticket de caisse. Réponds en trois lignes : Magasin, Date, Montant.",
  english: "You correct the English of a French speaker. Write only the corrected sentence, and leave a correct sentence as it is.",
  sheet: "Tu fais des fiches de révision. À partir du passage, écris une à trois fiches : une ligne « Q : », une ligne « R : ».",
  quiz: "Tu écris une question de quiz sur le passage : la question, puis « Bonne réponse : », puis « Pourquoi : ».",
  name: "Tu donnes un nom court et clair à un document. Réponds seulement par ce nom.",
  review: "Tu relis du code C++ ou C#. En une phrase, dis ce que cette correction répare.",
  reply: "Tu écris un brouillon de réponse, à ma façon.",
  mail: "Tu tries des messages. Réponds par « important », « à faire », « à lire » ou « pour information ».",
  file: "Tu ranges un document. Réponds seulement par le nom du dossier.",
};
export const SOURCES: Record<LabSourceId, LabJobId> = { budget: "category", cards: "ask", commits: "commit", notes: "capture", events: "alert", files: "file", folders: "file", names: "name", mails: "mail", sheets: "sheet", quiz: "quiz", fixes: "review", commands: "command", rules: "rule", receipts: "receipt", english: "english", replies: "reply", tasks: "ask" };
/** Written by a program: said wherever they are shown. */
export const MADE: readonly LabSourceId[] = ["commands", "rules", "receipts", "english"];
/** As closed as the files they come from. */
export const CLOSED: readonly LabSourceId[] = ["commits", "notes", "folders", "names", "fixes"];
const OWN: Partial<Record<LabSourceId, string>> = { cards: "Tu réponds aux questions de cours, en quelques mots.", tasks: "Tu dis combien de minutes prendra une tâche. Réponds par un nombre." };
export const systemOf = (s: LabSourceId) => OWN[s] ?? SYSTEM[SOURCES[s]];
/** Below this, a set teaches little: said before the training, never hidden. */
export const ENOUGH: Record<LabSourceId, number> = { budget: 60, cards: 40, commits: 60, notes: 60, events: 60, files: 40, folders: 60, names: 60, mails: 60, sheets: 40, quiz: 40, fixes: 40, commands: 150, rules: 150, receipts: 100, english: 150, replies: 60, tasks: 30 };
const MOST = 5000;

const one = (s: string) => s.replace(/\s+/g, " ").trim();
const euros = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;

export const ask: { [J in LabJobId]: (i: LabJobInput[J]) => string } = {
  category: (i) => `${one(i.label).slice(0, 200)} | ${euros(i.cents)}`,
  commit: (i) => diffSummary(i.diff),
  capture: (i) => noteText(i.text),
  alert: (i) => `${i.type} | ${one(i.title).slice(0, 300)}`,
  ask: (i) => i.prompt.trim(),
  command: (i) => one(i.text).slice(0, 300),
  rule: (i) => one(i.text).slice(0, 400),
  receipt: (i) => i.text.trim().slice(0, 1200),
  english: (i) => one(i.text).slice(0, 500),
  sheet: (i) => i.text.trim().slice(0, 1000),
  quiz: (i) => i.text.trim().slice(0, 1000),
  name: (i) => noteText(i.text).slice(0, 700),
  review: (i) => diffSummary(i.diff),
  reply: (i) => i.text.trim().slice(0, 1200),
  mail: (i) => one(i.text).slice(0, 300),
  file: (i) => i.text.trim().slice(0, 700),
};
const words = (t: string) => new Set(features(t).filter((w) => !w.includes(" ") && w !== "#"));
/** A course cut in passages of a readable length, titles kept with what follows them. */
export function passages(text: string, size = 800): string[] {
  const out: string[] = [];
  let now = "";
  for (const part of text.split(/\n(?=#|\n|[-*] |\d+\. )/)) {
    if (now && now.length + part.length > size) (out.push(now.trim()), (now = ""));
    now += `${now ? "\n" : ""}${part.trim()}`.slice(0, size);
  }
  if (now.trim()) out.push(now.trim());
  return out.filter((p) => p.length > 60);
}
/** The passage that speaks of the same thing, when one clearly does. */
function about(list: { bag: Set<string> }[], text: string): number {
  const q = words(text);
  let [best, top] = [-1, 0];
  list.forEach((p, i) => {
    let n = 0;
    for (const w of q) if (p.bag.has(w)) n++;
    if (n > top) ((top = n), (best = i));
  });
  return top >= Math.min(3, Math.max(2, q.size * 0.35)) ? best : -1;
}
const tidyPath = (s: string) => s.replace(/\.\w{2,5}$/, "").replace(/[_-]+/g, " ").trim();

/** What a commit changed, in a few lines: files, sizes, and the first words of each change. */
export function diffSummary(patch: string, room = 1100): string {
  const files: { path: string; add: number; del: number; lines: string[]; kind: string }[] = [];
  let f: (typeof files)[number] | null = null;
  let inHunk = false;
  for (const l of patch.split("\n")) {
    const head = /^diff --git a\/(.+?) b\/(.+)$/.exec(l);
    if (head) {
      files.push((f = { path: head[2]!, add: 0, del: 0, lines: [], kind: "" }));
      inHunk = false;
    } else if (!f) continue;
    else if (l.startsWith("@@")) inHunk = true;
    else if (!inHunk) {
      if (l.startsWith("new file")) f.kind = " (nouveau)";
      else if (l.startsWith("deleted file")) f.kind = " (supprimé)";
      else if (l.startsWith("rename from")) f.kind = " (renommé)";
    } else if (l[0] === "+" || l[0] === "-") {
      if (l[0] === "+") f.add++;
      else f.del++;
      const text = one(l.slice(1));
      if (f.lines.length < 6 && text.length > 3 && /\p{L}{2}/u.test(text)) f.lines.push(`${l[0]} ${text.slice(0, 90)}`);
    }
  }
  if (!files.length) return one(patch).slice(0, room);
  // Generated files say little: they come last.
  const dull = (p: string) => /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|uv\.lock|.*\.min\.\w+|.*\.svg|.*\.map)$/.test(p);
  files.sort((a, b) => Number(dull(a.path)) - Number(dull(b.path)) || b.add + b.del - a.add - a.del);
  const out: string[] = [];
  let left = room;
  const put = (s: string) => left > s.length + 1 && (out.push(s), (left -= s.length + 1), true);
  for (const x of files.slice(0, 12)) if (!put(`${x.path}${x.kind} +${x.add} -${x.del}`)) break;
  if (files.length > 12) put(`et ${files.length - 12} autres fichiers`);
  for (const x of files.filter((x) => !dull(x.path)).slice(0, 5)) for (const l of x.lines) if (!put(l)) return out.join("\n");
  return out.join("\n");
}

/** A note without what the hub itself writes around it. */
export function noteText(body: string, title = ""): string {
  return body
    .split("\n")
    .filter((l) => !/^Liens\s*:/.test(l) && !(title && /^#\s/.test(l) && one(l.replace(/^#+/, "")) === one(title)))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 900);
}
export const noteAnswer = (n: { title: string; folder: string; tags: string[] }) => `Titre : ${n.title}\nDossier : ${n.folder || "/"}\nTags : ${n.tags.join(", ") || "aucun"}`;
/** Reads the three lines back; null when the model did not follow the form. */
export function readNoteAnswer(text: string): { title: string; folder: string; tags: string[] } | null {
  const get = (k: string) => new RegExp(`^${k}\\s*:\\s*(.+)$`, "im").exec(text)?.[1]?.trim();
  const title = get("Titre");
  if (!title) return null;
  const folder = get("Dossier") ?? "";
  const tags = get("Tags") ?? "";
  return { title, folder: folder === "/" ? "" : folder.replace(/^\/+|\/+$/g, ""), tags: tags === "aucun" ? [] : tags.split(",").map((s) => s.trim().replace(/^#/, "")).filter(Boolean) };
}
/** The tags of a note's header: `tags: [a, b]`, `tags: a, b` or a list. */
export function headTags(head: string): string[] {
  const m = /^tags[ \t]*:[ \t]*(.*)((?:\n\s*-\s.*)*)/m.exec(head);
  if (!m) return [];
  const inline = m[1]!.trim().replace(/^\[|\]$/g, "");
  const list = inline ? inline.split(",") : m[2]!.split("\n").map((l) => l.replace(/^\s*-\s*/, ""));
  return list.map((t) => t.trim().replace(/^["'#]+|["']+$/g, "")).filter(Boolean).slice(0, 6);
}

/** Names of the categories; two with the same name are told apart by their group. */
export function categoryNames(db: Database.Database): Map<string, string> {
  const rows = db.prepare("SELECT id, grp, name FROM budget_categories").all() as { id: string; grp: string; name: string }[];
  const n = new Map<string, number>();
  for (const r of rows) n.set(r.name, (n.get(r.name) ?? 0) + 1);
  return new Map(rows.map((r) => [r.id, n.get(r.name)! > 1 ? `${r.name} (${r.grp})` : r.name]));
}
/** The category a model named, or null when there is none like it. */
export function categoryId(db: Database.Database, text: string): string | null {
  const flat = (s: string) => one(s).toLowerCase().replace(/[.»«"]/g, "").trim();
  for (const [id, name] of categoryNames(db)) if (flat(name) === flat(text)) return id;
  return null;
}

interface Found {
  pairs: LabSourcePair[];
  assistant: number;
  short: number;
  repos?: string[];
}
export interface Ctx {
  db: Database.Database;
  agent: Agent | null;
  /** Where the notes are: a folder the agent may read. */
  notes: { root: string; folder: string };
}

const ASSISTED = /^co-authored-by:.*(claude|copilot|gpt|gemini|codex|cursor|\bbot\b)/im;
export interface Note {
  folder: string;
  title: string;
  head: string;
  body: string;
}
export const readNotes = async ({ agent, notes }: Pick<Ctx, "agent" | "notes">, chars = 1600) => (await agent!.get<{ notes: Note[] }>("/lab/notes", { ...notes, chars: String(chars) })).notes;

const read: Record<LabSourceId, (c: Ctx, o: { units?: string[]; repo?: string; assistant?: boolean }) => Promise<Found> | Found> = {
  budget({ db }) {
    const names = categoryNames(db);
    // What the person chose, by hand or by a rule; never what the hub guessed.
    const rows = db
      .prepare(
        `SELECT id, label, raw_label, amount_cents, category_id FROM budget_ops
         WHERE category_id IS NOT NULL AND cat_source IN ('user', 'rule') AND deleted_at IS NULL AND kind = 'normal' AND is_split = 0 ORDER BY date DESC LIMIT ?`,
      )
      .all(MOST) as { id: string; label: string; raw_label: string; amount_cents: number; category_id: string }[];
    const pairs = rows.map((r) => ({ key: r.id, prompt: ask.category({ label: r.raw_label || r.label, cents: r.amount_cents }), answer: names.get(r.category_id) ?? "" }));
    return { pairs, assistant: 0, short: 0 };
  },
  cards({ db }, o) {
    const rows = db.prepare("SELECT id, source_note unit, front, back FROM flashcards LIMIT ?").all(MOST) as { id: string; unit: string | null; front: string; back: string }[];
    return { pairs: rows.filter((r) => !o.units?.length || o.units.includes(r.unit ?? "")).map((r) => ({ key: r.id, prompt: r.front.trim(), answer: r.back.trim() })), assistant: 0, short: 0 };
  },
  events({ db }) {
    const rows = db.prepare("SELECT id, type, title, level FROM hub_events ORDER BY id DESC LIMIT ?").all(MOST) as { id: number; type: string; title: string; level: string }[];
    // A first opinion, that the person corrects: what the hub called a warning or an error.
    return { pairs: rows.map((r) => ({ key: String(r.id), prompt: ask.alert(r), answer: r.level === "warn" || r.level === "error" ? "important" : "normal" })), assistant: 0, short: 0 };
  },
  async commits({ agent }, o) {
    const r = await agent!.get<{ repos: string[]; commits: { repo: string; hash: string; message: string; patch: string }[] }>("/lab/commits", { repo: o.repo });
    let assistant = 0;
    let short = 0;
    const pairs: LabSourcePair[] = [];
    for (const c of r.commits) {
      if (!o.assistant && ASSISTED.test(c.message)) {
        assistant++;
        continue;
      }
      const answer = one(c.message.split("\n")[0]!);
      const prompt = diffSummary(c.patch);
      if (answer.length < 6 || prompt.length < 10) {
        short++;
        continue;
      }
      pairs.push({ key: c.hash, prompt, answer: answer.slice(0, 200) });
    }
    return { pairs, assistant, short, repos: r.repos };
  },
  async notes({ agent, notes }) {
    const r = await agent!.get<{ notes: { folder: string; title: string; head: string; body: string }[] }>("/lab/notes", notes);
    let short = 0;
    const pairs: LabSourcePair[] = [];
    for (const n of r.notes) {
      const title = n.title.replace(/^\d{4}-\d\d-\d\d( \d\dh\d\d)?\s*/, "") || n.title;
      const prompt = noteText(n.body, title);
      if (prompt.length < 60) {
        short++;
        continue;
      }
      pairs.push({ key: `${n.folder}/${n.title}`, prompt, answer: noteAnswer({ title, folder: n.folder, tags: headTags(n.head) }) });
    }
    return { pairs, assistant: 0, short };
  },
  async folders(c) {
    const r = await readNotes(c);
    let short = 0;
    const n = new Map<string, number>();
    const top = (f: string) => f.split("/").slice(0, 2).join("/");
    for (const x of r) n.set(top(x.folder), (n.get(top(x.folder)) ?? 0) + 1);
    const pairs = r.flatMap((x) => {
      const prompt = `${x.title}\n${noteText(x.body, x.title)}`.slice(0, 700);
      // A folder with one or two notes cannot be learned: nothing to compare.
      if (!x.folder || n.get(top(x.folder))! < 3 || prompt.length < 30) return (short++, []);
      return [{ key: `${x.folder}/${x.title}`, prompt, answer: top(x.folder) }];
    });
    return { pairs, assistant: 0, short };
  },
  async names(c) {
    const r = await readNotes(c);
    const pairs = r.map((x) => ({ key: `${x.folder}/${x.title}`, prompt: noteText(x.body, x.title).slice(0, 700), answer: x.title.replace(/^\d{4}-\d\d-\d\d( \d\dh\d\d)?\s*/, "") || x.title }));
    const good = pairs.filter((p) => p.prompt.length >= 60);
    return { pairs: good, assistant: 0, short: pairs.length - good.length };
  },
  files({ db }) {
    const rows = db.prepare("SELECT key, path FROM moodle_items WHERE path IS NOT NULL AND kind IN ('file', 'parcours') LIMIT ?").all(MOST) as { key: string; path: string }[];
    const cut = rows.map((r) => ({ key: r.key, parts: r.path.split("/").filter((p) => p !== "index.html") })).filter((r) => r.parts.length > 1);
    const pairs = cut.map((r) => ({ key: r.key, prompt: tidyPath(r.parts.at(-1)!), answer: r.parts[0] === "Divers" && r.parts.length > 2 ? r.parts[1]! : r.parts[0]! }));
    return { pairs, assistant: 0, short: rows.length - cut.length };
  },
  mails({ db }) {
    const mails = db.prepare("SELECT id, subject, excerpt, status FROM mail_items ORDER BY received_at DESC LIMIT 1000").all() as { id: string; subject: string; excerpt: string; status: string }[];
    const news = db.prepare("SELECT id, kind, title, detail FROM activity WHERE kind IN ('deadline', 'exam', 'file', 'grade', 'prosit', 'timetable') ORDER BY at DESC LIMIT 2000").all() as { id: string; kind: string; title: string; detail: string | null }[];
    const first: Record<string, string> = { deadline: "à faire", exam: "important", file: "à lire", prosit: "à lire", grade: "pour information", timetable: "pour information" };
    return {
      pairs: [
        ...mails.map((m) => ({ key: `m:${m.id}`, prompt: ask.mail({ text: `${m.subject} | ${m.excerpt.replace(/_{4,}/g, " ")}` }), answer: m.status === "created" || m.status === "past" ? "important" : "pour information" })),
        ...news.map((a) => ({ key: `a:${a.id}`, prompt: ask.mail({ text: `${a.title}${a.detail && !/^\d{4}-/.test(a.detail) ? ` | ${a.detail}` : ""}` }), answer: first[a.kind]! })),
      ],
      assistant: 0,
      short: 0,
    };
  },
  sheets({ db }) {
    const pairs: LabSourcePair[] = [];
    let short = 0;
    for (const u of db.prepare("SELECT unit_id id, fiche FROM revision WHERE fiche IS NOT NULL").all() as { id: string; fiche: string }[]) {
      const cut = passages(u.fiche).map((text) => ({ text, bag: words(text), cards: [] as string[] }));
      for (const c of db.prepare("SELECT front, back FROM flashcards WHERE source_note = ?").all(u.id) as { front: string; back: string }[]) {
        const i = about(cut, `${c.front} ${c.back}`);
        if (i < 0) short++;
        else if (cut[i]!.cards.length < 3) cut[i]!.cards.push(`Q : ${one(c.front)}\nR : ${one(c.back)}`);
      }
      cut.forEach((p, i) => p.cards.length && pairs.push({ key: `${u.id}:${i}`, prompt: p.text, answer: p.cards.join("\n") }));
    }
    return { pairs, assistant: 0, short };
  },
  quiz({ db }) {
    const pairs: LabSourcePair[] = [];
    let short = 0;
    for (const u of db.prepare("SELECT unit_id id, fiche, quiz_json FROM revision WHERE fiche IS NOT NULL AND quiz_json IS NOT NULL").all() as { id: string; fiche: string; quiz_json: string }[]) {
      const cut = passages(u.fiche).map((text) => ({ text, bag: words(text) }));
      let list: { question?: string; answer?: unknown; explain?: string }[] = [];
      try {
        list = JSON.parse(u.quiz_json) as typeof list;
      } catch {
        /* an old quiz */
      }
      const taken = new Set<number>();
      for (const q of Array.isArray(list) ? list : []) {
        const right = Array.isArray(q.answer) ? q.answer.join(", ") : String(q.answer ?? "");
        const i = q.question ? about(cut, `${q.question} ${right}`) : -1;
        if (i < 0 || taken.has(i)) {
          short++;
          continue;
        }
        taken.add(i);
        // Where it was found is not part of the explanation.
        pairs.push({ key: `${u.id}:${i}`, prompt: cut[i]!.text, answer: `${one(q.question!)}\nBonne réponse : ${one(right)}\nPourquoi : ${one((q.explain ?? "").replace(/\s*\(Sources?[^)]*\)/gi, ""))}` });
      }
    }
    return { pairs, assistant: 0, short };
  },
  async fixes(c, o) {
    const r = await c.agent!.get<{ repos: string[]; commits: { repo: string; hash: string; message: string; patch: string }[] }>("/lab/commits", { repo: o.repo, n: "400" });
    let [assistant, short] = [0, 0];
    const pairs: LabSourcePair[] = [];
    for (const x of r.commits) {
      if (!/^diff --git .*\.(cpp|cc|cxx|hpp|h|cs)$/m.test(x.patch)) continue;
      if (!o.assistant && ASSISTED.test(x.message)) {
        assistant++;
        continue;
      }
      if (!/\b(fix|corrig|répar|bug|plant|crash|fuite|leak|evite|évite)/i.test(x.message)) {
        short++;
        continue;
      }
      pairs.push({ key: x.hash, prompt: diffSummary(x.patch), answer: one(x.message.split("\n")[0]!).slice(0, 200) });
    }
    return { pairs, assistant, short, repos: r.repos };
  },
  commands: ({ db }) => ({ pairs: commands(containerNames(db)), assistant: 0, short: 0 }),
  rules: ({ db }) => ({ pairs: rules(containerNames(db)), assistant: 0, short: 0 }),
  receipts: () => ({ pairs: receipts(), assistant: 0, short: 0 }),
  english: () => ({ pairs: english(ENGLISH()), assistant: 0, short: 0 }),
  // Nobody wrote these down yet: the person does, a few at a time.
  replies: () => ({ pairs: [], assistant: 0, short: 0 }),
  tasks: ({ db }) => ({ pairs: taskTimes(db).map((t) => ({ key: t.prompt, prompt: t.prompt, answer: String(Math.round(t.value)) })), assistant: 0, short: 0 }),
};
/** Correct sentences the hub ships with, for the languages. */
const ENGLISH = (): string[] => [
  ...EN_TEXTS.split("\n").flatMap((l) => (/^[A-Z“"']/.test(l) && l.includes("|") ? [l.split("|")[0]!] : [])),
  ...Object.values(EN_DECK).flatMap((d) => d.split("\n").flatMap((l) => (l.split("|").length >= 3 ? [l.split("|")[2]!.replace(/[{}]/g, "")] : []))),
  ...(DIALOGUES.en ?? "").split("\n").flatMap((l) => (l.includes("|") ? [l.split("|")[0]!.replace(/^\w+\s*:\s*/, "").trim()] : [])),
];
/** Containers seen for a while: not one that only passed by with a name made up by Docker. */
export const containerNames = (db: Database.Database) =>
  (db.prepare("SELECT n.name FROM docker_names n WHERE (SELECT COUNT(*) FROM (SELECT 1 FROM docker_samples s WHERE s.name_id = n.id LIMIT 60)) >= 60 ORDER BY n.name").all() as { name: string }[]).map((r) => r.name);
/** How long things really took: the focus sessions of one same contract, added up. */
export const taskTimes = (db: Database.Database) =>
  db.prepare("SELECT c.title prompt, SUM(f.minutes) value FROM focus_sessions f JOIN daily_contracts c ON c.id = f.contract_id WHERE f.status = 'completed' GROUP BY f.contract_id HAVING value > 0 LIMIT 5000").all() as { prompt: string; value: number }[];

export type SourceOptions = Parameters<(typeof read)["cards"]>[1];
export async function preview(c: Ctx, id: LabSourceId, o: SourceOptions = {}, known = new Set<string>()): Promise<LabSourcePreview> {
  const f = await read[id](c, o);
  const seen = new Set<string>();
  let twice = 0;
  let { short } = f;
  const rows = f.pairs.filter((p) => {
    if (!p.prompt || !p.answer || p.prompt.length + p.answer.length > LONG) return (short++, false);
    const k = promptKey(p.prompt);
    if (seen.has(k)) return (twice++, false);
    return (seen.add(k), true);
  });
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.answer, (by.get(r.answer) ?? 0) + 1);
  const top = [...by].sort((a, b) => b[1] - a[1])[0];
  return {
    id,
    system: systemOf(id),
    rows,
    fresh: rows.filter((r) => !known.has(r.key)).length,
    skipped: { assistant: f.assistant, short, twice },
    answers: by.size,
    top: top ? { answer: top[0], share: top[1] / rows.length } : null,
    enough: rows.length >= ENOUGH[id] && by.size > 1,
    repos: f.repos ?? [],
  };
}

/** How many there are, when counting is only a question to the database. */
export function countOf(db: Database.Database, id: LabSourceId): number | null {
  const n = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
  if (id === "budget") return n("SELECT COUNT(*) n FROM budget_ops WHERE category_id IS NOT NULL AND cat_source IN ('user', 'rule') AND deleted_at IS NULL AND kind = 'normal' AND is_split = 0");
  if (id === "cards") return n("SELECT COUNT(*) n FROM flashcards");
  if (id === "events") return n("SELECT COUNT(*) n FROM hub_events");
  if (id === "mails") return n("SELECT (SELECT COUNT(*) FROM mail_items) + (SELECT COUNT(*) FROM activity WHERE kind IN ('deadline', 'exam', 'file', 'grade', 'prosit', 'timetable')) n");
  if (id === "files") return n("SELECT COUNT(*) n FROM moodle_items WHERE path IS NOT NULL AND kind IN ('file', 'parcours')");
  return CLOSED.includes(id) ? null : (read[id]({ db, agent: null, notes: { root: "", folder: "" } }, {}) as Found).pairs.length;
}
