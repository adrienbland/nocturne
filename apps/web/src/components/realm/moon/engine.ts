import { HEIGHT, MOON, SLOPE, VAPOUR, VERT } from "./shaders";

/**
 * One moon for the whole app: a single WebGL canvas that goes from place to place (the balcony, the
 * observatory, the door), so that her ground is carved once. `draw` cuts one picture; who holds her
 * decides when (Moon.tsx). Nothing here runs by itself.
 */
export type Vec = [number, number, number];
/** Turns the eye's axes into those of her ground, by rows. */
export type Mat = [number, number, number, number, number, number, number, number, number];

export interface Look {
  /** Pixels of the page: her centre from the middle of the canvas (y down), her radius. */
  x: number;
  y: number;
  r: number;
  rot: Mat;
  /** x right, y up, z towards us. */
  sun: Vec;
  /** Middle of the Earth's shadow, its radius, that of its veil, in moon radii; null most of the time. */
  shade: { x: number; y: number; r: number; soft: number } | null;
  /** Lines from pole to pole. */
  lines: number;
  lean: number;
  earth: number;
  halo: number;
  glow: Vec;
  ink: Vec;
  ivory: Vec;
  cloud: number;
  wind: [number, number];
  relief: number;
}

const U = ["map", "vapour", "size", "mid", "R", "dpr", "rot", "sun", "lines", "lean", "earth", "halo", "cloud", "texel", "relief", "wind", "shade", "glow", "ink", "ivory"] as const;

export class Engine {
  readonly canvas = document.createElement("canvas");
  /** Drawn by the processor: one picture, no more. */
  slow = false;
  private gl: WebGL2RenderingContext;
  private prog!: WebGLProgram;
  private at = {} as Record<(typeof U)[number], WebGLUniformLocation | null>;
  private map!: WebGLTexture;
  private vapour!: WebGLTexture;
  private wide = 2048;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private builds = 0;
  lost = false;
  /** Her ground is carved: `draw` does something. */
  ready = false;
  broken = false;
  readonly waiting = new Set<() => void>();

