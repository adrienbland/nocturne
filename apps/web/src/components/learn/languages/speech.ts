import { useEffect, useState } from "react";

/** The browser's own voice for a language; null when it has none (listening is then left out). */
export function useVoice(code: string | undefined): SpeechSynthesisVoice | null {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  useEffect(() => {
    if (!code || typeof speechSynthesis === "undefined") return;
    const pick = () => {
      const fit = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().replace("_", "-").split("-")[0] === code);
      const score = (v: SpeechSynthesisVoice) => (/natural|neural|premium|enhanced/i.test(v.name) ? 4 : 0) + (/google|siri/i.test(v.name) ? 2 : 0) + (v.default ? 1 : 0) - (/espeak/i.test(v.name) ? 3 : 0);
      setVoice(fit.sort((a, b) => score(b) - score(a))[0] ?? null);
    };
    pick();
    speechSynthesis.addEventListener("voiceschanged", pick);
    return () => {
      speechSynthesis.removeEventListener("voiceschanged", pick);
      speechSynthesis.cancel();
    };
  }, [code]);
  return voice;
}

export const SLOW = 0.62;

/** Says a sentence as it is; `onEnd` only when it was heard to the end. */
export function say(text: string, voice: SpeechSynthesisVoice | null, { rate = 0.95, onEnd }: { rate?: number; onEnd?: () => void } = {}) {
  if (!voice) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = rate;
  if (onEnd) u.onend = onEnd;
  speechSynthesis.speak(u);
}
export const hush = () => typeof speechSynthesis !== "undefined" && speechSynthesis.cancel();

/** A word of the deck. "el médico / la médica (…)": the first form only. */
export const speak = (text: string, voice: SpeechSynthesisVoice | null, rate = 0.95) => say(text.replace(/\s*\([^)]*\)/g, "").split(/\s*[/;]\s*/)[0]!, voice, { rate });
