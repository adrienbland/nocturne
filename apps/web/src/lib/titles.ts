/** Titles that arrive from Moodle or a mailbox often start with a pictogram: not part of the name. */
export const plain = (title: string) => title.replace(/^[\s\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F]+/u, "").trim() || title;

/** French puts a space before : ; ? ! and it must never open a line. */
export const nb = (text: string) => text.replace(/ (?=[:;?!»])/g, "\u00a0").replace(/« /g, "«\u00a0");

/** "Livrable 3 — Génie Logiciel": what it is, then where it belongs. */
export function splitTitle(title: string): [string, string | null] {
  const clean = plain(title);
  const i = clean.lastIndexOf(" — ");
  return i > 0 ? [clean.slice(0, i), clean.slice(i + 3)] : [clean, null];
}
