import { CRATERS, SEAS } from "./ground";

/** The three plates of the moon: her height, her slopes, then the engraving one sees. WebGL 2. */
export const VERT = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;

const f = (n: number) => (Number.isInteger(n) ? `${n}.` : String(n));
const list = (rows: readonly (readonly number[])[]) => rows.map((r) => `vec4(${r.map(f).join(",")})`).join(",");

const HASH = `
vec3 h3(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float h1(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }`;

/** Height on two bytes, how bright the ground is, how much of a sea it is. */
export const HEIGHT = `#version 300 es
precision highp float; precision highp int;
uniform vec2 size; out vec4 o;
const vec4 SEA[${SEAS.length}] = vec4[](${list(SEAS)});
const vec4 PIT[${CRATERS.length}] = vec4[](${list(CRATERS)});
${HASH}
vec3 on(vec2 ll){ ll = radians(ll); return vec3(cos(ll.y)*sin(ll.x), sin(ll.y), cos(ll.y)*cos(ll.x)); }
/* A bowl with a floor, its rim, and what it threw around. */
float pit(float d, float flat_){ float bowl = mix(-1., -.8 + d*d*.0, 1.) ;
  float inside = mix(-.85, .55, smoothstep(flat_, 1., d));
  float outside = .55 * exp(-(d - 1.) * 4.2);
  return d < 1. ? inside : outside; }
float pits(vec3 p, float s, float keep, float seed){ vec3 q = p * s + seed; vec3 c = floor(q); float h = 0.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 g = c + vec3(x, y, z); vec3 r = h3(g); if (h1(g + 5.7) > keep) continue;
    float R = .22 + .36 * r.x * r.y; float d = length(q - g - .15 - .7 * r) / R;
    if (d < 2.4) h += pit(d, .35) * R * (.6 + .6 * r.z); }
  return h / s; }
void main(){
  vec2 uv = gl_FragCoord.xy / size; vec3 p = on(vec2((uv.x - .5) * 360., (uv.y - .5) * 180.));
  float w1 = fbm(p * 3.1), w2 = fbm(p * 9. + 4.), w3 = fbm(p * 27. + 9.);
  float sea = 0., dark = 0.;
  for (int i = 0; i < ${SEAS.length}; i++) { vec3 c = on(SEA[i].xy); float d = degrees(acos(clamp(dot(p, c), -1., 1.))) / SEA[i].z;
    d += (w1 - .5) * 1.1 + (w2 - .5) * .8 + (w3 - .5) * .35; float k = 1. - smoothstep(.66, 1.1, d);
    sea = max(sea, k * min(1., SEA[i].w * 1.9)); dark = max(dark, k * SEA[i].w); }
  float land = 1. - sea;
  float h = (w1 - .5) * .10 * (.35 + land) + (w2 - .5) * .03 * (.4 + land) - sea * .035;
  float a = .80 - dark * (.62 + (w2 - .35) * .7) + (w2 - .5) * .24 + (w1 - .5) * .24 + (w3 - .5) * .12;
  h += pits(p, 5., .34, 11.) * .55 * (.08 + land) + pits(p, 11., .46, 3.) * .75 * (.10 + land) + pits(p, 23., .5, 31.) * .9 * (.2 + land * .8) + pits(p, 47., .5, 71.) * .8 * (.3 + land * .7);
  for (int i = 0; i < ${CRATERS.length}; i++) { vec4 c = PIT[i]; vec3 n = on(c.xy); float R = radians(c.z);
    float ang = acos(clamp(dot(p, n), -1., 1.)); float d = ang / R;
    if (d < 3.4) { float big = smoothstep(1., 4., c.z);
      float worn = d + (w2 - .5) * .16; h *= mix(.25 + .75 * smoothstep(.8, 1.7, d), 1., .25);
      h += pit(worn, mix(.42, .72, big)) * R * mix(.42, .16, big);
      if (big < .9) h += .16 * R * exp(-d * d * 60.);
      if (c.w == 1.) a -= .5 * (1. - smoothstep(.7, .95, worn)); }
    if (c.w > 1.) { float far = radians(c.w * 6.);
      vec3 e = normalize(cross(vec3(0,1,0), n)), t = cross(n, e); float th = atan(dot(p, t), dot(p, e));
      float k = ang / far;
      float ray = pow(noise(vec3(cos(th) * 6.3, sin(th) * 6.3, c.x)), 3.) * 5.2 * (.45 + 1.1 * noise(p * 30.));
      ray *= smoothstep(1., .1, k) * smoothstep(.6, 1.5, d);
      a += (.36 + .16 * dark) * clamp(ray, 0., 1.3) + .3 * exp(-max(0., d - 1.) * 1.5) * step(.3, d); } }
  h = clamp(h * 2.4 + .5, 0., .9999);
  float H = floor(h * 65535.); o = vec4(floor(H / 256.) / 255., mod(H, 256.) / 255., clamp(a, .05, 1.), sea);
}`;

