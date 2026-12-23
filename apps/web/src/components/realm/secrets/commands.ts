import type { MessageKey } from "../../../i18n";

/**
 * The words of the palette that begin with "/". Light on purpose: the palette is always loaded, what
 * they do comes with `play.ts` when one is run.
 */
export type CommandId = "cmd.bloodmoon" | "cmd.dracula" | "cmd.gambit" | "cmd.bat" | "cmd.coffin" | "cmd.candle" | "cmd.mirror" | "cmd.ash" | "cmd.howl" | "cmd.eclipse";
export const COMMANDS: readonly { id: CommandId; words: { fr: string; en: string }; also: readonly string[] }[] = [
  { id: "cmd.bloodmoon", words: { fr: "/bloodmoon", en: "/bloodmoon" }, also: ["/lunedesang", "/lunerouge"] },
  { id: "cmd.dracula", words: { fr: "/dracula", en: "/dracula" }, also: ["/vlad", "/comte", "/count", "/vampire", "/alucard"] },
  { id: "cmd.gambit", words: { fr: "/gambit", en: "/gambit" }, also: ["/cavalier", "/knight", "/echecs", "/chess"] },
  { id: "cmd.bat", words: { fr: "/bat", en: "/bat" }, also: ["/bats", "/chauvesouris", "/chauvessouris"] },
  { id: "cmd.coffin", words: { fr: "/coffin", en: "/coffin" }, also: ["/cercueil", "/sieste", "/nap"] },
  { id: "cmd.candle", words: { fr: "/candle", en: "/candle" }, also: ["/bougie", "/chandelle"] },
  { id: "cmd.mirror", words: { fr: "/mirror", en: "/mirror" }, also: ["/miroir", "/reflet"] },
  { id: "cmd.ash", words: { fr: "/ash", en: "/ash" }, also: ["/ashes", "/cendre", "/cendres"] },
  { id: "cmd.howl", words: { fr: "/howl", en: "/howl" }, also: ["/loup", "/wolf", "/hurler"] },
  { id: "cmd.eclipse", words: { fr: "/eclipse", en: "/eclipse" }, also: ["/obsidian", "/obsidienne"] },
];
const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[\s'_-]/g, "");
/** The command somebody typed in full, known or not. */
export const exact = (q: string) => COMMANDS.find((c) => c.words.en === plain(q) || c.also.includes(plain(q)));
/** Those already found that begin like this. */
export const suggest = (q: string, found: readonly string[]) => COMMANDS.filter((c) => found.includes(c.id) && [c.words.en, ...c.also].some((w) => w.startsWith(plain(q))));
export const labelOf = (id: CommandId) => `secret.${id}` as MessageKey;
export const run = (id: CommandId | null) => import("./play").then((m) => m.runCommand(id));
