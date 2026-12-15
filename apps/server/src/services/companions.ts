import type Database from "better-sqlite3";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { logActivity } from "./activity.js";
import type { Chat } from "./ai.js";
import type { LibraryIndex } from "./library.js";
import { unitSources, type Source } from "./revision.js";

/**
 * The documents a prosit leaves behind (the "aller" analysis, the "retour" slides, the workshop
 * worked through), written by the model when the student has none, and only once the prosit has
 * been presented: before that, the work is the student's to do.
 */

export type CompanionKind = "aller" | "retour" | "workshop";

const AI_MARK = /\(IA\)/;
const own = (name: string) => !/^(Parcours|Révision) - /.test(name) && !AI_MARK.test(name);

/** The workshop's part of the parcours page ("<h1>Workshop …</h1>" up to the next page), or null. */
export function workshopOf(pageHtml: string): { title: string; text: string } | null {
  const m = /<h1[^>]*>\s*(Workshop[^<]*)<\/h1>([\s\S]*?)(?=<h1[^>]*>|$)/i.exec(pageHtml);
  if (!m) return null;
  const text = m[2]!
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<(br|\/p|\/li|\/h\d|\/tr|\/div)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
  return { title: m[1]!.replace(/\s+v\d+.*$/i, "").trim(), text };
}

/** What a unit lacks, given its files; the workshop only when its parcours has one. */
export function missingCompanions(files: { name: string; kind: string; ext: string }[], hasWorkshop: boolean): CompanionKind[] {
  const mine = files.filter((f) => own(f.name));
  const has = (k: CompanionKind) => files.some((f) => AI_MARK.test(f.name) && f.name.toLowerCase().includes(k));
  const out: CompanionKind[] = [];
  const aller = mine.some(
    (f) =>
      f.kind === "subject" || /aller/i.test(f.name) || f.ext === "docx" || (/^prosit/i.test(f.name) && f.kind !== "return" && /^(ipynb|md|pdf)$/.test(f.ext)),
  );
  const retour = mine.some((f) => f.kind === "return" || f.ext === "pptx");
  const workshop = mine.some((f) => /workshop|^ws[\s_\d]/i.test(f.name));
  if (!aller && !has("aller")) out.push("aller");
  if (!retour && !has("retour")) out.push("retour");
  if (hasWorkshop && !workshop && !has("workshop")) out.push("workshop");
  return out;
}

const SYSTEM = `Tu aides un étudiant ingénieur en informatique (apprentissage par problèmes : un "prosit" part d'un sujet ; l'aller analyse le sujet, le retour présente les réponses).
Tu écris en français, précisément, sans remplissage. Tu t'appuies sur les sources ; quand tu complètes avec tes connaissances (le cours attendu par les objectifs), reste exact et standard.`;

const block = (sources: Source[]) => sources.map((s, i) => `=== SOURCE ${i + 1} : ${s.label} ===\n${s.text}`).join("\n\n");

const PROMPT: Record<CompanionKind, (name: string, extra: string) => string> = {
  aller: (name) => `Écris le prosit aller du ${name}, en Markdown, comme un étudiant le rédige au début du prosit :
## Contexte
## Mots-clés
(chaque mot-clé du sujet avec sa définition courte)
## Problématique
## Contraintes
## Livrables
## Généralisation
## Pistes de solution
(hypothèses numérotées)
## Plan d'action
(étapes numérotées)
Commence directement par "## Contexte".`,
  retour: (name) => `Écris le support du prosit retour du ${name} : des diapositives Markdown au format Marp, séparées par une ligne "---".
Commence par la diapo de titre. Puis : rappel du contexte et de la problématique, chaque hypothèse validée ou invalidée, une diapo par objectif du prosit avec la réponse (définitions, schémas décrits, commandes ou code), la solution au problème posé, le bilan. 12 à 18 diapos, phrases courtes et listes.
N'écris pas d'en-tête YAML : il est ajouté ensuite.`,
  workshop: (name, extra) => `Voici l'énoncé du workshop du ${name} :
=== WORKSHOP ===
${extra}

Écris sa correction en Markdown : pour chaque question ou étape de l'énoncé, un titre "## …", la démarche puis la réponse (commandes, code ou calculs complets, avec ce qu'on doit observer). Termine par "## À retenir".`,
};

