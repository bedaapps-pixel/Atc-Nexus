/**
 * The picture at the door: a line that builds a transformer, drawn in three dimensions with nothing but the browser (WebGL 2).
 * A core rides in, coils jump on it, a crane lowers the tank and its lid, it turns once and rides out towards
 * whoever looks, while the next core comes in: nothing appears or goes in sight, so one round runs into the next.
 */
type V3 = readonly [number, number, number];
type M4 = Float32Array;
interface Mesh { vao: WebGLVertexArrayObject; count: number }
interface Look { mesh: Mesh; colour: V3; shine: number }
interface Thing extends Look { at: M4 }
export interface Paint { floor: string; line: string; steel: string; copper: string; green: string; deep: string; white: string; belt: string; night: boolean }

const VERTEX = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n;
uniform mat4 cam, sun, at; out vec3 wp, wn; out vec4 sp;
void main(){ vec4 w=at*vec4(p,1.); wp=w.xyz; wn=mat3(at)*n; sp=sun*w; gl_Position=cam*w; }`;
const FRAGMENT = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 wp, wn; in vec4 sp; out vec4 o;
uniform vec3 colour, eye, ray, floorc, linec; uniform float shine, ground, night, pulse; uniform sampler2DShadow shade;
float lit(vec3 n){ vec3 q=sp.xyz/sp.w*.5+.5; if(q.x<0.||q.x>1.||q.y<0.||q.y>1.) return 1.; float b=max(.0022*(1.-dot(n,ray)),.0007), s=0.;
  for(int x=-2;x<=2;x++) for(int y=-2;y<=2;y++) s+=texture(shade,vec3(q.xy+vec2(x,y)/1600.,q.z-b)); return s/25.; }
vec3 back(vec3 c){ return pow(max(c,0.),vec3(1./2.2)); }
void main(){
  vec3 n=normalize(wn), v=normalize(eye-wp); float s=lit(n);
  if(ground>.5){ vec2 g=abs(fract(wp.xz/2.-.5)-.5)/fwidth(wp.xz/2.); float l=1.-min(min(g.x,g.y),1.), r=length(wp.xz), far=smoothstep(12.,30.,r);
    vec3 c=mix(floorc,linec,l*(1.-far)); c*=mix(1.,mix(night>.5?.42:.70,1.,s),1.-far);
    float ring=smoothstep(.55,.0,abs(r-pulse*9.))*(1.-pulse)*step(.001,pulse); c+=ring*(night>.5?vec3(.05,.32,.17):vec3(-.16,-.02,-.09));
    o=vec4(back(c),1.); return; }
  float d=max(dot(n,ray),0.)*s, sky=.5+.5*n.y; vec3 h=normalize(ray+v);
  float sharp=mix(12.,90.,shine), sp2=pow(max(dot(n,h),0.),sharp)*s*mix(.10,1.1,shine), rim=pow(1.-max(dot(n,v),0.),3.);
  vec3 amb=mix(vec3(.26,.36,.31),vec3(.60,.68,.64),sky)*(night>.5?.55:1.);
  vec3 c=colour*(amb+d*(night>.5?1.15:1.02)*vec3(1.,.985,.95))+mix(vec3(1.),colour,shine*.6)*sp2+rim*(night>.5?vec3(.05,.20,.13):vec3(.10,.13,.11));
  c+=colour*shine*.35*smoothstep(.2,.9,sin(reflect(-v,n).y*5.+1.)*.5+.5);
  o=vec4(back(c),1.); }`;
const SHADOW = `#version 300 es
layout(location=0) in vec3 p; uniform mat4 sun, at; void main(){ gl_Position=sun*at*vec4(p,1.); }`;
const NOTHING = `#version 300 es
precision mediump float; void main(){}`;

