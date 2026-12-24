/**
 * Pictures that come from elsewhere, made harmless. An SVG is read tag by tag and written again
 * from what is known to only draw: no script, no event, no link, nothing fetched. Whatever is not
 * well formed is refused as a whole.
 */

const MAX = 1_500_000;

const TAGS = new Set(
  ("svg g path circle ellipse rect line polyline polygon defs linearGradient radialGradient stop clipPath mask pattern use symbol text tspan image style marker switch title desc filter " +
    "feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR " +
    "feGaussianBlur feMerge feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence").split(" "),
);
const ATTRS = new Set(
  ("id class d x y x1 y1 x2 y2 cx cy r rx ry fx fy fr width height points transform viewBox preserveAspectRatio version offset style fill stroke opacity color display visibility overflow " +
    "fill-opacity fill-rule stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset stroke-opacity stop-color stop-opacity clip-path clip-rule clipPathUnits " +
    "mask maskUnits maskContentUnits mask-type gradientUnits gradientTransform spreadMethod patternUnits patternContentUnits patternTransform filter filterUnits primitiveUnits color-interpolation-filters " +
    "in in2 result mode type values stdDeviation dx dy operator k1 k2 k3 k4 radius order kernelMatrix divisor bias scale xChannelSelector yChannelSelector flood-color flood-opacity lighting-color " +
    "surfaceScale specularConstant specularExponent diffuseConstant azimuth elevation z pointsAtX pointsAtY pointsAtZ limitingConeAngle baseFrequency numOctaves seed stitchTiles tableValues slope intercept " +
    "amplitude exponent font-family font-size font-weight font-style text-anchor letter-spacing word-spacing dominant-baseline textLength lengthAdjust rotate paint-order vector-effect shape-rendering " +
    "mix-blend-mode isolation enable-background marker-start marker-mid marker-end markerWidth markerHeight markerUnits refX refY orient").split(" "),
);
const TOKEN =
  /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>[]*(?:\[[^\]]*\]\s*)?>|<\/\s*([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)|</gi;
const ATTR = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

const code = (n: number) => (n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "");
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (s: string) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));?/gi, (_, x: string, d: string, n: string) => (x ? code(parseInt(x, 16)) : d ? code(Number(d)) : (NAMED[n] ?? "")));
// eslint-disable-next-line no-control-regex
const safe = (s: string) => s.replace(/[\0-\x08\x0b\x0c\x0e-\x1f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Colours, sizes, and what is in the same drawing. An escape could hide an address: refused. */
const quietCss = (s: string) => {
  const css = s.replace(/\/\*[\s\S]*?\*\//g, "");
  return !/[\\<]|@import|@font-face|expression\s*\(|javascript:|image-set|src\s*\(/i.test(css) && !/url\(\s*(?!["']?\s*#)/i.test(css);
};
const INNER_PICTURE = /^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i;

export class BadPicture extends Error {
  readonly status = 400;
}

export function cleanSvg(text: string): string {
  if (text.length > MAX) throw new BadPicture("Cette image est trop lourde.");
  const bad = () => new BadPicture("Ce fichier SVG est mal formé.");
  const out: string[] = [];
  const open: string[] = [];
  /** Depth of the element being left out, with all it holds. */
  let skip = 0;
  let css: string | null = null;
  let done = false;
  let last = 0;
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(text); m; m = TOKEN.exec(text)) {
    if (m.index !== last) throw bad();
    last = TOKEN.lastIndex;
    const [all, cdata, end, tag, attrs = "", self, words] = m;
    if (all === "<") throw bad();
    if (words !== undefined || cdata !== undefined) {
      const s = cdata ?? plain(words!);
      if (!open.length) {
        if (s.replace(/^\ufeff/, "").trim()) throw bad();
      } else if (skip) continue;
      else if (css !== null) css += s;
      else out.push(safe(s));
      continue;
    }
    if (end) {
      if (open.pop() !== end) throw bad();
      if (skip) {
        if (open.length < skip) skip = 0;
        continue;
      }
      if (css !== null) {
        if (quietCss(css)) out.push(`<style>${safe(css).replace(/&gt;/g, ">")}</style>`);
        css = null;
        continue;
      }
      out.push(`</${end}>`);
      if (!open.length) done = true;
      continue;
    }
    if (!tag) continue; // a comment, a declaration
    if (done || (!open.length && tag !== "svg")) throw bad();
    if (skip || css !== null || !TAGS.has(tag)) {
      if (css !== null) throw bad();
      if (!self) {
        open.push(tag);
        skip ||= open.length;
      }
      continue;
    }
    if (tag === "style") {
      if (!self) (open.push(tag), (css = ""));
      continue;
    }
    const kept = new Map<string, string>();
    for (const [, name = "", a, b] of attrs.matchAll(ATTR)) {
      const v = plain(a ?? b ?? "");
      if (name === "href" || name === "xlink:href") {
        if (/^#[\w:.-]+$/.test(v) || (tag === "image" && INNER_PICTURE.test(v))) kept.set("href", v);
      } else if (ATTRS.has(name) && quietCss(v)) kept.set(name, v);
      else if (name === "xml:space") kept.set(name, v);
    }
    if (tag === "svg" && !open.length) size(kept);
    out.push(`<${tag}${[...kept].map(([k, v]) => ` ${k}="${safe(v)}"`).join("")}${self ? "/" : ""}>`);
    if (!self) open.push(tag);
    else if (!open.length) done = true;
  }
  if (last !== text.length || open.length || !done) throw bad();
  return out.join("");
}

/** A drawing without its frame cannot be scaled; one without a size cannot be measured by every browser. */
function size(a: Map<string, string>) {
  const n = (k: string) => (/^\s*[\d.]+(px)?\s*$/.test(a.get(k) ?? "") ? parseFloat(a.get(k)!) : 0);
  const box = (a.get("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  if (!(box.length === 4 && box.every(Number.isFinite) && box[2]! > 0 && box[3]! > 0)) {
    if (!n("width") || !n("height")) throw new BadPicture("Ce dessin n'a pas de dimensions.");
    box.splice(0, 4, 0, 0, n("width"), n("height"));
    a.set("viewBox", box.join(" "));
  }
  const [, , w = 1, h = 1] = box;
  const k = 128 / Math.max(w, h);
  a.set("width", String(Math.max(1, Math.round(w * k))));
  a.set("height", String(Math.max(1, Math.round(h * k))));
  a.set("xmlns", "http://www.w3.org/2000/svg");
}

export type PictureType = "svg" | "png" | "jpg" | "webp" | "gif" | "ico";
export const MIME: Record<PictureType, string> = { svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif", ico: "image/x-icon" };

/** What a file really is, whatever its name says; the picture ready to be kept, and its width for a height of 1. */
export function readPicture(b: Buffer): { type: PictureType; data: Buffer; ratio: number } {
  if (b.length > MAX) throw new BadPicture("Cette image est trop lourde.");
  const of = (type: PictureType, w: number, h: number) => ({ type, data: b, ratio: w > 0 && h > 0 ? w / h : 1 });
  const head = b.toString("latin1", 0, 12);
  if (head.startsWith("\x89PNG\r\n") && b.length > 24) return of("png", b.readUInt32BE(16), b.readUInt32BE(20));
  if (head.startsWith("GIF8") && b.length > 10) return of("gif", b.readUInt16LE(6), b.readUInt16LE(8));
  if (head.startsWith("RIFF") && head.endsWith("WEBP")) return b.toString("latin1", 12, 16) === "VP8X" && b.length > 30 ? of("webp", 1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)) : of("webp", 1, 1);
  if (b.length > 22 && b.readUInt32LE(0) === 0x00010000) return of("ico", b[6] || 256, b[7] || 256);
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    for (let i = 2; i + 9 < b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) {
      const m = b[i + 1]!;
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return of("jpg", b.readUInt16BE(i + 7), b.readUInt16BE(i + 5));
    }
    return of("jpg", 1, 1);
  }
  const text = b.toString("utf8");
  if (!/<svg[\s>]/i.test(text.slice(0, 20_000))) throw new BadPicture("Ce fichier n'est pas une image reconnue.");
  const svg = cleanSvg(text);
  const [, w, h] = /width="(\d+)" height="(\d+)"/.exec(svg) ?? [];
  const box = /viewBox="[^"]*?([\d.]+)[\s,]+([\d.]+)\s*"/.exec(svg);
  return { type: "svg", data: Buffer.from(svg), ratio: box ? Number(box[1]) / Number(box[2]) : Number(w) / Number(h) || 1 };
}
