import { useEffect } from "react";
import { life, onceToday, typing } from "../alive";
import { Runes } from "./Runes";
import { expose } from "./try";
import { VISITS } from "./visits";

/**
 * The visitors: once a day each, never two within twelve minutes (whatever the number of tabs), never
 * while one types, reads a dialog, or has left the machine. And the runes of the titles.
 */
const LAST = "nocturne.visit";
const APART = 12 * 60_000;
/** Rooms that have inhabitants of their own. */
const ELSEWHERE = /^\/(sanctuary|constellation|login)/;

export function Visitors() {
  useEffect(() => {
    const born = Date.now();
    let here = Date.now();
    const alive = () => void (here = Date.now());
    window.addEventListener("pointermove", alive, { passive: true });
    window.addEventListener("scroll", alive, { passive: true });
    window.addEventListener("keydown", alive, { passive: true });
    const id = setInterval(() => {
      const now = Date.now();
      if (life() < 2 || document.hidden || typing() || now - born < 150_000 || now - here > 90_000) return;
      if (now - Number(localStorage.getItem(LAST) ?? 0) < APART) return;
      if (ELSEWHERE.test(location.pathname) || document.querySelector("[role=dialog], .veil")) return;
      const date = new Date();
      const day = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
      const may = VISITS.filter((v) => v.when(date) && localStorage.getItem(`nocturne.once.visit.${v.id}`) !== day);
      let r = Math.random() * may.reduce((s, v) => s + v.weight, 0);
      const v = may.find((x) => (r -= x.weight) <= 0);
      // one minute out of three, so that nobody can set a clock by them
      if (!v || Math.random() > 0.34 || !v.come()) return;
      onceToday(`visit.${v.id}`, date);
      localStorage.setItem(LAST, String(now));
    }, 60_000);
    const hide = expose("visit", (who?: string) => VISITS.find((v) => v.id === who)?.come() ?? VISITS.map((v) => v.id));
    return () => {
      hide();
      clearInterval(id);
      window.removeEventListener("pointermove", alive);
      window.removeEventListener("scroll", alive);
      window.removeEventListener("keydown", alive);
    };
  }, []);
  return <Runes />;
}