  constructor() {
    const ask = (strict: boolean) =>
      this.canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: strict }) as WebGL2RenderingContext | null;
    const gl = ask(true) ?? ((this.slow = true), ask(false));
    if (!gl) throw new Error("no webgl2");
    const name = gl.getExtension("WEBGL_debug_renderer_info");
    if (name && /swiftshader|llvmpipe|software/i.test(String(gl.getParameter(name.UNMASKED_RENDERER_WEBGL)))) this.slow = true;
    this.gl = gl;
    if (this.slow || innerWidth < 600) this.wide = 1024;
    this.build();
    this.canvas.addEventListener("webglcontextlost", (e) => (e.preventDefault(), (this.lost = true)));
    this.canvas.addEventListener("webglcontextrestored", () => {
      this.lost = false;
      this.w = 0;
      this.build();
    });
  }

  private program(frag: string) {
    const { gl } = this;
    const p = gl.createProgram()!;
    for (const [kind, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]] as const) {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.bindAttribLocation(p, 0, "p");
    gl.linkProgram(p);
    return p;
  }

  /** She is carved a strip a frame, so that no page waits for her. */
  private build() {
    const { gl } = this;
    const mine = ++this.builds;
    this.ready = false;
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.BLEND);
    const polite = gl.getExtension("KHR_parallel_shader_compile");
    const rest = () => new Promise<void>((go) => (document.hidden ? setTimeout(go, 30) : requestAnimationFrame(() => go())));
    const link = async (frag: string) => {
      const p = this.program(frag);
      while (polite && !gl.isContextLost() && !gl.getProgramParameter(p, 0x91b1 /* COMPLETION_STATUS_KHR */)) await rest();
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${gl.getProgramInfoLog(p)} ${gl.getAttachedShaders(p)?.map((s) => gl.getShaderInfoLog(s))}`);
      return p;
    };
    const bake = async (p: WebGLProgram, w: number, h: number, from: WebGLTexture | null, repeatY: boolean, mips: boolean, strips = 1) => {
      const t = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeatY ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mips ? gl.LINEAR : gl.NEAREST);
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.useProgram(p);
      gl.uniform2f(gl.getUniformLocation(p, "size"), w, h);
      if (from) gl.bindTexture(gl.TEXTURE_2D, from), gl.uniform1i(gl.getUniformLocation(p, "map"), 0);
      gl.viewport(0, 0, w, h);
      gl.enable(gl.SCISSOR_TEST);
      for (let i = 0; i < strips; i++) {
        gl.scissor(0, Math.floor((h * i) / strips), w, Math.ceil(h / strips) + 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.flush();
        if (strips > 1) await rest();
      }
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(f);
      gl.deleteProgram(p);
      if (mips) gl.bindTexture(gl.TEXTURE_2D, t), gl.generateMipmap(gl.TEXTURE_2D);
      return t;
    };
    const all = async () => {
      const [height, slope, vapour, moon] = [link(HEIGHT), link(SLOPE), link(VAPOUR), link(MOON)];
      const h = await bake(await height, this.wide, this.wide / 2, null, false, false, this.slow ? 32 : 20);
      this.map = await bake(await slope, this.wide, this.wide / 2, h, false, true);
      gl.deleteTexture(h);
      this.vapour = await bake(await vapour, 512, 512, null, true, true);
      this.prog = await moon;
      if (mine !== this.builds || gl.isContextLost()) return;
      for (const u of U) this.at[u] = gl.getUniformLocation(this.prog, u);
      this.ready = true;
      this.waiting.forEach((f) => f());
    };
    all().catch((e) => {
      if (import.meta.env.DEV) console.error(e);
      if (!gl.isContextLost()) this.broken = true;
    });
  }

  /** The size of the canvas on the page. Setting it clears it: draw at once after. */
  fit(w: number, h: number) {
    const dpr = this.slow ? 1 : Math.min(2, window.devicePixelRatio || 1);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    [this.w, this.h, this.dpr] = [w, h, dpr];
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
  }

  draw(k: Look) {
    const { gl, at, dpr } = this;
    if (this.lost || !this.ready || !this.w) return;
    const [W, H] = [this.canvas.width, this.canvas.height];
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.vapour);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    gl.uniform1i(at.map, 0);
    gl.uniform1i(at.vapour, 1);
    gl.uniform2f(at.size, W, H);
    gl.uniform2f(at.mid, W / 2 + k.x * dpr, H / 2 - k.y * dpr);
    gl.uniform1f(at.R, k.r * dpr);
    gl.uniform1f(at.dpr, dpr);
    gl.uniformMatrix3fv(at.rot, true, k.rot);
    gl.uniform3fv(at.sun, k.sun);
    gl.uniform1f(at.lines, k.lines);
    gl.uniform1f(at.lean, k.lean);
    gl.uniform1f(at.earth, k.earth);
    gl.uniform1f(at.halo, k.halo);
    gl.uniform1f(at.cloud, k.cloud);
    gl.uniform1f(at.texel, this.wide);
    gl.uniform1f(at.relief, k.relief);
    gl.uniform2fv(at.wind, k.wind);
    gl.uniform4f(at.shade, k.shade?.x ?? 0, k.shade?.y ?? 0, k.shade?.r ?? 0, k.shade?.soft ?? 0);
    gl.uniform3fv(at.glow, k.glow);
    gl.uniform3fv(at.ink, k.ink);
    gl.uniform3fv(at.ivory, k.ivory);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

let one: Engine | null | undefined;
/** The moon, or null where nothing can carve her. */
export function engine(): Engine | null {
  if (one === undefined)
    try {
      one = new Engine();
    } catch (e) {
      if (import.meta.env.DEV) console.warn(e);
      one = null;
    }
  return one;
}

/* ── Turns ── */

const RAD = Math.PI / 180;
export const times = (a: Mat, b: Mat): Mat => {
  const o = [] as unknown as Mat;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[c + 3]! + a[r * 3 + 2]! * b[c + 6]!;
  return o;
};
export const flip = (m: Mat): Mat => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
/** Around x (up and down), y (sideways), z (leaning), in radians. */
export const about = (axis: 0 | 1 | 2, a: number): Mat => {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return axis === 0 ? [1, 0, 0, 0, c, -s, 0, s, c] : axis === 1 ? [c, 0, s, 0, 1, 0, -s, 0, c] : [c, -s, 0, s, c, 0, 0, 0, 1];
};
export const STILL: Mat = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** Her true face: what she shows of her sides (libration), and how her pole leans (°, anticlockwise). */
export const face = (look: [number, number], roll: number): Mat => times(about(1, look[0] * RAD), times(about(0, -look[1] * RAD), about(2, -roll * RAD)));
/** Sews a turn back together after many small ones. */
export function clean(m: Mat): Mat {
  const l = Math.hypot(m[0], m[1], m[2]);
  const x: Vec = [m[0] / l, m[1] / l, m[2] / l];
  const d = x[0] * m[3] + x[1] * m[4] + x[2] * m[5];
  const y: Vec = [m[3] - d * x[0], m[4] - d * x[1], m[5] - d * x[2]];
  const k = Math.hypot(...y);
  y.forEach((_, i) => (y[i]! /= k));
  return [...x, ...y, x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
}
/** Where a place of her ground is on the disc (x right, y up, z towards us; behind when z < 0). */
export function seen(rot: Mat, lon: number, lat: number): Vec {
  const [l, b] = [lon * RAD, lat * RAD];
  const g: Vec = [Math.cos(b) * Math.sin(l), Math.sin(b), Math.cos(b) * Math.cos(l)];
  return [rot[0] * g[0] + rot[3] * g[1] + rot[6] * g[2], rot[1] * g[0] + rot[4] * g[1] + rot[7] * g[2], rot[2] * g[0] + rot[5] * g[1] + rot[8] * g[2]];
}
