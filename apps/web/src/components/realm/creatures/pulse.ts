/**
 * One slow clock for everything that breathes: three beats a second, all in the same frame, so that
 * ten sleepers cost the page no more than one. It stops when nobody breathes or nobody looks.
 */
const lungs = new Set<(seconds: number) => void>();
let timer = 0;
const beat = () => {
  if (document.hidden) return;
  const s = performance.now() / 1000;
  lungs.forEach((l) => l(s));
};
export function breathe(l: (seconds: number) => void): () => void {
  lungs.add(l);
  timer ||= window.setInterval(beat, 333);
  return () => {
    lungs.delete(l);
    if (lungs.size) return;
    clearInterval(timer);
    timer = 0;
  };
}
