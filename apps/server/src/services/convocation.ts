import type { ConvocationParse, ExamKind } from "@nocturne/shared";
import { groupNumber } from "./library.js";

/**
 * Reads an exam notice (pasted mail, PDF text, OCR) and pulls out what an exam needs.
 * French first ("le lundi 15 décembre 2026 de 9h00 à 12h00, salle B204"), numeric dates too.
 * Times are local to the server's timezone (TZ).
 */

const MONTHS: Record<string, number> = {
  janvier: 1, janv: 1, fevrier: 2, février: 2, fevr: 2, févr: 2, mars: 3, avril: 4, avr: 4, mai: 5, juin: 6, juillet: 7, juil: 7,
  aout: 8, août: 8, septembre: 9, sept: 9, octobre: 10, oct: 10, novembre: 11, nov: 11, decembre: 12, décembre: 12, dec: 12, déc: 12,
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};
const MONTH_RE = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");

// "9h", "08H30", "14:00" (a colon only counts with minutes after it: "2026 : …" is not a time).
const TIME = String.raw`(\d{1,2})\s*(?:h|H|:(?=\s*\d{2}))\s*(\d{2})?`;

function findDate(text: string, now: Date): { y: number; m: number; d: number; index: number } | null {
  const named = new RegExp(String.raw`(\d{1,2})(?:er)?\s+(${MONTH_RE})\.?\s*(\d{4})?`, "i").exec(text);
  const numeric = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/.exec(text);
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
  const cands = [
    named && { y: named[3] ? Number(named[3]) : NaN, m: MONTHS[named[2]!.toLowerCase()]!, d: Number(named[1]), index: named.index },
    numeric && { y: Number(numeric[3]!.length === 2 ? `20${numeric[3]}` : numeric[3]), m: Number(numeric[2]), d: Number(numeric[1]), index: numeric.index },
    iso && { y: Number(iso[1]), m: Number(iso[2]), d: Number(iso[3]), index: iso.index },
  ].filter((c): c is { y: number; m: number; d: number; index: number } => Boolean(c) && c!.m >= 1 && c!.m <= 12 && c!.d >= 1 && c!.d <= 31);
  if (!cands.length) return null;
  const c = cands.sort((a, b) => a.index - b.index)[0]!;
  if (Number.isNaN(c.y)) {
    // No year: the next occurrence of that day.
    c.y = now.getFullYear();
    if (new Date(c.y, c.m - 1, c.d) < new Date(now.getFullYear(), now.getMonth(), now.getDate())) c.y++;
  }
  return c;
}

