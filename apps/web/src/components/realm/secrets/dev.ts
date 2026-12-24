import { COMMANDS, type CommandId } from "./commands";
import * as play from "./play";
import { show } from "./overlays";
import { quoteOf } from "./quotes";
import { wearTheme } from "./sweep";
import { whisper } from "./whisper";
import { getPrefs } from "../../../lib/prefs";

/** Only in development: `__secrets.help()` in the console, every scene at hand for pictures. */
export function expose() {
  (window as unknown as { __secrets: unknown }).__secrets = {
    help: () => ({ commands: COMMANDS.map((c) => c.id), words: Object.keys(play.WORDS), days: "christmas newyear halloween friday13 fullmoon birthday leap solstice walpurgis dracula equinox perseids eclipse pi", more: ["drawn", "heldBreath", "wokeThem", "nobodyUp", "elite", "risen", "hot"] }),
    cmd: (id: CommandId) => play.runCommand(id),
    word: (w: string) => play.speak(play.WORDS[w]!),
    day: (d: play.DayId, now?: string) => play.celebrate(d, now ? new Date(now) : undefined),
    dayOf: play.dayOf,
    konami: play.konami,
    midnight: () => play.strike(quoteOf(getPrefs().lang)),
    night: () => show({ kind: "night" }),
    play,
    theme: wearTheme,
    whisper,
    end: play.endAll,
  };
}