/** Slope east, slope north, height, brightness. */
export const SLOPE = `#version 300 es
precision highp float; uniform sampler2D map; uniform vec2 size; out vec4 o;
float H(ivec2 i){ ivec2 s = ivec2(size); i.x = (i.x + s.x) % s.x; i.y = clamp(i.y, 0, s.y - 1); vec4 t = texelFetch(map, i, 0); return (t.r * 65280. + t.g * 255.) / 65535. / 2.4; }
void main(){ ivec2 i = ivec2(gl_FragCoord.xy); vec4 t = texelFetch(map, i, 0);
  float lat = (gl_FragCoord.y / size.y - .5) * 3.14159265; float dx = 6.2831853 / size.x;
  float c = max(cos(lat), .12);
  vec2 g = vec2((H(i + ivec2(1,0)) - H(i - ivec2(1,0))) / c, H(i + ivec2(0,1)) - H(i - ivec2(0,1))) / (2. * dx);
  o = vec4(clamp(g * .5 + .5, 0., 1.), H(i) * 2.4, t.b); }`;

/** Clouds that can go on for ever: a sheet of noise whose edges meet. */
export const VAPOUR = `#version 300 es
precision highp float; uniform vec2 size; out vec4 o; ${HASH}
float tile(vec2 p, float n, float s){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  #define V(a) h1(vec3(mod(i + a, n), s))
  return mix(mix(V(vec2(0,0)),V(vec2(1,0)),f.x),mix(V(vec2(0,1)),V(vec2(1,1)),f.x),f.y); }
void main(){ vec2 u = gl_FragCoord.xy / size; vec4 r = vec4(0.);
  for (int k = 0; k < 4; k++) { float a = .5, n = k == 3 ? 16. : 4.; for (int i = 0; i < 6; i++) { r[k] += a * tile(u * n, n, float(k * 9 + i)); n *= 2.; a *= .52; } }
  o = clamp((r - .2) / .62, 0., 1.); }`;

