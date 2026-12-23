/**
 * The dictionaries write counts in the plural ("{n} cartes revues"). When the count is one (or
 * zero, in French), the words that follow it lose their mark: "1 carte revue".
 */
const KEEP = {
  fr: new Set("boss mois fois cours corps temps sous dans sans vers depuis après très près plus moins dès des les ses tes mes ces nos vos leurs ceux annales mars us ms css js os tous pris appris compris ects".split(" ")),
  en: new Set("is this has was does less minus plus its as us ms css js os bus class access process status stays leaves changes uses owes counts sees exists needs across always yes series ects".split(" ")),
};
/** Between a noun and what goes with it: "commits non poussés". */
const LINK = new Set(["non", "pas", "encore", "déjà", "bien", "mal", "et", "ou", "trop", "été", "not", "been"]);
/** English adjectives come first and do not change. */
const BEFORE = new Set("new more unread uncommitted incomplete right open late old other real small held-out".split(" "));
const VERBS: Record<"fr" | "en", [RegExp, string][]> = {
  fr: [
    [/^ ne sont(?= )/, " n'est"],
    [/^ sont(?= )/, " est"],
    [/^ n'ont(?= )/, " n'a"],
    [/^ ont(?= )/, " a"],
    [/^ seront(?= )/, " sera"],
    [/^ s'entraînent/, " s'entraîne"],
    [/^ qui traînent/, " qui traîne"],
  ],
  en: [
    [/^ are(?= )/, " is"],
    [/^ have(?= )/, " has"],
    [/^ were(?= )/, " was"],
  ],
};
/** These nouns do not change, what follows them does: "1 boss vaincu". */
const SAME = /^(boss|mois|fois|pas|cours|corps|temps|series|class|process)$/;

function single(word: string, lang: "fr" | "en"): string {
  if (lang === "en") {
    if (/zzes$/.test(word)) return word.slice(0, -3);
    if (/[^aeiou]ies$/.test(word)) return word.slice(0, -3) + "y";
    if (/(ch|sh|x|ss|zz)es$/.test(word)) return word.slice(0, -2);
    return word.slice(0, -1);
  }
  return word.slice(0, -1);
}

/** `rest` is what follows the number, spaces included. */
export function one(rest: string, lang: "fr" | "en"): string {
  let out = "";
  let left = rest;
  for (;;) {
    const verb = out && VERBS[lang].find(([from]) => from.test(left));
    if (verb) {
      out += verb[1];
      left = left.replace(verb[0], "");
    }
    // An English word may be made of two, and the mark is on the last: "break-ins".
    const m = (lang === "en" ? /^([ \u00a0\u202f])([\p{L}]+(?:-[\p{L}]+)*)(?![\p{L}'’])/u : /^([ \u00a0\u202f])([\p{L}]+)(?![\p{L}'’])/u).exec(left);
    if (!m) break;
    const [all, gap, word] = m;
    const low = word.toLowerCase();
    if (KEEP[lang].has(low)) {
      if (!(SAME.test(low) && !out) && !/^(ap|com)?pris$/.test(low)) break; // a small word ends the group
      out += all;
    } else if (/(s|eaux)$/.test(low) && low.length > 2 && low !== "pas") out += gap + single(word, lang);
    else if ((out && LINK.has(low)) || low === "pas" || (lang === "en" && BEFORE.has(low))) out += all;
    else break;
    left = left.slice(all.length);
  }
  return out.replace(/ouveau(?= [aeiouéèêh])/, "ouvel") + left;
}
