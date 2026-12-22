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

export function speak(text: string, voice: SpeechSynthesisVoice | null, rate = 0.95) {
  if (!voice) return;
  speechSynthesis.cancel();
  // "el médico / la médica (…)": the first form only.
  const u = new SpeechSynthesisUtterance(text.replace(/\s*\([^)]*\)/g, "").split(/\s*[/;]\s*/)[0]!);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = rate;
  speechSynthesis.speak(u);
}