const fileName = (kind: CompanionKind, label: string, workshopTitle?: string) =>
  kind === "workshop"
    ? `${(workshopTitle ?? "Workshop").replace(/[\\/:*?"<>|]/g, "-")} - Corrigé (IA).md`
    : `${label} - ${kind === "aller" ? "Aller" : "Retour"} (IA).md`;

/** Presented: the day after the unit's end (the "retour"). */
export function presented(db: Database.Database, unitId: string, today = new Date()): boolean {
  const r = db.prepare("SELECT ends_on FROM unit_dates WHERE unit_id = ?").get(unitId) as { ends_on: string | null } | undefined;
  if (!r?.ends_on) return false;
  const local = new Date(today.getTime() - today.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  return r.ends_on < local;
}

/** Writes the missing documents of one presented unit. Returns the files written. */
export async function completeUnit(
  db: Database.Database,
  chat: Chat,
  index: LibraryIndex,
  unitId: string,
  roots: { courses: string; vault: string },
  o: { today?: Date; force?: boolean } = {},
): Promise<string[]> {
  const u = index.units.get(unitId);
  if (!u || u.number === null || !u.folder || !roots.courses) return [];
  if (!o.force && !presented(db, unitId, o.today)) return [];
  const page = u.files.find((f) => /^Parcours - /.test(f.name) && f.root === "courses");
  if (!page) return [];
  let pageHtml = "";
  try {
    pageHtml = readFileSync(resolve(roots.courses, page.path), "utf8");
  } catch {
    return [];
  }
  const ws = workshopOf(pageHtml);
  const missing = missingCompanions(u.files, !!ws);
  if (!missing.length) return [];
  const sources = await unitSources(index, unitId, roots);
  if (!sources.length) return [];
  const label = u.label || `Prosit ${u.number}`;
  const name = `${label}${u.title ? ` — ${u.title}` : ""}`;
  const folder = resolve(roots.courses, u.folder);
  if (!folder.startsWith(resolve(roots.courses) + sep)) return [];
  const written: string[] = [];
  let aller = "";
  // The aller first: the retour answers its hypotheses.
  for (const kind of missing) {
    const file = fileName(kind, label, ws?.title);
    const abs = resolve(folder, file);
    if (existsSync(abs) && !o.force) continue;
    const extra = kind === "workshop" ? ws!.text.slice(0, 15_000) : "";
    const ctx = aller ? [...sources, { label: `${label} - Aller (rédigé juste avant)`, text: aller }] : sources;
    const r = await chat(
      [
        { role: "system", content: SYSTEM },
        { role: "user", content: `${block(ctx)}\n\n${PROMPT[kind](name, extra)}` },
      ],
      { maxTokens: kind === "retour" ? 5000 : 3500 },
    );
    const body = r.text
      .trim()
      .replace(/^```(?:markdown|md)?\s*|\s*```$/g, "")
      // Its own title line would repeat the one added below.
      .replace(kind === "retour" ? /$^/ : /^#\s[^\n]*\n+(---\n+)?/, "");
    if (kind === "aller") aller = body;
    const date = new Date().toISOString().slice(0, 10);
    const head =
      kind === "retour"
        ? `---\nmarp: true\ntheme: default\npaginate: true\ntype: prosit-retour\nprosit: ${label}\ngenere_par: ${r.model}\ndate: ${date}\n---\n\n`
        : `---\ntype: ${kind === "aller" ? "prosit-aller" : "workshop-corrige"}\nprosit: ${label}\ngenere_par: ${r.model}\ndate: ${date}\n---\n\n# ${kind === "aller" ? `${name} — Aller` : `${ws!.title} — Corrigé`}\n\n`;
    try {
      writeFileSync(abs, head + body + "\n");
      written.push(file);
    } catch {
      /* read-only folder */
    }
  }
  if (written.length)
    logActivity(db, {
      kind: "revision",
      title: `Documents ajoutés : ${name}`,
      detail: written.join(", "),
      unitId,
      link: `/courses/${unitId}`,
    });
  return written;
}