/* ---------- Sums with places ---------- */
const mul = (a: M4, b: M4): M4 => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!;
  return o;
};
const move = (x: number, y: number, z: number): M4 => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
const grow = (x: number, y = x, z = x): M4 => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
const turn = (a: number): M4 => new Float32Array([Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1]);
const tip = (a: number): M4 => new Float32Array([Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const all = (...m: M4[]) => m.reduce(mul);
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const look = (eye: V3, to: V3): M4 => {
  const z = unit(minus(eye, to)), x = unit(cross([0, 1, 0], z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
};
const lens = (f: number, aspect: number, aside: number, up: number, n: number, r: number): M4 => new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, aside, up, (r + n) / (n - r), -1, 0, 0, (2 * r * n) / (n - r), 0]);
const flat = (s: number, n: number, r: number): M4 => new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, 2 / (n - r), 0, 0, 0, (r + n) / (n - r), 1]);
const linear = (hex: string): V3 => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2) as unknown as V3;

/* ---------- Time ---------- */
const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** From 0 to 1 between two moments. */
const span = (t: number, from: number, to: number) => clamp((t - from) / (to - from));
const soft = (x: number) => x * x * (3 - 2 * x);
const settle = (x: number) => (x >= 1 ? 1 : 1 - 2 ** (-9 * x) * Math.cos(x * 9.5));
const pop = (x: number) => (x <= 0 ? 0 : settle(x));
const ROUND = 13.5;
/** How fast the coils come. */
const FEED = 2.2;

/* ---------- Shapes ---------- */
/** A box with round edges: its corners are those of a ball. */
function boxShape(w: number, h: number, d: number, r: number): [number[], number[]] {
  const half: V3 = [w / 2, h / 2, d / 2], places: number[] = [], out: number[] = [], steps = 3;
  const row = (l: number) => [...Array(steps + 1).keys()].map((i) => -l + (r * i) / steps).concat([...Array(steps + 1).keys()].map((i) => l - r + (r * i) / steps));
  for (let axis = 0; axis < 3; axis++) for (const way of [-1, 1]) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3], us = row(half[u]!), vs = row(half[v]!);
    const spot = (a: number, b: number) => {
      const p = [0, 0, 0]; p[axis] = way * half[axis]!; p[u] = a; p[v] = b;
      const core = p.map((x, i) => Math.min(half[i]! - r, Math.max(r - half[i]!, x))), n = unit(minus(p as unknown as V3, core as unknown as V3));
      return [core.map((x, i) => x + n[i]! * r), n] as const;
    };
    for (let i = 0; i + 1 < us.length; i++) for (let j = 0; j + 1 < vs.length; j++) {
      const q = [spot(us[i]!, vs[j]!), spot(us[i + 1]!, vs[j]!), spot(us[i + 1]!, vs[j + 1]!), spot(us[i]!, vs[j + 1]!)];
      for (const k of way > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { places.push(...q[k]![0]); out.push(...q[k]![1]); }
    }
  }
  return [places, out];
}
/** What a lathe makes: a line of [how far out, how high], turned round. */
function turned(line: [number, number][], around = 40): [number[], number[]] {
  const places: number[] = [], out: number[] = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const [r0, y0] = line[i]!, [r1, y1] = line[i + 1]!, l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = (r0 - r1) / l;
    for (let k = 0; k < around; k++) {
      const [a, b] = [(k / around) * 2 * Math.PI, ((k + 1) / around) * 2 * Math.PI];
      for (const [r, y, g] of [[r0, y0, a], [r1, y1, a], [r1, y1, b], [r0, y0, a], [r1, y1, b], [r0, y0, b]] as const) { places.push(r * Math.sin(g), y, r * Math.cos(g)); out.push(nr * Math.sin(g), ny, nr * Math.cos(g)); }
    }
  }
  return [places, out];
}
const wound = (inner: number, outer: number, high: number, turns: number): [number, number][] => {
  const edge: [number, number][] = [[outer - 0.05, 0]];
  for (let i = 0; i < turns; i++) for (let k = 0; k <= 5; k++) edge.push([outer - 0.05 + 0.05 * Math.sin((k / 5) * Math.PI), ((i + k / 5) / turns) * high]);
  return [[inner, 0], ...edge, [inner, high], [inner, 0]];
};