export function parseConvocation(raw: string, now = new Date()): ConvocationParse {
  const text = raw.replace(/\r/g, "").replace(/[ \t]+/g, " ");
  const flat = text.replace(/\n+/g, " ");
  const found: string[] = [];

  let kind: ExamKind = "exam";
  if (/\bcctl\b|contr[ôo]le continu/i.test(flat)) kind = "cctl";
  else if (/\boral\b|soutenance|pitch|jury/i.test(flat)) kind = "oral";
  else if (/\blivrable|rendu de projet|projet\b/i.test(flat) && !/examen|[ée]preuve/i.test(flat)) kind = "project";

  // Title: subject line, else the first line that names the exam.
  const subject = /^(?:objet|subject|sujet)\s*:\s*(.+)$/im.exec(text)?.[1];
  // Best line naming the exam: not a greeting, not a whole paragraph, the subject of the exam over the word "convocation".
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l.length > 3 && l.length <= 140 && !/^(bonjour|madame|monsieur|cher|ch[èe]re|veuillez|merci|cordialement|vous trouverez)/i.test(l));
  const named =
    lines.find((l) => /examen|[ée]preuve|cctl|partiel|soutenance|\boral\b/i.test(l) && !/^(date|heure|dur[ée]e|salle|lieu)\s*:/i.test(l)) ??
    lines.find((l) => /convocation/i.test(l) && l.replace(/convocation/i, "").trim().length > 3);
  let title = (subject ?? named ?? "").replace(/^(re|fw|tr)\s*:\s*/i, "").replace(/convocations?\s*(à|au|aux|pour)?\s*(l['’]\s*)?/i, "").trim();
  title = title.replace(/\s+/g, " ").slice(0, 120) || "";
  if (title) found.push("title");

  const date = findDate(flat, now);
  let startsAt: string | null = null;
  let durationMin: number | null = null;
  if (date) {
    found.push("date");
    // The time is often right after the date ("de 9h à 12h"), sometimes after the list of papers
    // ("… Merci de vous présenter en salle A205 à 08H30"): look close first, then further.
    const after = flat.slice(date.index, date.index + 160);
    const far = flat.slice(date.index, date.index + 700);
    const range = new RegExp(String.raw`(?:de|from)?\s*${TIME}\s*(?:à|a|-|–|to|jusqu'?à)\s*${TIME}`, "i").exec(after);
    const single =
      // No \b before "à": JavaScript does not count accented letters as word characters.
      new RegExp(String.raw`(?:(?:^|\s)(?:à|a|at|dès|des))\s*${TIME}`, "i").exec(after) ??
      new RegExp(TIME).exec(after) ??
      new RegExp(String.raw`(?:(?:^|\s)(?:à|at|dès|pour))\s*${TIME}`, "i").exec(far) ??
      (/\bmidi\b/i.test(after) ? Object.assign(["midi", "12", "00"], { index: 0 }) : null);
    let h = 9;
    let mi = 0;
    if (range) {
      h = Number(range[1]);
      mi = Number(range[2] ?? 0);
      const end = Number(range[3]) * 60 + Number(range[4] ?? 0);
      if (end > h * 60 + mi) durationMin = end - (h * 60 + mi);
      found.push("time");
    } else if (single && Number(single[1]) <= 23) {
      h = Number(single[1]);
      mi = Number(single[2] ?? 0);
      found.push("time");
    }
    startsAt = new Date(date.y, date.m - 1, date.d, h, mi).toISOString();
  }

  const dur = /dur[ée]e\s*(?:de\s*l['’][ée]preuve)?\s*:?\s*(\d{1,2})\s*h\s*(\d{2})?|dur[ée]e\s*:?\s*(\d{2,3})\s*min/i.exec(flat);
  if (dur) durationMin = dur[3] ? Number(dur[3]) : Number(dur[1]) * 60 + Number(dur[2] ?? 0);
  if (durationMin) found.push("duration");

  let roomMatch = /\b(?:salle|room|amphi(?:th[ée][âa]tre)?|local)\s*:?\s*([A-Za-z0-9][\w\-/]*(?:\s[A-Z0-9][\w-]{0,3}\b)?)/i.exec(flat);
  // "Salle : Amphi A" keeps the room as written; "Amphi A" alone gets its word back.
  // "salle de réunion", "salle de conférence": a kind of room, not a room number.
  if (roomMatch && /^(de|du|des|la|le|les|d['’]|of|the)$/i.test(roomMatch[1]!.trim().split(/\s+/)[0]!)) roomMatch = null;
  const room = roomMatch ? `${/^amphi/i.test(roomMatch[0]) && !/^amphi/i.test(roomMatch[1]!) ? "Amphi " : ""}${roomMatch[1]!.trim()}`.slice(0, 60) : null;
  if (room) found.push("room");

  const group = groupNumber(flat);
  if (group !== null) found.push("group");

  // Papers listed after the date ("le jeudi 17 décembre : Réseaux (CCTL) Sécurité (CCTL) Merci de…").
  const items: string[] = [];
  if (date) {
    const seg = /^[^:]{0,80}:\s*([\s\S]{5,600}?)(?=\s*(merci|veuillez|vous devrez|rendez-vous|cordialement|$))/i.exec(flat.slice(date.index))?.[1] ?? "";
    for (const part of seg.split(/(?<=\))\s+(?=\S)|\s*[•·;]\s*|\n/)) {
      const p = part.replace(/^[\s\u200b\u00a0\uFEFF\-–*]+/, "").trim();
      if (p.length > 3 && p.length < 160 && !/^\d/.test(p)) items.push(p);
    }
  }

  return { title: title || null, kind, startsAt, durationMin, room, group, found, items: items.slice(0, 8) };
}
