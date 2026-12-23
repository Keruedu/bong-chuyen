// Nhân vật và bóng 3D, dựng hoàn toàn bằng code
import * as T from '/lib/three.module.js';
import { SKINS, HAIR_COLORS } from '/shared/look.js';

export const INK = '#23304a';
export const TEAM = [
  { name: 'Đội Cam', main: '#f2622e', dark: '#b8401a', light: '#ffb48f' },
  { name: 'Đội Xanh', main: '#2f6fd6', dark: '#1c479a', light: '#a9c9ff' },
];
const GREY = { main: '#8b93a7', dark: '#5d657a', light: '#d5d9e4' };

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

const ball = new T.SphereGeometry(1, 20, 14), lowBall = new T.SphereGeometry(1, 10, 8), cap = new T.SphereGeometry(1, 22, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
const cone = new T.ConeGeometry(1, 1, 18), spike = new T.ConeGeometry(1, 1, 8), box = new T.BoxGeometry(1, 1, 1);
const armG = new T.CapsuleGeometry(0.062, 0.24, 4, 10), legG = new T.CapsuleGeometry(0.072, 0.14, 4, 10);

function headParts(look, team) {
  const skin = SKINS[look.skin], hair = HAIR_COLORS[look.hairColor], tm = TEAM[team] ?? GREY, P = [];
  P.push(part(ball, skin, [0, 0, 0], [0.37, 0.345, 0.35]));
  for (const x of [-0.365, 0.365]) P.push(part(lowBall, skin, [x, -0.02, 0], [0.06, 0.085, 0.065]));
  const style = look.hat === 1 || look.hat === 2 ? (look.hair === 4 || look.hair === 2 ? 0 : look.hair) : look.hair;
  if (style !== 5) P.push(part(cap, hair, [0, 0.02, -0.025], [0.395, 0.375, 0.385], [-0.42, 0, 0]));
  if (style === 1) P.push(part(ball, hair, [0, -0.2, -0.2], [0.33, 0.36, 0.19]));
  if (style === 2) P.push(part(ball, hair, [0, 0.4, -0.14], 0.15));
  if (style === 3) for (const [x, y, z, r] of [[-0.3, 0.14, 0, 0.16], [0.3, 0.14, 0, 0.16], [-0.2, 0.32, 0.06, 0.17], [0.2, 0.32, 0.06, 0.17], [0, 0.38, -0.05, 0.19], [-0.24, 0.16, -0.22, 0.18], [0.24, 0.16, -0.22, 0.18], [0, 0.1, -0.32, 0.18]]) P.push(part(lowBall, hair, [x, y, z], r));
  if (style === 4) for (const [x, z, rx, rz] of [[0, 0.14, 0.45, 0], [-0.17, 0.06, 0.2, 0.5], [0.17, 0.06, 0.2, -0.5], [0, -0.08, -0.15, 0], [-0.18, -0.16, -0.5, 0.45], [0.18, -0.16, -0.5, -0.45], [0, -0.26, -0.9, 0]]) P.push(part(spike, hair, [x, 0.4 - Math.abs(x) * 0.5 - (z < -0.1 ? 0.08 : 0), z], [0.12, 0.27, 0.12], [rx, 0, rz]));
  if (look.hat === 1) P.push(part(cone, '#f0d79a', [0, 0.36, 0], [0.62, 0.36, 0.62]));
  if (look.hat === 2) P.push(part(cap, tm.main, [0, 0.06, -0.01], [0.415, 0.38, 0.405], [-0.12, 0, 0]), part(ball, tm.dark, [0, 0.13, 0.42], [0.25, 0.028, 0.22], [0.1, 0, 0]));
  if (look.hat === 3) P.push(part(new T.TorusGeometry(0.375, 0.04, 8, 28), '#ffffff', [0, 0.13, 0], [1, 0.97, 1.5], [Math.PI / 2 - 0.15, 0, 0]));
  return P;
}
function faceParts(look, mood) { // không viền, dán sát mặt
  const P = [];
  if (look.face === 2) P.push(part(box, '#1d2333', [-0.13, 0.03, 0.335], [0.19, 0.12, 0.05]), part(box, '#1d2333', [0.13, 0.03, 0.335], [0.19, 0.12, 0.05]), part(box, '#1d2333', [0, 0.06, 0.345], [0.12, 0.03, 0.03]));
  else for (const x of [-0.125, 0.125]) {
    if (mood === 'sad') P.push(part(box, INK, [x, 0.01, 0.325], [0.1, 0.024, 0.03], [0, 0, 0.7]), part(box, INK, [x, 0.01, 0.325], [0.1, 0.024, 0.03], [0, 0, -0.7]));
    else P.push(part(lowBall, INK, [x, 0.02, 0.315], [0.043, mood === 'mad' ? 0.045 : 0.062, 0.035]), part(lowBall, '#ffffff', [x + 0.015, 0.045, 0.343], [0.015, 0.018, 0.012]));
  }
  if (mood === 'mad') for (const k of [-1, 1]) P.push(part(box, INK, [k * 0.125, 0.105, 0.325], [0.12, 0.026, 0.03], [0, 0, k * 0.35]));
  if (look.face === 1) { for (const x of [-0.13, 0.13]) P.push(part(new T.TorusGeometry(0.09, 0.013, 6, 20), INK, [x, 0.02, 0.345])); P.push(part(box, INK, [0, 0.03, 0.355], [0.09, 0.02, 0.02])); }
  if (look.face === 3) for (const x of [-0.21, 0.21]) P.push(part(lowBall, '#ff8a7a', [x, -0.075, 0.27], [0.055, 0.035, 0.03]));
  if (mood === 'open' || mood === 'mad') P.push(part(ball, '#8c2f35', [0, -0.13, 0.305], [0.065, mood === 'mad' ? 0.045 : 0.065, 0.035]));
  else P.push(part(new T.TorusGeometry(0.07, 0.014, 6, 14, Math.PI * 0.8), INK, [0, mood === 'sad' ? -0.17 : -0.09, 0.322], [1, 1, 1], [0, 0, mood === 'sad' ? Math.PI * 0.1 : -Math.PI * 0.9]));
  return P;
}

export class Character {
  constructor(look, team) {
    const skin = SKINS[look.skin], tm = TEAM[team] ?? GREY;
    this.key = JSON.stringify([look, team]);
    this.root = new T.Group(); this.body = new T.Group(); this.root.add(this.body);
    this.torso = solid([part(new T.CapsuleGeometry(0.2, 0.18, 6, 16), tm.main, [0, 0.53, 0], [1.05, 1, 0.88]), part(new T.CylinderGeometry(0.2, 0.19, 0.13, 16), tm.dark, [0, 0.35, 0], [1.06, 1, 0.92]), part(box, '#ffffff', [0, 0.56, -0.172], [0.16, 0.05, 0.03])]);
    this.head = new T.Group(); this.head.position.y = 1.04; this.head.add(solid(headParts(look, team)));
    this.faces = {}; this.look = look;
    const limb = (geo, len, x, y, end) => { const g = new T.Group(); g.position.set(x, y, 0); g.add(solid([part(geo, skin, [0, -len, 0]), end])); return g; };
    this.arms = [-1, 1].map((k) => limb(armG, 0.17, k * 0.235, 0.7, part(lowBall, skin, [0, -0.34, 0], 0.08)));
    this.legs = [-1, 1].map((k) => limb(legG, 0.11, k * 0.1, 0.3, part(ball, '#ffffff', [0, -0.25, 0.045], [0.085, 0.055, 0.135])));
    this.body.add(this.torso, this.head, ...this.arms, ...this.legs);
    this.st = { yaw: null, ph: 0, sy: 1, ax: [0, 0], az: [0.2, 0.2], lx: [0, 0], bx: 0, hx: 0, by: 0 };
    this.mood('');
  }
  mood(m) {
    if (this.cur === m) return;
    if (this.cur !== undefined) this.faces[this.cur].visible = false;
    if (!this.faces[m]) { this.faces[m] = new T.Mesh(merge(faceParts(this.look, m)), toon); this.head.add(this.faces[m]); }
    this.faces[m].visible = true; this.cur = m;
  }
  // a: { yaw, speed, air, charge, swing, dive, cheer, sad, t }
  pose(a, dt) {
    const s = this.st, run = Math.min(1, (a.speed ?? 0) / 5), t = a.t ?? 0;
    s.ph += (a.speed ?? 0) * dt * 3.1;
    const sw = Math.sin(s.ph) * run;
    let ax = [sw * 0.9, -sw * 0.9], az = [0.22, 0.22], lx = [-sw * 1.05, sw * 1.05], bx = run * 0.14, hx = 0, by = 0, fast = 16;
    if (a.air) { ax = [-2.2, -2.2]; az = [0.35, 0.35]; lx = [0.5, -0.35]; bx = -0.05; }
    if (a.charge > 0) { ax = a.air ? [-2.3, -3.9 - a.charge * 0.5] : [-1.1, 0.5 + a.charge * 0.7]; az = [0.25, 0.15]; bx = a.air ? -0.25 * a.charge : 0.12; }
    if (a.swing) { ax = a.air ? [0.3, -0.7] : [-2.3, -2.3]; az = a.air ? [0.3, 0] : [-0.15, -0.15]; bx = a.air ? 0.35 : -0.05; fast = 42; }
    if (a.set && !a.swing) { ax = [-2.6, -2.6]; az = [-0.12, -0.12]; bx = -0.06; }
    if (a.dive) { ax = [-2.9, -2.9]; az = [0.1, 0.1]; lx = [0.2, 0.05]; bx = 1.35; by = 0.16; hx = -0.75; fast = 24; }
    if (a.cheer) { const w = Math.sin(t * 9); ax = [-2.8 + w * 0.2, -2.8 - w * 0.2]; az = [0.35, 0.35]; by = Math.abs(Math.sin(t * 7)) * 0.16; }
    if (a.sad) { hx = 0.45; bx = 0.12; ax = [0.05, 0.05]; }
    const k = 1 - Math.exp(-dt * fast), mix = (x, y) => x + (y - x) * k;
    for (const i of [0, 1]) { s.ax[i] = mix(s.ax[i], ax[i]); s.az[i] = mix(s.az[i], az[i]); s.lx[i] = mix(s.lx[i], lx[i]); }
    s.bx = mix(s.bx, bx); s.hx = mix(s.hx, hx); s.by = mix(s.by, by); s.sy += (1 - s.sy) * (1 - Math.exp(-dt * 11));
    this.arms.forEach((g, i) => { g.rotation.x = s.ax[i]; g.rotation.z = (i ? 1 : -1) * s.az[i]; });
    this.legs.forEach((g, i) => { g.rotation.x = s.lx[i]; });
    this.body.rotation.x = s.bx; this.body.position.y = s.by; this.head.rotation.x = s.hx;
    this.body.scale.set(2 - s.sy, s.sy, 2 - s.sy).multiplyScalar(1);
    if (a.yaw !== undefined) { s.yaw ??= a.yaw; let d = (a.yaw - s.yaw) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; s.yaw += d * (1 - Math.exp(-dt * 16)); this.root.rotation.y = s.yaw; }
    this.mood(a.swing || a.charge > 0.15 ? 'mad' : a.cheer || a.dive ? 'open' : a.sad ? 'sad' : '');
  }
  dispose() { this.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); this.root.removeFromParent(); }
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
    const { r, sc, cam } = studio, ch = new Character(look, team);
    r.setSize(w, h, false); cam.aspect = w / h; cam.position.set(0, 1.15, 4.6); cam.lookAt(0, 0.8, 0); cam.updateProjectionMatrix();
    for (let i = 0; i < 40; i++) ch.pose({ t: 0.18, ...pose }, 0.05);
    ch.root.rotation.y = pose.turn ?? 0.35; sc.add(ch.root); r.render(sc, cam);
    const out = document.createElement('canvas'); out.width = w; out.height = h; out.getContext('2d').drawImage(r.domElement, 0, 0); ch.dispose();
    if (shots.size > 80) shots.clear();
    shots.set(key, out);
  }
  return shots.get(key);
}
