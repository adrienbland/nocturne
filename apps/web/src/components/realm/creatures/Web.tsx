import { useEffect, useRef } from "react";
import { life } from "../alive";
import { drawSpider } from "./beasts/passers";
import { cut, ink, rough } from "./ink";
import "./creatures.css";

/**
 * A web in the corner of an empty list, cut in fine lines, and the one who made it. Now and then she
 * trembles; if one comes near she goes and sees. It is drawn once: the trembling is a transform.
 */
const { cos, sin, PI } = Math;
export function Web({ small = false }: { small?: boolean }) {
  const web = useRef<HTMLCanvasElement>(null);
  const spider = useRef<HTMLCanvasElement>(null);
  const box = small ? 64 : 118;
  useEffect(() => {
    const c = web.current!;
    const s = spider.current!;
    const dpr = Math.min(3, devicePixelRatio || 1);
    c.width = c.height = Math.round(box * dpr);
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // from the top right corner: threads held by the edges, and the spiral that sags between them
    const n = small ? 5 : 7;
    const spokes = Array.from({ length: n }, (_, i) => {
      const a = PI / 2 + (i / (n - 1)) * (PI / 2);
      return { a: a + (i && i < n - 1 ? (rough(i * 3 + 2) - 0.5) * 0.09 : 0), l: box * (0.72 + 0.26 * rough(i * 5 + 1)) };
    });
    g.beginPath();
    for (const p of spokes) cut(g, box, 0, box + cos(p.a) * p.l, sin(p.a) * p.l, small ? 0.9 : 1.1);
    ink(g, "#B5B0A8", 0.6);
    g.beginPath();
    const turns = small ? 5 : 8;
    for (let t = 1; t <= turns; t++)
      for (let i = 0; i + 1 < n; i++) {
        const p = spokes[i]!;
        const q = spokes[i + 1]!;
        const r = (t / turns) ** 0.85 * 0.88;
        // one thread is broken: it has been here for a while
        if (t === turns - 1 && i === 2) continue;
        const rp = p.l * r * (1 + (rough(t * 7 + i) - 0.5) * 0.06);
        const rq = q.l * r * (1 + (rough(t * 7 + i + 1) - 0.5) * 0.06);
        const m = (p.a + q.a) / 2;
        const sag = ((rp + rq) / 2) * 0.86;
        g.moveTo(box + cos(p.a) * rp, sin(p.a) * rp);
        g.quadraticCurveTo(box + cos(m) * sag, sin(m) * sag, box + cos(q.a) * rq, sin(q.a) * rq);
      }
    g.strokeStyle = "#B5B0A8";
    g.lineWidth = small ? 0.6 : 0.7;
    g.globalAlpha = 0.5;
    g.stroke();
    const k = small ? 0.42 : 0.62;
    s.width = s.height = Math.round(44 * dpr);
    const q = s.getContext("2d")!;
    q.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSpider(q, k, { x: 22, y: 21, top: 0, open: 1, turn: 0.75, t: 0, busy: 0 }, false);
  }, [box, small]);

  // she trembles every half minute or so, when she can be seen
  useEffect(() => {
    let id = 0;
    let seen = false;
    const eye = new IntersectionObserver(([e]) => void (seen = Boolean(e?.isIntersecting)));
    eye.observe(web.current!);
    const again = () => {
      id = window.setTimeout(() => {
        const el = spider.current;
        if (el && seen && life() === 2 && !document.hidden) shake(el);
        again();
      }, 14_000 + 26_000 * Math.random());
    };
    again();
    return () => (clearTimeout(id), eye.disconnect());
  }, []);
  return (
    <span className={`web ${small ? "web-small" : ""}`} aria-hidden="true" style={{ width: box, height: box }} onPointerEnter={() => life() > 0 && spider.current && shake(spider.current)}>
      <canvas ref={web} />
      <canvas ref={spider} className="web-spider" />
    </span>
  );
}
const shake = (el: HTMLElement) =>
  el.animate(
    [0, 1.6, -1.8, 1.4, -1.2, 0.8, -0.5, 0].map((x, i) => ({ transform: `translate(${x}px, ${-x * 0.6}px) rotate(${x * 3}deg)`, offset: i / 7 })),
    { duration: 520, easing: "linear" },
  );