export const MOON = `#version 300 es
precision highp float;
uniform sampler2D map, vapour; out vec4 o;
uniform vec2 size, mid; uniform float R, dpr;     // pixels
uniform mat3 rot; uniform vec3 sun;               // rot: from the eye to her ground
uniform float lines, lean, earth, halo, cloud, texel, relief;
uniform vec2 wind; uniform vec4 shade; uniform vec3 glow; uniform vec3 ink, ivory;
const float PI = 3.14159265;
float burin(float u, float w){ float d = abs(fract(u) - .5) * 2.; float a = fwidth(u) * 1.5; return mix(1. - smoothstep(w - a, w + a, d), w, smoothstep(.75, 1.5, a)); }
void main(){
  vec2 px = gl_FragCoord.xy - mid; vec2 q = px / R; float r = length(q);
  vec3 col = vec3(0.); float al = 0.;
  float disc = 1. - smoothstep(-1., .4, (r - 1.) * R);
  if (disc > 0.) {
    float z = sqrt(max(0., 1. - r * r)); vec3 n = vec3(q, z);
    vec3 g = rot * n; vec2 uv = vec2(atan(g.x, g.z) / (2. * PI) + .5, asin(clamp(g.y, -1., 1.)) / PI + .5);
    float lod = log2(max(1., texel / (6.2831853 * R) / max(z, .18)));
    vec4 m = textureLod(map, uv, lod);
    vec2 sl = (m.rg - .5) * 2.; float pole = smoothstep(.995, .93, abs(g.y));
    vec3 e = normalize(vec3(g.z, 0., -g.x) + 1e-5), t = cross(g, e);
    vec3 N = normalize(g - relief * pole * (sl.x * e + sl.y * t)); N = N * rot;    // back to the eye
    // Lit from the front she would be flat: a side light keeps her round.
    vec3 S = sun, side = normalize(vec3(-.55, .6, .35)); float front = smoothstep(.45, 1., sun.z);
    float mu = max(z, .08), l0 = dot(n, S), l = max(0., mix(l0, dot(N, S), .9));
    float edge = smoothstep(-.06, .1, l0);
    float I = clamp(1.6 * l / (l + mu * .62 + .04), 0., 1.2) * edge;
    I *= 1. + front * (1.05 * (dot(N, side) - dot(n, side)) - .16 * (1. - smoothstep(-.9, .5, dot(n, side))));
    float tone = m.a * I * (1. - .34 * pow(1. - z, 2.2));
    tone = clamp(tone, 0., 1.); tone = mix(tone, tone * tone * (3. - 2. * tone), .55);
    float dim = 1.; vec3 line = mix(ivory * vec3(.84, .86, .9), ivory, smoothstep(.2, .75, m.a));
    // The other half, in the light of the Earth.
    float ash = earth * (1. - edge) * (.35 + .65 * m.a) * (.55 + .45 * z);
    line = mix(line, vec3(.55, .58, .66), smoothstep(.05, .0, tone) * step(.001, ash)); tone = max(tone, ash * .34);
    // The shadow of the Earth.
    if (shade.z > 0.) { float d = length(q - shade.xy); float in_ = 1. - smoothstep(shade.z - .10, shade.z + .05, d);
      float deep = clamp(1. - d / shade.z, 0., 1.);
      vec3 blood = mix(vec3(.98, .42, .30), vec3(.80, .10, .17), smoothstep(.0, .42, deep));
      line = mix(line, blood, in_); tone *= mix(1., mix(.86, .60, smoothstep(0., .8, deep)), in_);
      tone *= 1. - .35 * (1. - in_) * (1. - smoothstep(shade.z, shade.w, d)); }
    // Cut: parallels that swell with the light and bend over the ground, crossed where it falls.
    vec2 k = mat2(cos(lean), -sin(lean), sin(lean), cos(lean)) * q;
    float u = (k.y - .17 * z * (1. + k.y)) * lines * .5 + (m.b - .5) * 2.8;
    float ivo = burin(u, .035 + .93 * tone);
    float half_ = smoothstep(.66, .3, tone) * smoothstep(.03, .16, tone);
    float x2 = dot(n, normalize(vec3(.80, .52, .1))) * lines * .5 + (m.b - .5) * 1.4;
    ivo *= 1. - half_ * .8 * burin(x2, .34 * (1. - tone));
    col = mix(ink, line, ivo); al = disc; col *= al;
    // A thread of light on her edge, on the side of the sun.
    float rim = smoothstep(2.2 * dpr, 0., abs((1. - r) * R - 1.1 * dpr)) * smoothstep(-.1, .45, dot(normalize(vec3(q, .0)), S)) ;
    col = mix(col, line * al, rim * .75);
  }
  // Light around her.
  float out_ = max(0., r - 1.);
  float near = exp(-out_ * 3.1), wide = exp(-out_ * 1.35);
  vec2 b2 = min(gl_FragCoord.xy, size - gl_FragCoord.xy) / R; float reach = smoothstep(0., .5, b2.x) * smoothstep(0., .5, b2.y);
  float side_ = mix(1., .3 + .7 * smoothstep(-1., .7, dot(q, sun.xy) / max(r, .01) / max(length(sun.xy), .01)), smoothstep(.75, .1, sun.z));
  float gl = halo * side_ * (.34 * near * near + .17 * wide) * reach;
  col += glow * gl * (1. - al); al = max(al, gl * .7 * (1. - al) + al);
  // Clouds: dark where they are thick, bright where they are thin in front of her.
  if (cloud > 0.) {
    vec2 c = q * vec2(.105, .2) + wind;
    float a = texture(vapour, c).r, b = texture(vapour, c * 2.1 + vec2(.37, .11) + wind * .6).g, d = texture(vapour, c * 5.3 + wind * 1.3).b;
    float v = a * .62 + b * .28 + d * .14 - .02;
    float bank = smoothstep(1.35, .1, abs(q.y + .18 + .5 * (a - .5)));
    float th = smoothstep(.50, .78, v * (.72 + .42 * bank)) * cloud;
    float light = exp(-out_ * 1.7) * halo;
    // Strokes, never a wash: ink over her, her own light on the wisps around.
    float u = px.y / (3.4 * dpr) + (a + b) * 9. - 4.;
    float black = burin(u, clamp(th * 1.25, 0., .93)) * smoothstep(.02, .12, th);
    vec3 veil = mix(ink, ivory * .5, .1 + .25 * exp(-th * 4.));
    float over = black * disc;
    col = mix(col, veil, over);
    float thin = exp(-th * 2.2) * smoothstep(.0, .25, th);
    float white = burin(u + .5, clamp(1.1 * thin * light, 0., .9)) * reach * (1. - disc) * smoothstep(.03, .3, th);
    float under = th * .5 * reach * (1. - disc) * smoothstep(.05, .5, light);
    col = mix(col, ink * 1.1, under); al = mix(al, 1., under);
    float wa = white * clamp(.2 + light, 0., .95);
    col = mix(col, mix(ivory, glow, .4) * (.45 + .55 * light), wa); al = mix(al, 1., wa);
  }
  o = vec4(col, al);
}`;