/** Names under which the processor draws in place of a graphics card. A browser does not always count that as slow, and each picture then holds up the page for most of a second. */
const BY_HAND = /swiftshader|llvmpipe|softpipe|software|basic render|\bwarp\b/i;
const drawsByHand = (gl: WebGL2RenderingContext) => {
  const names = gl.getExtension("WEBGL_debug_renderer_info");
  return BY_HAND.test(String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
};

/**
 * Begins to draw on the canvas and gives back how to stop. `null` where the browser can't, or only without its graphics card.
 * `covered` is how much of the canvas lies under the way in, from the far side: the line stands in the middle of the rest.
 */
export function works(canvas: HTMLCanvasElement, paint: () => Paint, covered: () => number): (() => void) | null {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  if (drawsByHand(gl)) { gl.getExtension("WEBGL_lose_context")?.loseContext(); return null; }
  const program = (vertex: string, fragment: string) => {
    const p = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) { const s = gl.createShader(kind)!; gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "The picture at the door could not be drawn.");
    const places = new Map<string, WebGLUniformLocation | null>();
    return { p, at: (name: string) => { if (!places.has(name)) places.set(name, gl.getUniformLocation(p, name)); return places.get(name)!; } };
  };
  const [main, dark] = [program(VERTEX, FRAGMENT), program(SHADOW, NOTHING)];
  const mesh = ([places, out]: [number[], number[]]): Mesh => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    [places, out].forEach((list, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list), gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0); });
    return { vao, count: places.length / 3 };
  };
  const made = new Map<string, Mesh>();
  const box = (w: number, h: number, d: number, r = 0.06) => { const key = `${w} ${h} ${d} ${r}`; if (!made.has(key)) made.set(key, mesh(boxShape(w, h, d, Math.min(r, w / 2, h / 2, d / 2)))); return made.get(key)!; };
  const COIL = mesh(turned(wound(0.36, 0.64, 1.5, 9))), REEL = mesh(turned(wound(0.36, 0.95, 0.8, 5)));
  const ROUNDEL = mesh(turned([[2.75, 0], [2.75, 0.16], [2.66, 0.24], [0, 0.24]], 72));
  const ribs: [number, number][] = [[0.17, 0]];
  for (let i = 0; i < 5; i++) ribs.push([0.2, i * 0.16 + 0.03], [0.12, i * 0.16 + 0.11]);
  const BUSHING = mesh(turned([...ribs, [0.09, 0.86], [0.06, 0.88], [0.06, 1.08], [0, 1.1]], 20)), DRUM = mesh(turned([[0, -1.05], [0.3, -1.05], [0.36, -0.97], [0.36, 0.97], [0.3, 1.05], [0, 1.05]], 32));
  const FLOOR = mesh([[-200, 0, -200, -200, 0, 200, 200, 0, 200, -200, 0, -200, 200, 0, 200, 200, 0, -200], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]]);

  const SIZE = 2048, map = gl.createTexture(), room = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, map);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SIZE, SIZE);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, room);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0);
  gl.enable(gl.DEPTH_TEST);

  /** Everything that stands there at this moment of the round. */
  const stage = (t: number, c: Record<"steel" | "copper" | "green" | "deep" | "white" | "belt", V3>): Thing[] => {
    const things: Thing[] = [];
    const put = (m: Mesh, colour: V3, shine: number, ...at: M4[]) => things.push({ mesh: m, colour, shine, at: all(...at) });
    const belt = (from: V3, long: number, along: "x" | "z", speed: number) => {
      const place = all(move(...from), turn(along === "x" ? 0 : -Math.PI / 2));
      for (const s of [-1, 1]) { put(box(long, 0.22, 0.12, 0.05), c.green, 0.2, place, move(long / 2, 0.42, s * 0.92)); for (let i = 0.6; i < long; i += 2.4) put(box(0.14, 0.4, 0.14, 0.03), c.deep, 0.2, place, move(i, 0.2, s * 0.92)); }
      put(box(long, 0.06, 1.7, 0.02), c.belt, 0, place, move(long / 2, 0.44, 0));
      const step = 0.42;
      for (let i = ((t * speed) % step + step) % step; i < long; i += step) put(box(0.07, 0.025, 1.5, 0.01), c.steel, 0.1, place, move(i, 0.475, 0));
    };
    const TOP = 0.48;
    const core = (...at: M4[]) => {
      for (const s of [-1, 1]) put(box(3.5, 0.16, 0.3, 0.04), c.deep, 0.2, ...at, move(0, 0.08, s * 0.5));
      put(box(3.3, 0.42, 0.62, 0.03), c.steel, 0.55, ...at, move(0, 0.37, 0));
      for (const x of [-1.32, 0, 1.32]) put(box(0.46, 1.62, 0.56, 0.03), c.steel, 0.55, ...at, move(x, 1.36, 0));
    };
    const tank = (...at: M4[]) => {
      put(box(4.2, 2.3, 1.75, 0.12), c.green, 0.35, ...at, move(0, 1.25, 0));
      put(box(4.34, 0.14, 1.9, 0.05), c.deep, 0.3, ...at, move(0, 2.36, 0));
      for (const s of [-1, 1]) for (let i = 0; i < 9; i++) put(box(0.1, 1.7, 0.42, 0.04), i % 9 === 0 ? c.deep : c.green, 0.35, ...at, move(-1.6 + i * 0.4, 1.2, s * 1.06));
    };
    const lid = (up: (i: number) => number, ...at: M4[]) => {
      put(box(4.34, 0.16, 1.9, 0.05), c.green, 0.4, ...at, move(0, 0.08, 0));
      for (const [i, x] of [-1.25, 0, 1.25].entries()) { const g = up(i); if (g > 0.01) { put(BUSHING, c.white, 0.7, ...at, move(x, 0.16, 0.38), grow(1.15 * g)); } }
      put(DRUM, c.green, 0.45, ...at, move(0, 0.78, -0.55), tip(Math.PI / 2));
      for (const x of [-0.7, 0.7]) put(box(0.12, 0.5, 0.2, 0.03), c.deep, 0.3, ...at, move(x, 0.36, -0.55));
    };
    // The line, the turning plate, the store
    belt([-17, 0, 0], 14.2, "x", 1.6); belt([2.8, 0, 0], 25, "x", 1.6); belt([0, 0, -13], 10.2, "z", FEED);
    // What comes in comes out of a machine
    const machine = (long: number, high: number, wide: number, ...at: M4[]) => {
      put(box(long, high, wide, 0.14), c.green, 0.35, ...at, move(0, high / 2, 0)); put(box(long * 0.7, 0.5, wide * 0.7, 0.1), c.deep, 0.3, ...at, move(0, high + 0.2, 0));
      put(box(0.06, high - 0.75, wide - 0.5, 0.03), c.deep, 0, ...at, move(long / 2 + 0.01, (high - 0.75) / 2 + 0.4, 0));
    };
    machine(4.6, 3.7, 2.7, move(-19, 0, 0)); machine(2.6, 2.7, 2.5, move(0, 0, -13.2), turn(-Math.PI / 2));
    const spin = turn(soft(span(t, 9.3, 10.8)) * 2 * Math.PI);
    put(ROUNDEL, c.white, 0.25, move(0, 0.2, 0), spin); put(box(3.4, 0.2, 3.4, 0.05), c.deep, 0.1, move(0, 0.1, 0));
    // The one that is done rides on into the next round, and the next core sets out before this one ends
    const gone = (t < 5 ? t + ROUND : t) - 10.9, away = gone <= 0 ? 0 : gone < 1.4 ? 2 * gone * gone : 3.92 + 5.6 * (gone - 1.4);
    const comes = (from: number) => -19 * (1 - span(from, -1.6, 1.7)) ** 2;
    const closed = t > 5.9, work = all(move(closed ? away : comes(t), TOP, 0), spin);
    if (t > ROUND - 1.6) core(move(comes(t - ROUND), TOP, 0));
    if (t < 5 && away < 24) { tank(move(away, TOP, 0)); lid(() => 1, move(away, TOP + 2.43, 0)); }
    // What is built now
    if (!closed) core(work);
    const early = t > 9 ? t - ROUND : t;
    if (early < 5.9) {
      for (const [i, x] of [1.32, 0, -1.32].entries()) {
        const t = early, from = 1.3 + i * 0.62, k = span(t, from, from + 0.85), land = span(t, from + 0.85, from + 1.35), squash = land > 0 && land < 1 ? 1 - 0.16 * Math.sin(land * Math.PI) : 1;
        const wait = -3.4 - Math.max(0, (from - t) * FEED);
        if (wait < -13) continue;
        const [px, py, pz] = k <= 0 ? [0, TOP, wait] : [x * soft(k), TOP + 0.12 + 0.35 * k + 3.3 * Math.sin(k * Math.PI), -3.4 * (1 - soft(k))];
        put(COIL, c.copper, 0.95, move(px, k >= 1 ? TOP + 0.5 : py, pz), turn(k * 5), grow(2 - squash, squash, 2 - squash));
      }
      const y = span(t, 3.3, 4.1), sit = settle(y);
      if (y > 0) put(box(3.3, 0.42, 0.62, 0.03), c.steel, 0.55, work, move(0, 2.38 + 4.5 * (1 - sit) * (1 - y), 0), grow(Math.min(1, y * 5)));
    }
    // The crane: it takes the tank, then the lid
    const Z = 6.4, HIGH = 6.7;
    for (const x of [-3.1, 3.1]) { for (const z of [-2.7, 8.6]) { put(box(0.32, 7, 0.32, 0.05), c.white, 0.3, move(x, 3.5, z)); put(box(0.8, 0.14, 0.8, 0.04), c.deep, 0.2, move(x, 0.07, z)); } put(box(0.34, 0.42, 11.7, 0.06), c.white, 0.3, move(x, 7.1, 2.95)); }
    const trolley = Z * (1 - soft(span(t, 3.7, 4.7)) + soft(span(t, 6.1, 7)) - soft(span(t, 7.6, 8.4)) + soft(span(t, 9.6, 10.8)));
    const drop = (from: number, down: number, up: number, low: number, end: number) => (HIGH - end) * soft(span(t, from, down)) - (HIGH - end) * soft(span(t, up, low));
    const hook = HIGH - (HIGH - 3.1) * (1 - soft(span(t, 2.7, 3.6))) - drop(4.7, 5.6, 5.9, 6.4, TOP + 2.45 + 0.35) - drop(6.6, 7, 7, 7.5, 1.4) - drop(8.4, 9, 9.1, 9.7, TOP + 2.43 + 1.2) - (HIGH - 3.1) * soft(span(t, 11.4, 12.6));
    put(box(6.7, 0.4, 0.6, 0.08), c.green, 0.3, move(0, 7.5, trolley)); put(box(1.3, 0.5, 1, 0.1), c.deep, 0.4, move(0, 7.35, trolley));
    for (const x of [-1.5, 1.5]) put(box(0.045, 7.1 - hook, 0.045, 0.01), c.deep, 0.4, move(x, (7.1 + hook) / 2, trolley));
    put(box(3.4, 0.16, 0.24, 0.05), c.copper, 0.5, move(0, hook, trolley));
    // A tank and a lid wait on their place; a new one stands up when the last has gone
    put(box(5.2, 0.3, 3, 0.08), c.white, 0.2, move(0, 0.15, Z));
    const lifted = t > 2.7;
    if (!closed) tank(lifted ? move(0, Math.min(hook - 2.8, 9), trolley) : move(0, 0.3, Z), grow(1));
    else if (t < 6.3) tank(work);
    if (closed && t >= 6.3) tank(work);
    const next = pop(span(t, 9.9, 10.9));
    if (next > 0.01) tank(move(0, 0.3, Z), grow(1, next, 1));
    const lidUp = pop(span(t, 5, 5.8));
    if (t > 5 && t < 9.05) lid(() => 1, t < 7 ? move(0, 0.3, Z) : move(0, hook - 1.2, trolley), grow(1, lidUp, 1));
    else if (t >= 9.05) lid(() => 1, work, move(0, 2.43, 0));
    // The store round the line
    for (const [x, z] of [[-8.4, -6.2], [-12.2, -6.2]] as const) { put(box(3.3, 0.3, 3.3, 0.08), c.white, 0.2, move(x, 0.15, z)); for (let i = 0; i < (x < -10 ? 5 : 8); i++) put(box(2.8, 0.17, 2.7, 0.03), c.steel, 0.6, move(x + (i % 2) * 0.07, 0.4 + i * 0.21, z), turn((i % 3) * 0.02)); }
    for (const [x, z] of [[5.6, -6.2], [9.4, -6.2]] as const) { put(box(3.3, 0.3, 3.3, 0.08), c.white, 0.2, move(x, 0.15, z)); for (const [dx, dz, up] of [[-0.75, -0.7, 2], [0.75, -0.7, x > 6 ? 1 : 3], [-0.75, 0.8, 1], [0.75, 0.8, 2]] as const) for (let i = 0; i < up; i++) put(REEL, c.copper, 0.95, move(x + dx, 0.3 + i * 0.83, z + dz), grow(0.74, 1, 0.74)); }
    for (const x of [9.2, 14.4]) { put(box(5.2, 0.3, 3, 0.08), c.white, 0.2, move(x, 0.15, 6.4)); tank(move(x, 0.3, 6.4)); lid(() => 1, move(x, 2.73, 6.4)); }
    return things;
  };

  const sunward: V3 = unit([0.35, 1, 0.62]), pointer = { x: 0, y: 0, now: [0, 0] as [number, number] };
  const follow = (e: PointerEvent) => { pointer.x = (e.clientX / innerWidth) * 2 - 1; pointer.y = (e.clientY / innerHeight) * 2 - 1; };
  addEventListener("pointermove", follow, { passive: true });
  const calm = matchMedia("(prefers-reduced-motion: reduce)"), HELD = 9.2;
  let [frame, last, at, slow, fine, count, many, heavy, tired, held, seen, p] = [0, 0, 0.6, 16, 1, 0, 0, 0, false, false, "", paint()];
  // A page that nobody saw was stopped by the browser: that says nothing of how fast this computer is
  const back = () => { last = 0; };
  document.addEventListener("visibilitychange", back);
  const draw = (s: number) => {
    const t = s % ROUND, c = { steel: linear(p.steel), copper: linear(p.copper), green: linear(p.green), deep: linear(p.deep), white: linear(p.white), belt: linear(p.belt) };
    const sharp = Math.min(devicePixelRatio || 1, 2) * fine, [w, h] = [Math.round(canvas.clientWidth * sharp), Math.round(canvas.clientHeight * sharp)];
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    pointer.now[0] += (pointer.x - pointer.now[0]) * 0.05; pointer.now[1] += (pointer.y - pointer.now[1]) * 0.05;
    const free = 1 - covered(), aspect = w / h, sway = (s / ROUND) * 2 * Math.PI, round = 0.78 + Math.sin(sway) * 0.12 - pointer.now[0] * 0.16, tilt = 0.56 + Math.cos(sway) * 0.035 - pointer.now[1] * 0.07, far = Math.max(37, (3.6 * 9.6) / (aspect * free));
    const to: V3 = [0.4, 2, 1], eye: V3 = [to[0] + Math.sin(round) * Math.cos(tilt) * far, to[1] + Math.sin(tilt) * far, to[2] + Math.cos(round) * Math.cos(tilt) * far];
    // Seen as in a mirror: what is done rides out in front, and not behind the way in
    const cam = mul(mul(lens(3.6, aspect, 1 - free, 0, 5, 260), grow(-1, 1, 1)), look(eye, to)), sun = mul(flat(17, 1, 70), look([sunward[0] * 36, sunward[1] * 36, sunward[2] * 36], [0, 0, 0])), things = stage(t, c);
    gl.bindFramebuffer(gl.FRAMEBUFFER, room); gl.viewport(0, 0, SIZE, SIZE); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(dark.p); gl.uniformMatrix4fv(dark.at("sun"), false, sun);
    for (const x of things) { gl.uniformMatrix4fv(dark.at("at"), false, x.at); gl.bindVertexArray(x.mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, x.mesh.count); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clearColor(...(linear(p.floor).map((x) => x ** (1 / 2.2)) as unknown as V3), 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(main.p);
    gl.uniformMatrix4fv(main.at("cam"), false, cam); gl.uniformMatrix4fv(main.at("sun"), false, sun);
    gl.uniform3fv(main.at("eye"), eye); gl.uniform3fv(main.at("ray"), sunward); gl.uniform3fv(main.at("floorc"), linear(p.floor)); gl.uniform3fv(main.at("linec"), linear(p.line));
    gl.uniform1f(main.at("night"), p.night ? 1 : 0); gl.uniform1f(main.at("pulse"), span(t, 9.1, 10.9) % 1);
    const show = (x: Thing, ground: number) => { gl.uniformMatrix4fv(main.at("at"), false, x.at); gl.uniform3fv(main.at("colour"), x.colour); gl.uniform1f(main.at("shine"), x.shine); gl.uniform1f(main.at("ground"), ground); gl.bindVertexArray(x.mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, x.mesh.count); };
    show({ mesh: FLOOR, colour: [1, 1, 1], shine: 0, at: grow(1) }, 1);
    for (const x of things) show(x, 0);
  };
  const again = (now: number) => {
    const took = last ? now - last : 16, still = calm.matches || held;
    last = now;
    // Its own clock: after a stop of the page or of the computer it goes on where it stood, and does not jump
    if (!still) at += Math.min(took, 100) / 1000;
    count++;
    if (many++ % 20 === 0) p = paint();
    // A computer that can't keep up gets fewer points, and at last a picture that stands still.
    // Thirty in a second are enough: so many a phone draws that saves its battery.
    if (!still) slow = slow * 0.9 + Math.min(took, 1000) * 0.1;
    // Where three pictures one after the other take a quarter of a second each, nobody can type any more: it stands still at once.
    heavy = !still && took > 250 ? heavy + 1 : 0;
    if (heavy > 2) { held = true; at = HELD; }
    if (!still && !held && count > 12 && slow > 45) { fine *= 0.7; if (fine < 0.4) { tired = true; fine = 0.5; if (slow > 150) { held = true; at = HELD; } } slow = 16; count = 0; }
    if (tired && at % ROUND > HELD && at % ROUND < HELD + 1) held = true;
    if (held) fine = 1;
    const how = still ? `${canvas.clientWidth} ${canvas.clientHeight} ${p.floor}` : "";
    if (!still || how !== seen) draw(held ? at : still ? HELD : at);
    seen = how;
    frame = requestAnimationFrame(again);
  };
  frame = requestAnimationFrame(again);
  return () => { cancelAnimationFrame(frame); removeEventListener("pointermove", follow); document.removeEventListener("visibilitychange", back); gl.getExtension("WEBGL_lose_context")?.loseContext(); };
}
