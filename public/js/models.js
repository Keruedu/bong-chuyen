// Nhân vật và bóng 3D, dựng hoàn toàn bằng code
import * as T from '/lib/three.module.js';
import { SKINS, HAIR_COLORS } from '/shared/look.js';

export const INK = '#23304a';
export const TEAM = [
  { name: 'Đội Cam', main: '#f2622e', dark: '#b8401a', light: '#ffb48f' },
  { name: 'Đội Xanh', main: '#2f6fd6', dark: '#1c479a', light: '#a9c9ff' },
];

const ramp = new T.DataTexture(new Uint8Array([150, 215, 255]), 3, 1, T.RedFormat);
ramp.minFilter = ramp.magFilter = T.NearestFilter; ramp.needsUpdate = true;
export const toon = new T.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
export function outline(thick, color = INK) {
  const m = new T.MeshBasicMaterial({ color, side: T.BackSide });
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${thick.toFixed(4)};`); };
  m.customProgramCacheKey = () => 'ol' + thick;
  return m;
}
const ink = outline(0.022);

// Một mảnh: hình khối + màu + vị trí
export function part(geo, color, p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0]) {
  const g = geo.clone();
  g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(...p), new T.Quaternion().setFromEuler(new T.Euler(...r)), new T.Vector3(...(Array.isArray(s) ? s : [s, s, s]))));
  const c = new T.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new T.BufferAttribute(a, 3));
  return g;
}
// Gộp nhiều mảnh thành một lưới cho nhẹ máy
export function merge(parts) {
  const out = new T.BufferGeometry(), idx = []; let base = 0;
  for (const g of parts) {
    const n = g.attributes.position.count;
    if (g.index) for (const i of g.index.array) idx.push(i + base); else for (let i = 0; i < n; i++) idx.push(i + base);
    base += n;
  }
  for (const k of ['position', 'normal', 'color']) {
    const a = new Float32Array(base * 3); let o = 0;
    for (const g of parts) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
    out.setAttribute(k, new T.BufferAttribute(a, 3));
  }
  out.setIndex(idx); return out;
}
export function solid(parts, line = ink, shadow = true) {
  const g = merge(parts), m = new T.Mesh(g, toon); m.castShadow = shadow;
  if (line) m.add(new T.Mesh(g, line));
  return m;
}

const ball = new T.SphereGeometry(1, 16, 11), lowBall = new T.SphereGeometry(1, 8, 6), cap = new T.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
const cone = new T.ConeGeometry(1, 1, 18), spike = new T.ConeGeometry(1, 1, 8), box = new T.BoxGeometry(1, 1, 1);

// main: dính vào đầu, tail: phần đung đưa (tóc dài, búi, dây băng đô)
function headParts(look, team, tm) {
  const skin = SKINS[look.skin], hair = HAIR_COLORS[look.hairColor], P = [], tail = [];
  P.push(part(ball, skin, [0, 0, 0], [0.37, 0.345, 0.35]));
  for (const x of [-0.365, 0.365]) P.push(part(lowBall, skin, [x, -0.02, 0], [0.06, 0.085, 0.065]));
  const covered = look.hat === 1 || look.hat === 2, style = covered ? (look.hair === 4 || look.hair === 2 ? 0 : look.hair) : look.hair;
  if (style !== 5) P.push(part(cap, hair, [0, 0.02, -0.025], [0.395, 0.375, 0.385], [-0.42, 0, 0]));
  if (style === 1) { P.push(part(ball, hair, [0, -0.06, -0.17], [0.34, 0.3, 0.22])); tail.push(part(ball, hair, [0, -0.24, -0.27], [0.3, 0.34, 0.15]), part(lowBall, hair, [0, -0.5, -0.28], [0.19, 0.16, 0.1])); }
  if (style === 2) { P.push(part(new T.TorusGeometry(0.085, 0.03, 6, 14), tm.main, [0, 0.33, -0.24], 1, [-0.75, 0, 0])); tail.push(part(ball, hair, [0, 0.42, -0.3], 0.155), part(lowBall, hair, [0, 0.3, -0.44], [0.09, 0.15, 0.08], [0.5, 0, 0])); }
  if (style === 3) for (const [x, y, z, r] of [[-0.3, 0.14, 0, 0.16], [0.3, 0.14, 0, 0.16], [-0.2, 0.32, 0.06, 0.17], [0.2, 0.32, 0.06, 0.17], [0, 0.38, -0.05, 0.19], [-0.24, 0.16, -0.22, 0.18], [0.24, 0.16, -0.22, 0.18], [0, 0.1, -0.32, 0.18]]) if (!covered || y < 0.2) P.push(part(lowBall, hair, [x, covered ? y - 0.13 : y, z], covered ? r * 0.9 : r)); // đội nón thì chỉ còn lọn tóc dưới vành
  if (style === 4) for (const [x, z, rx, rz] of [[0, 0.14, 0.45, 0], [-0.17, 0.06, 0.2, 0.5], [0.17, 0.06, 0.2, -0.5], [0, -0.08, -0.15, 0], [-0.18, -0.16, -0.5, 0.45], [0.18, -0.16, -0.5, -0.45], [0, -0.26, -0.9, 0]]) P.push(part(spike, hair, [x, 0.4 - Math.abs(x) * 0.5 - (z < -0.1 ? 0.08 : 0), z], [0.12, 0.27, 0.12], [rx, 0, rz]));
  if (look.hat === 1) P.push(part(cone, '#f0d79a', [0, 0.36, 0], [0.62, 0.36, 0.62]));
  if (look.hat === 2) P.push(part(cap, tm.main, [0, 0.06, -0.01], [0.415, 0.38, 0.405], [-0.12, 0, 0]), part(ball, tm.dark, [0, 0.13, 0.42], [0.25, 0.028, 0.22], [0.1, 0, 0]));
  if (look.hat === 3) P.push(part(new T.TorusGeometry(0.375, 0.04, 8, 28), '#ffffff', [0, 0.13, 0], [1, 0.97, 1.5], [Math.PI / 2 - 0.15, 0, 0]));
  if (look.hat === 3) for (const k of [-1, 1]) tail.push(part(box, '#ffffff', [k * 0.06, 0, -0.44], [0.07, 0.24, 0.02], [0.35, 0, k * 0.3]));
  return { main: P, tail };
}
function faceParts(look, mood) { // không viền, dán sát mặt
  const P = [];
  if (look.face === 2) P.push(part(box, '#1d2333', [-0.13, 0.03, 0.335], [0.19, 0.12, 0.05]), part(box, '#1d2333', [0.13, 0.03, 0.335], [0.19, 0.12, 0.05]), part(box, '#1d2333', [0, 0.06, 0.345], [0.12, 0.03, 0.03]));
  else for (const x of [-0.125, 0.125]) {
    if (mood === 'blink') P.push(part(box, INK, [x, 0.015, 0.338], [0.1, 0.022, 0.03]));
    else if (mood === 'sad') P.push(part(box, INK, [x, 0.01, 0.325], [0.1, 0.024, 0.03], [0, 0, 0.7]), part(box, INK, [x, 0.01, 0.325], [0.1, 0.024, 0.03], [0, 0, -0.7]));
    else P.push(part(lowBall, INK, [x, 0.02, 0.315], [0.043, mood === 'mad' ? 0.045 : 0.062, 0.035]), part(lowBall, '#ffffff', [x + 0.015, 0.045, 0.343], [0.015, 0.018, 0.012]));
  }
  if (mood === 'mad') for (const k of [-1, 1]) P.push(part(box, INK, [k * 0.125, 0.105, 0.325], [0.12, 0.026, 0.03], [0, 0, k * 0.35]));
  if (look.face === 1) { for (const x of [-0.13, 0.13]) P.push(part(new T.TorusGeometry(0.09, 0.013, 6, 20), INK, [x, 0.02, 0.345])); P.push(part(box, INK, [0, 0.03, 0.355], [0.09, 0.02, 0.02])); }
  if (look.face === 3) for (const x of [-0.21, 0.21]) P.push(part(lowBall, '#ff8a7a', [x, -0.075, 0.27], [0.055, 0.035, 0.03]));
  if (mood === 'open' || mood === 'mad') P.push(part(ball, '#8c2f35', [0, -0.13, 0.305], [0.065, mood === 'mad' ? 0.045 : 0.065, 0.035]));
  else P.push(part(new T.TorusGeometry(0.07, 0.014, 6, 14, Math.PI * 0.8), INK, [0, mood === 'sad' ? -0.17 : -0.09, 0.322], [1, 1, 1], [0, 0, mood === 'sad' ? Math.PI * 0.1 : -Math.PI * 0.9]));
  return P;
}

// ---------- Nhân vật có xương: cả người là MỘT lưới nên vẽ rất nhẹ ----------
const HIP = 0, CHEST = 1, HEAD = 2, TAIL = 3, ARM = [4, 6], FORE = [5, 7], LEG = [8, 10], SHIN = [9, 11]; // [phải, trái]
const RIG = [[-1, 0, 0.46, 0], [0, 0, 0.06, 0], [1, 0, 0.46, 0], [2, 0, 0.38, -0.24], [1, -0.25, 0.34, 0], [4, 0, -0.19, 0], [1, 0.25, 0.34, 0], [6, 0, -0.19, 0], [0, -0.105, 0, 0], [8, 0, -0.21, 0], [0, 0.105, 0, 0], [10, 0, -0.21, 0]];
const REST = []; for (const [p, x, y, z] of RIG) REST.push(p < 0 ? [x, y, z] : [REST[p][0] + x, REST[p][1] + y, REST[p][2] + z]);
const HEAD_S = 0.8, HEAD_Y = 0.235;
const toonSkin = toon.clone(), inkSkin = outline(0.022);
const TOPS = ['#ff8fab', '#ffd166', '#7bdcb5', '#9bb8ff', '#f7a072', '#c7a6ff'].map((main) => ({ main, dark: '#5d657a', light: '#ffffff' }));
const thigh = new T.CapsuleGeometry(0.078, 0.13, 3, 9), shin = new T.CapsuleGeometry(0.064, 0.14, 3, 9), upArm = new T.CapsuleGeometry(0.06, 0.13, 3, 9), foreArm = new T.CapsuleGeometry(0.053, 0.13, 3, 9);
const tube = new T.CylinderGeometry(1, 1, 1, 14), chestG = new T.CapsuleGeometry(0.205, 0.19, 5, 16);

// Số áo ghép từ các vạch, k = -1 khi in sau lưng
const SEG = { a: [0, 1, 1, 0], b: [1, 0.5, 0, 1], c: [1, -0.5, 0, 1], d: [0, -1, 1, 0], e: [-1, -0.5, 0, 1], f: [-1, 0.5, 0, 1], g: [0, 0, 1, 0] };
const DIGIT = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgecd', 'abc', 'abcdefg', 'abcfgd'];
function numberParts(n, k, y, z, size) {
  const P = [], ds = String(n).split('');
  ds.forEach((d, i) => { const cx = (i - (ds.length - 1) / 2) * size * 1.5 * k; for (const c of DIGIT[d]) { const [sx, sy, h] = SEG[c]; P.push(part(box, '#ffffff', [cx + k * sx * size * 0.42, y + sy * size * 0.8, z * k], h ? [size * 1.05, size * 0.3, 0.05] : [size * 0.3, size * 0.95, 0.05])); } });
  return P;
}
function rigged(groups) {
  const parts = [], counts = [];
  for (const [bone, list, space = bone] of groups) for (const g of list) { g.translate(...REST[space]); parts.push(g); counts.push([bone, g.attributes.position.count]); }
  const g = merge(parts), n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4); let o = 0;
  for (const [b, c] of counts) for (let i = 0; i < c; i++, o += 4) { si[o] = b; sw[o] = 1; }
  g.setAttribute('skinIndex', new T.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(sw, 4));
  return g;
}
const onHead = (list) => list.map((g) => g.scale(HEAD_S, HEAD_S, HEAD_S).translate(0, HEAD_Y, 0));
const mixN = (a, b, k) => a + (b - a) * k, lim = (v, a, b) => Math.max(a, Math.min(b, v));

export class Character {
  constructor(look, team, num = 0, variant = 0) {
    const skin = SKINS[look.skin], tm = TEAM[team] ?? TOPS[variant % TOPS.length];
    this.key = JSON.stringify([look, team, num]); this.look = look; this.variant = variant; this.stepped = 0;
    const { main, tail } = headParts(look, team, tm), P = [];
    P.push([HIP, [part(tube, tm.dark, [0, 0.02, 0], [0.208, 0.15, 0.172])]]);
    P.push([CHEST, [part(chestG, tm.main, [0, 0.19, 0], [1.07, 1, 0.84]), part(new T.TorusGeometry(0.1, 0.026, 6, 16), '#ffffff', [0, 0.385, 0], [1, 0.9, 1], [Math.PI / 2, 0, 0]),
      ...[-1, 1].map((k) => part(box, '#ffffff', [k * 0.212, 0.15, 0], [0.035, 0.26, 0.1])), ...(num ? [...numberParts(num, -1, 0.21, 0.168, 0.095), ...numberParts(num, 1, 0.24, 0.168, 0.05)] : [])]]);
    P.push([HEAD, onHead(main)]); if (tail.length) P.push([TAIL, onHead(tail), HEAD]);
    for (const i of [0, 1]) {
      const k = i ? 1 : -1;
      P.push([ARM[i], [part(lowBall, tm.main, [0, 0, 0], [0.085, 0.085, 0.085]), part(tube, tm.main, [0, -0.045, 0], [0.079, 0.1, 0.079]), part(upArm, skin, [0, -0.1, 0])]]);
      P.push([FORE[i], [part(foreArm, skin, [0, -0.08, 0]), part(tube, '#ffffff', [0, -0.135, 0], [0.061, 0.045, 0.061]), part(lowBall, skin, [0, -0.21, 0.005], [0.066, 0.085, 0.052]), part(lowBall, skin, [-k * 0.045, -0.185, 0.03], [0.026, 0.045, 0.026])]]);
      P.push([LEG[i], [part(tube, tm.dark, [k * 0.004, -0.06, 0], [0.105, 0.15, 0.108]), part(box, '#ffffff', [k * 0.098, -0.06, 0], [0.025, 0.14, 0.05]), part(thigh, skin, [0, -0.11, 0])]]);
      P.push([SHIN[i], [part(shin, skin, [0, -0.08, 0]), part(tube, '#ffffff', [0, -0.145, 0], [0.074, 0.05, 0.074]), part(ball, '#ffffff', [0, -0.198, 0.045], [0.084, 0.056, 0.135]), part(ball, tm.main, [0, -0.222, 0.045], [0.09, 0.03, 0.142])]]);
    }
    const geo = rigged(P); this.geo = geo;
    this.bones = RIG.map(([, x, y, z]) => { const b = new T.Bone(); b.position.set(x, y, z); return b; });
    RIG.forEach(([p], i) => { if (p >= 0) this.bones[p].add(this.bones[i]); });
    this.root = new T.Group(); this.root.add(this.bones[0]); this.root.updateMatrixWorld(true);
    this.skeleton = new T.Skeleton(this.bones);
    for (const mat of [toonSkin, inkSkin]) { const m = new T.SkinnedMesh(geo, mat); m.frustumCulled = false; m.castShadow = mat === toonSkin; m.bind(this.skeleton, new T.Matrix4()); this.root.add(m); if (mat === inkSkin) this.line = m; }
    this.faces = {};
    this.st = { yaw: null, ph: variant, sy: 1, crouch: 0, over: 0, tx: 0, tv: 0, tz: 0, tzv: 0, hy: 0, j: null };
    this.mood('');
  }
  mood(m) {
    if (this.cur === m) return;
    if (this.cur !== undefined) this.faces[this.cur].visible = false;
    if (!this.faces[m]) { const f = this.faces[m] = new T.Mesh(merge(faceParts(this.look, m)), toon); f.scale.setScalar(HEAD_S); f.position.y = HEAD_Y; this.bones[HEAD].add(f); }
    this.faces[m].visible = true; this.cur = m;
  }
  // a: { yaw, speed, vy, air, ready, charge, swing, set, serve, dive, kneel, cheer, clap, sad, t, eye: [ngang, dọc] }
  pose(a, dt) {
    const s = this.st, v = a.speed ?? 0, run = Math.min(1, v / 4.5), t = (a.t ?? 0) + this.variant * 0.7, vy = a.vy ?? 0, c = a.charge ?? 0, who = this.variant % 3;
    const ph = s.ph; s.ph += v * dt * 3.5; // khớp sải chân, bàn chân không trượt trên cát
    s.push = (s.push ?? 0) + (lim((v - (s.pv ?? v)) / Math.max(dt, 0.004) * 0.009, -0.3, 0.3) - (s.push ?? 0)) * (1 - Math.exp(-dt * 14)); s.pv = v;
    const beat = Math.floor(s.ph / Math.PI); this.stepped = beat !== Math.floor(ph / Math.PI) && run > 0.35 && !a.air ? (beat % 2 ? 1 : -1) : 0;
    const br = Math.sin(t * 2.3) * 0.03, still = 1 - run;
    // arm: [vai trước/sau, vai dang, khuỷu], leg: [hông, gối]
    const stand = a.ready ? { arm: [-0.6, 0.24, -1.05], leg: [-0.42, 0.8], lean: 0.24 } : { arm: [0.05, 0.17, -0.25], leg: [-0.04, 0.08], lean: 0 };
    const arm = [], leg = []; let lean = mixN(stand.lean + br, 0.24, run) + s.push, twist = Math.sin(s.ph) * 0.2 * run, pitch = 0, roll = 0, head = 0, lift = Math.abs(Math.sin(s.ph)) * 0.035 * run, fast = 17, mood = '';
    for (const i of [0, 1]) {
      const p = s.ph + i * Math.PI, sn = Math.sin(p), sw = Math.max(0, Math.cos(p));
      arm[i] = [mixN(stand.arm[0] + br, sn * 0.95 - 0.1, run), mixN(stand.arm[1], 0.16, run), mixN(stand.arm[2], -1.35, run)];
      leg[i] = [mixN(stand.leg[0], -sn * 1.08 - 0.18, run), mixN(stand.leg[1], 0.25 + sw * 1.25, run)];
    }
    const both = (x, z, e) => { arm[0] = [x, z, e]; arm[1] = [x, z, e]; }, legs = (r, l) => { leg[0] = r; leg[1] = l; };
    if (a.kneel) { legs([-1.25, 2], [0.25, 1.5]); both(-0.5, 0.35, -0.7); lean = 0.5; }
    if (a.air) { const up = lim(vy / 5, -1, 1); both(-1.9 - up * 0.7, 0.4 - up * 0.1, -0.45); legs([0.4 - up * 0.1, 0.75 + up * 0.35], [-0.2, 0.55 + up * 0.2]); lean = 0.02 - up * 0.12; }
    if (a.block) { both(-2.5, 0.06, -0.05); legs([0.3, 0.3], [0.12, 0.4]); lean = 0.36; head = -0.1; fast = 34; } // rướn người, vươn hai tay qua lưới
    if (a.serve) { arm[1] = [-2.5, -0.28, -0.2]; lean = -0.06; head = -0.25; legs([0.18, 0.12], [-0.28, 0.3]); }
    if (c > 0 && (a.air || a.serve)) { // giương cung
      arm[0] = [-3.05 - c * 0.35, 0.5, -1.25 - c * 0.45]; if (!a.serve) { arm[1] = [-2.65, 0.05, -0.15]; legs([0.75, 1.5], [0.35, 1.15]); } lean = -0.2 - c * 0.2; twist = -0.35 - c * 0.25; head = -0.15; mood = 'mad'; fast = 22;
    } else if (c > 0) { both(-1.0 + c * 0.25, -0.46, -0.05); legs([-0.72 - c * 0.25, 1.35 + c * 0.4], [-0.72 - c * 0.25, 1.35 + c * 0.4]); lean = 0.36; twist = 0; if (c > 0.15) mood = 'mad'; }
    if (a.set && !a.swing) { both(-2.7, 0.1, -0.85); head = -0.35; if (!a.air && run < 0.4) legs([-0.45, 0.85], [-0.45, 0.85]); lean *= 0.4; s.over = 0.35; }
    if (a.low) s.over = 0;
    if (a.swing) {
      fast = 46; mood = 'mad';
      if (a.air || a.serve) { arm[0] = [-0.85, -0.15, -0.1]; arm[1] = [0.45, 0.35, -0.7]; lean = 0.55; twist = 0.6; legs([-0.5, 0.45], [-0.15, 0.6]); }
      else if (s.over > 0) { both(-2.95, 0.12, -0.05); head = -0.35; legs([0, 0.05], [0, 0.05]); lean = -0.08; lift = 0.05; mood = ''; }
      else { both(-1.75, -0.46, 0); legs([-0.12, 0.2], [-0.12, 0.2]); lean = -0.08; lift = 0.04; }
    } else s.over = Math.max(0, s.over - dt);
    if (a.up) { arm[0] = [-2.8, 0.05, -0.05]; arm[1] = [-1.2, 0.3, -0.6]; legs([0.3, 0.9], [0.05, 0.7]); lean = 0.08; twist = 0.1; mood = 'mad'; fast = 50; } // vươn tay lên đón bóng rồi mới quất xuống
    if (a.dive) { both(-2.95, 0.12, 0); legs([0.12, 0.2], [0, 0.55]); pitch = 1.42; lean = -0.12; twist = 0; head = -0.75; fast = 24; mood = 'open'; }
    if (a.cheer) {
      const w = Math.sin(t * 9), j = Math.abs(Math.sin(t * 6)); mood = 'open'; head = -0.15;
      if (who === 0) { both(-2.75 + w * 0.15, 0.35, -0.2); lift = j * 0.22; legs([-0.1 - j * 0.3, 0.5 * j], [-0.1 - j * 0.3, 0.5 * j]); lean = -0.08; } // nhảy cẫng
      else if (who === 1) { arm[0] = [-2.5 + w * 0.5, 0.25, -0.9 + w * 0.7]; arm[1] = [-0.2, 0.7, -1.7]; legs([-0.25, 0.4], [0.1, 0.15]); lean = -0.05 + w * 0.06; lift = j * 0.05; } // đấm tay
      else { both(-1.5, 0.9 + w * 0.25, -1.5); roll = Math.sin(t * 6) * 0.16; twist = Math.sin(t * 6) * 0.35; legs([-0.3 + w * 0.15, 0.55], [-0.3 - w * 0.15, 0.55]); lean = 0; } // lắc hông
    } else if (a.clap) { const w = Math.sin(t * 13) * 0.24; both(-1.25, -0.28 + w, -0.75); mood = 'open'; }
    if (a.sad) { mood = 'sad'; head = 0.45; twist = 0; if (who === 0) { both(0.02, 0.06, -0.08); lean = 0.22; } else if (who === 1) { both(-2.3, 0.35, -2.15); lean = 0.08; head = 0.25; } else { both(-0.62, 0.02, -0.1); lean = 0.75; legs([-0.45, 0.6], [-0.45, 0.6]); } }
    s.crouch *= Math.exp(-dt * 9); if (!a.dive && !a.air) for (const l of leg) { l[0] -= s.crouch * 0.55; l[1] += s.crouch * 1.1; } if (!a.dive) lean += s.crouch * 0.25;
    // chân luôn chạm đất: gập gối bao nhiêu thì hạ hông bấy nhiêu
    const drop = a.dive ? 0.31 : a.air ? 0 : 0.41 - Math.max(...leg.map(([h, k]) => 0.21 * Math.cos(h) + 0.2 * Math.cos(h + k)));
    const eye = a.dive || a.sad ? [0, 0] : a.eye ?? [0, 0];
    const to = [...arm[0], ...arm[1], ...leg[0], ...leg[1], lean, twist, pitch, roll, head + eye[1] - lean * 0.6, lift - drop, lim(eye[0] - twist, -0.9, 0.9)];
    const k = 1 - Math.exp(-dt * fast), j = s.j ??= to.slice(); for (let i = 0; i < to.length; i++) j[i] += (to[i] - j[i]) * k;
    s.reach = (s.reach ?? 0) + ((a.block ? 1 : 0) - (s.reach ?? 0)) * (1 - Math.exp(-dt * 24));
    const B = this.bones;
    for (const i of [0, 1]) { const o = i * 3, q = 6 + i * 2; B[ARM[i]].rotation.set(j[o], 0, (i ? 1 : -1) * j[o + 1]); B[FORE[i]].rotation.x = j[o + 2]; B[LEG[i]].rotation.set(j[q], 0, (i ? 1 : -1) * 0.07); B[SHIN[i]].rotation.x = j[q + 1]; }
    for (const i of [0, 1]) B[ARM[i]].scale.y = 1.05 + 0.38 * lim((-j[i * 3] - 1.6) / 1.1, 0, 1) + 0.4 * s.reach; // giơ cao thì tay dài ra kiểu hoạt hình
    B[CHEST].rotation.set(j[10], j[11], 0); B[HIP].rotation.set(j[12], 0, j[13]); B[HEAD].rotation.set(j[14], j[16], 0); B[HIP].position.y = 0.46 + j[15];
    // tóc đung đưa như lò xo
    const h = Math.min(dt, 0.04), goX = run * 0.45 + lim(-vy * 0.13, -0.5, 1) - j[10] * 0.6; let dy = 0;
    if (a.yaw !== undefined) { s.yaw ??= a.yaw; let d = (a.yaw - s.yaw) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; dy = d * (1 - Math.exp(-dt * 15)); s.yaw += dy; this.root.rotation.y = s.yaw; }
    s.tv += ((goX - s.tx) * 130 - s.tv * 9) * h; s.tx = lim(s.tx + s.tv * h, -0.7, 1.4); s.tzv += ((lim(dy * 7, -0.7, 0.7) - s.tz) * 130 - s.tzv * 9) * h; s.tz += s.tzv * h;
    B[TAIL].rotation.set(s.tx, 0, s.tz);
    s.sy += (1 - s.sy) * (1 - Math.exp(-dt * 11)); B[HIP].scale.set(1.5 - s.sy * 0.5, s.sy, 1.5 - s.sy * 0.5);
    this.mood(mood || ((a.t ?? 0) + this.variant * 1.3) % 3.3 < 0.12 && this.look.face !== 2 ? mood || 'blink' : '');
  }
  dispose() { this.geo.dispose(); for (const f of Object.values(this.faces)) f.geometry.dispose(); this.skeleton.dispose(); this.root.removeFromParent(); }
}

export function makeBall(radius) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
  const c = cv.getContext('2d'); c.fillStyle = '#fff6df'; c.fillRect(0, 0, 512, 256);
  const cols = ['#ffc83d', '#29a39a', '#ef5b4c']; c.lineWidth = 7; c.strokeStyle = INK; c.lineJoin = 'round';
  for (let i = -1; i < 7; i++) {
    const x = i * 85.33; c.beginPath(); c.moveTo(x, -8); c.bezierCurveTo(x + 70, 70, x - 40, 180, x + 45, 264); c.lineTo(x + 88, 264); c.bezierCurveTo(x + 10, 180, x + 112, 70, x + 43, -8); c.closePath();
    c.fillStyle = cols[(i + 3) % 3]; c.fill(); c.stroke();
  }
  const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.wrapS = T.RepeatWrapping; tex.anisotropy = 4;
  const geo = new T.SphereGeometry(radius, 28, 20), g = new T.Group();
  g.add(new T.Mesh(geo, new T.MeshToonMaterial({ map: tex, gradientMap: ramp })));
  g.ink = new T.Mesh(geo, outline(0.03)); g.glow = new T.Mesh(geo, outline(0.075, '#ffe14d')); g.add(g.ink, g.glow);
  return g;
}

// Ảnh chân dung cho phòng chờ và trang chủ
let studio;
const shots = new Map();
export function portrait(look, team, pose = {}, w = 216, h = 236) {
  const key = JSON.stringify([look, team, pose, w, h]);
  if (!shots.has(key)) {
    if (!studio) {
      const r = new T.WebGLRenderer({ antialias: true, alpha: true }), sc = new T.Scene(), cam = new T.PerspectiveCamera(24, 1, 0.1, 20);
      sc.add(new T.HemisphereLight('#ffffff', '#e8c890', 2.1)); const sun = new T.DirectionalLight('#fff4dc', 2); sun.position.set(2, 4, 5); sc.add(sun);
      studio = { r, sc, cam };
    }
    const { r, sc, cam } = studio, ch = new Character(look, team < 0 ? 0 : team);
    r.setSize(w, h, false); cam.aspect = w / h; cam.position.set(0, 1.2, 5.1); cam.lookAt(0, 0.9, 0); cam.updateProjectionMatrix();
    for (let i = 0; i < 40; i++) ch.pose({ t: 0.18, ...pose }, 0.05);
    ch.root.rotation.y = pose.turn ?? 0.35; sc.add(ch.root); r.render(sc, cam);
    const out = document.createElement('canvas'); out.width = w; out.height = h; out.getContext('2d').drawImage(r.domElement, 0, 0); ch.dispose();
    if (shots.size > 80) shots.clear();
    shots.set(key, out);
  }
  return shots.get(key);
}
