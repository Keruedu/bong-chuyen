import * as T from '/lib/three.module.js';
import { LEN, WID, BALL_R, CHARGE_MAX, MAX_TOUCHES, SMASH_V, fwd, landing, serveShot, inReach, mayTouch } from '/shared/sim.js';
import { Character, makeBall, TEAM, INK } from './models.js';
import { buildWorld } from './world.js';

export { TEAM };
const FONT = '"Segoe UI Black","Segoe UI",Roboto,system-ui,sans-serif', TAU = Math.PI * 2;
const PARTS = 260, TRAIL = 30, MARKS = 150, SPARKS = 150;
// Đuôi bóng: thân lửa có lõi sáng, mép gợn, cộng hai sợi sáng xoắn quanh đường bay. u.x: 0 cuối đuôi, 1 sát bóng; u.y: ngang dải; u.z: cách bóng (m); u.w: độ mạnh
const TAIL_VERT = 'attribute vec4 u; attribute vec3 tint; varying vec4 vU; varying vec3 vC; void main() { vU = u; vC = tint; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }';
const TAIL_FRAG = `uniform float t; varying vec4 vU; varying vec3 vC;
void main() {
  float k = vU.x, s = vU.y, d = vU.z, p = vU.w, away = 1. - k;
  float wave = (sin(d * 5. - t * 21.) * .13 + sin(d * 11. - t * 34.) * .07) * away;
  float w = .5 * pow(max(k, 0.), .75) * (.45 + .55 * p) + .001, e = abs(s + wave) / w;
  float body = smoothstep(1., .72, e), core = smoothstep(.42, .22, e) * smoothstep(.35, .95, k);
  float a = body * smoothstep(0., .45, k) * (.68 + .28 * p);
  vec3 c = mix(vC * vec3(.95, .55, .5), vC, smoothstep(1., .45, e)); c = mix(c, vec3(1., .97, .86), core * .8);
  float amp = .8 * smoothstep(.05, .5, k), ph = d * 2.6 + t * 9., near = smoothstep(.25, .6, d);
  for (int i = 0; i < 2; i++) {
    float g = ph + float(i) * 3.14159, line = smoothstep(.15, .08, abs(s - sin(g) * amp)) * near * smoothstep(0., .45, k) * (cos(g) > 0. ? 1. : .4) * (.55 + .45 * p);
    c = mix(c, mix(vC, vec3(1., .98, .9), .25), line); a = max(a, line * .95);
  }
  if (a < .01) discard;
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`;
const SPARK_VERT = 'attribute vec4 tint; attribute float size; uniform float h; varying vec4 vC; void main() { vC = tint; vec4 p = viewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = size * h * projectionMatrix[1][1] / -p.z; }';
const SPARK_FRAG = `varying vec4 vC;
void main() { // ngôi sao bốn cánh, giữa trắng
  vec2 q = abs(gl_PointCoord - .5) * 2.; float v = pow(q.x, .62) + pow(q.y, .62); if (v > 1.) discard;
  gl_FragColor = vec4(mix(vec3(1.), vC.rgb, smoothstep(.3, .6, v)), vC.a * smoothstep(1., .9, v));
  #include <colorspace_fragment>
}`;
// Pha bóng càng dài càng nóng: trắng, vàng, cam, tím
const HEAT = [[0, '#ffffff'], [0.24, '#ffdf3d'], [0.55, '#ff7418'], [1, '#a03cff']].map(([k, c]) => [k, new T.Color(c)]);
const heatColor = (out, e) => { let i = 0; while (i < HEAT.length - 2 && e > HEAT[i + 1][0]) i++; const [a, ca] = HEAT[i], [b, cb] = HEAT[i + 1]; return out.copy(ca).lerp(cb, Math.min(1, (e - a) / (b - a))); };
const glowTex = (n, draw) => { const cv = document.createElement('canvas'); cv.width = cv.height = n; draw(cv.getContext('2d'), n / 2); const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; return t; };
const DEF = { skin: 0, hair: 0, hairColor: 0, face: 0, hat: 0 };

export class Renderer {
  constructor(canvas, hud) {
    this.gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = T.PCFShadowMap;
    this.hudCv = hud; this.c = hud.getContext('2d');
    this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(48, 1, 0.1, 400); this.cam.position.set(0, 9, 18);
    this.look = new T.Vector3(0, 1.2, 0); this.world = buildWorld(this.scene, this.gl);
    this.people = new Map(); this.quality = 1; this.lite = false; this.slow = 0; this.lock = new URLSearchParams(location.search).has('net'); // ?net: luôn giữ nét cao
    this.ball = new T.Group(); this.core = makeBall(BALL_R); this.ball.add(this.core); this.ball.glow = this.core.glow; this.ball.visible = false; this.scene.add(this.ball); // vỏ ngoài kéo dãn theo hướng bay, lõi xoay
    this.spin = new T.Quaternion();
    const ground = (geo, color, opacity) => { const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.visible = false; this.scene.add(m); return m; };
    this.under = ground(new T.CircleGeometry(0.3, 24), INK, 0.42); this.spot = ground(new T.RingGeometry(0.42, 0.54, 40), '#ffffff', 0.95);
    this.spotIn = ground(new T.CircleGeometry(0.42, 32), '#ffffff', 0.25); this.closing = ground(new T.RingGeometry(0.93, 1, 48), '#ffffff', 0.8);
    this.mine = ground(new T.RingGeometry(0.42, 0.5, 36), '#ffffff', 0.9);
    this.aimIn = ground(new T.CircleGeometry(1, 48), '#ffffff', 0.45); this.aimEdge = ground(new T.RingGeometry(0.86, 1, 48), '#ffffff', 1); this.aimDot = ground(new T.CircleGeometry(0.13, 24), '#ffffff', 1); this.aims = [this.aimIn, this.aimEdge, this.aimDot];
    this.aims.forEach((m, i) => { m.material.depthTest = false; m.renderOrder = 5 + i; }); // nhắm phát bóng: luôn nổi trên lưới và người
    const inst = (geo, n) => { const m = new T.InstancedMesh(geo, new T.MeshBasicMaterial({ transparent: true }), n); m.frustumCulled = false; m.count = 0; m.setColorAt(0, new T.Color()); this.scene.add(m); return m; };
    this.partMesh = inst(new T.SphereGeometry(1, 6, 4), PARTS);
    // vệt sau bóng: dải băng luôn quay mặt về camera
    const rg = new T.BufferGeometry(), ri = [], attr = (g, name, n, k) => { const a = new T.BufferAttribute(new Float32Array(n * k), k).setUsage(T.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    for (let i = 0; i < TRAIL - 1; i++) ri.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    this.tail = { pos: attr(rg, 'position', TRAIL * 2, 3), u: attr(rg, 'u', TRAIL * 2, 4), tint: attr(rg, 'tint', TRAIL * 2, 3) }; rg.setIndex(ri);
    this.ribbon = new T.Mesh(rg, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { t: { value: 0 } }, vertexShader: TAIL_VERT, fragmentShader: TAIL_FRAG })); this.ribbon.frustumCulled = false; this.scene.add(this.ribbon);
    // bụi sao rơi lại sau bóng
    const sg = new T.BufferGeometry(); this.dust = { pos: attr(sg, 'position', SPARKS, 3), tint: attr(sg, 'tint', SPARKS, 4), size: attr(sg, 'size', SPARKS, 1) };
    this.dustMesh = new T.Points(sg, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 360 } }, vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG })); this.dustMesh.frustumCulled = false; this.scene.add(this.dustMesh); this.sparks = []; this.shed = 0;
    // vòng chấn động, chớp sao
    this.rings = Array.from({ length: 5 }, () => { const m = new T.Mesh(this.ringG ??= new T.RingGeometry(0.9, 1, 40), new T.MeshBasicMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, fog: false })); m.visible = false; m.life = 0; this.scene.add(m); return m; });
    const star = new T.Shape(); for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU, d = i % 2 ? 0.36 : i % 4 ? 0.75 : 1; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * d, Math.sin(a) * d); }
    this.star = new T.Mesh(new T.ShapeGeometry(star), new T.MeshBasicMaterial({ color: '#fff6c2', transparent: true, depthWrite: false, fog: false })); this.star.life = 0; this.star.visible = false; this.scene.add(this.star);
    // dấu chân, vết lõm trên cát: nhân màu với nền nên không cần trong suốt
    this.marks = []; this.markMesh = new T.InstancedMesh(new T.CircleGeometry(1, 12).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ blending: T.MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false, fog: false }), MARKS);
    this.markMesh.frustumCulled = false; this.markMesh.count = 0; this.markMesh.setColorAt(0, new T.Color()); this.markMesh.renderOrder = -1; this.scene.add(this.markMesh);
    this.blobs = inst(new T.CircleGeometry(1, 20).rotateX(-Math.PI / 2), 24); this.blobs.material.opacity = 0.3; this.blobs.material.depthWrite = false; this.blobs.setColorAt(0, new T.Color(INK)); // bóng tròn dưới chân khi tắt bóng đổ
    // quầng sáng quanh bóng, rỗng giữa để vẫn thấy rõ bóng
    this.halo = new T.Sprite(new T.SpriteMaterial({ map: glowTex(128, (c, r) => { const g = c.createRadialGradient(r, r, 0, r, r, r); for (const [k, a] of [[0, 0], [0.33, 0], [0.4, 1], [0.55, 0.5], [0.78, 0.14], [1, 0]]) g.addColorStop(k, `rgba(255,255,255,${a})`); c.fillStyle = g; c.fillRect(0, 0, r * 2, r * 2); }), transparent: true, depthWrite: false, fog: false })); this.halo.visible = false; this.scene.add(this.halo);
    // hào quang dưới chân đội đang ăn liền điểm
    this.auras = new T.InstancedMesh(new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, map: glowTex(256, (c, r) => {
      c.translate(r, r); const g = c.createRadialGradient(0, 0, 0, 0, 0, r); for (const [k, a] of [[0, 0.1], [0.45, 0.25], [0.6, 0.95], [0.7, 0.35], [0.8, 0]]) g.addColorStop(k, `rgba(255,255,255,${a})`); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
      c.fillStyle = '#ffffffd0'; for (let i = 0; i < 14; i++) { c.rotate(TAU / 14); c.beginPath(); c.moveTo(r * 0.62, -r * 0.07); c.quadraticCurveTo(r * 0.8, -r * 0.02, r * (i % 2 ? 0.98 : 0.84), r * 0.12); c.quadraticCurveTo(r * 0.74, r * 0.1, r * 0.62, r * 0.07); c.fill(); }
    }) }), 8); this.auras.frustumCulled = false; this.auras.count = 0; this.auras.setColorAt(0, new T.Color()); this.scene.add(this.auras); this.auraOn = [0, 0];
    this.heat = 0; this.drama = 0; this.pop = 0; this.seenRally = 0; this.col2 = new T.Color(); this.tone = new T.Color('#ffe680'); this.dye = new T.Color('#ffb81f'); this.clock = 0;
    this.lines = 0; this.punch = 0;
    this.parts = []; this.trail = []; this.emos = []; this.texts = []; this.shake = 0; this.cheer = 0;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; this.touch = false;
    this.m = new T.Matrix4(); this.v = new T.Vector3(); this.v2 = new T.Vector3(); this.v3 = new T.Vector3(); this.q2 = new T.Quaternion(); this.q = new T.Quaternion(); this.col = new T.Color();
    this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() {
    const w = innerWidth, h = innerHeight; if (!w || !h) return;
    const cap = Math.sqrt((1920 * 1080) / (w * h)) * (this.lite ? 0.7 : 1), d = Math.min(devicePixelRatio || 1, this.lite ? 1 : 2, cap);
    this.gl.setPixelRatio(d * this.quality); this.gl.setSize(w, h, false);
    this.cam.aspect = w / h; this.fov = this.cam.fov = w / h > 1.5 ? 48 : w / h > 1 ? 56 : 74; this.cam.updateProjectionMatrix();
    this.u = Math.min(1.5, Math.max(0.52, Math.min(w / 1280, h / 720))); this.hw = w / this.u; this.hh = h / this.u; // đơn vị vẽ chữ
    const hd = Math.min(devicePixelRatio || 1, 2); this.hudCv.width = w * hd; this.hudCv.height = h * hd; this.hk = hd * this.u;
  }
  setLite(on) { this.lite = on; this.quality = 1; this.slow = 0; this.world.sun.castShadow = !on; this.world.lite(on); for (const p of this.people.values()) p.line.visible = true; this.resize(); }
  // Máy yếu thì tự giảm độ nét, rồi tắt bóng đổ
  adapt(raw) {
    if (raw > 0.07 || document.hidden || this.lock) return;
    this.slow += raw > 0.024 ? 1 : -0.6; if (this.slow < 0) this.slow = 0;
    if (this.slow < 150) return;
    this.slow = 0; const sun = this.world.sun;
    if (this.quality === 1) this.quality = 0.82; else if (sun.castShadow) sun.castShadow = false; else this.quality = 0.66;
    this.resize();
  }

  // ---------- hiệu ứng ----------
  burst(e, n, col, sp, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, u = Math.random() * 2 - 1, k = Math.sqrt(1 - u * u), v = sp * (0.35 + Math.random() * 0.65);
      this.parts.push({ x: e.x, y: Math.max(0.05, e.y), z: e.z, vx: Math.cos(a) * k * v, vy: Math.abs(u) * v * (o.up ?? 1), vz: Math.sin(a) * k * v, r: (o.r ?? 0.07) * (0.5 + Math.random() * 0.8), col, life: o.life ?? 0.7, max: o.life ?? 0.7, g: o.g ?? 6 });
    }
  }
  // Bụi sao: n hạt tung ra từ e, màu theo độ nóng của bóng
  spark(e, n, sp, o = {}) {
    if (this.lite || this.calm) n = Math.ceil(n / 2);
    for (let i = 0; i < n && this.sparks.length < SPARKS; i++) {
      const a = Math.random() * TAU, u = Math.random() * 2 - 1, k = Math.sqrt(1 - u * u), v = sp * (0.4 + Math.random() * 0.6), life = (o.life ?? 0.7) * (0.6 + Math.random() * 0.6);
      this.sparks.push({ x: e.x + Math.cos(a) * k * 0.2, y: Math.max(0.1, e.y + u * 0.2), z: e.z + Math.sin(a) * k * 0.2, vx: Math.cos(a) * k * v, vy: u * v + (o.up ?? 0), vz: Math.sin(a) * k * v, g: o.g ?? 1.6, r: (0.3 + Math.random() * 0.34) * (o.r ?? 1), w: Math.random() * TAU, life, max: life, r0: this.dye.r, g0: this.dye.g, b0: this.dye.b });
    }
  }
  ring(e, size, col, life = 0.4, ground = false) { const r = this.rings.reduce((a, b) => (b.life < a.life ? b : a)); Object.assign(r, { life, max: life, size, ground, fresh: !ground }); r.position.set(e.x, ground ? 0.05 : e.y, e.z); r.material.color.set(col); if (ground) r.rotation.set(-Math.PI / 2, 0, 0); }
  mark(x, z, sx, sz, yaw, dark, life) { this.marks.push({ x, z, sx, sz, yaw, dark, life, max: life }); if (this.marks.length > MARKS) this.marks.shift(); }
  fx(e, names) {
    if (e.k === 'net') this.world.netHit(e.z, 0.26);
    if (e.k === 'smash') {
      const p = Math.max(0, Math.min(1, (e.v - SMASH_V) / 9)); // 0: đập nhẹ, 1: đập hết sức
      this.shake = Math.max(this.shake, 0.1 + p * 0.2); this.spark(e, 16 + Math.round(p * 20), 6 + p * 5, { life: 0.8, r: 1.2 });
      this.ring(e, 0.9 + p * 0.7, '#ffffff', 0.3); if (p > 0.45) this.ring(e, 0.6 + p * 0.5, '#ffc83d', 0.36);
      Object.assign(this.star, { life: 0.09 + p * 0.04, size: 0.7 + p * 0.6 }); this.star.position.set(e.x, e.y, e.z); this.star.turn = Math.random() * 6;
      if (p > 0.45) { this.lines = 1; this.punch = p; } if (p > 0.8) this.say(`${Math.round(e.v * 3.6)} km/h`, e, '#ff7a5c'); // chỉ cú đập thật mạnh mới hiện tốc độ
    }
    else if (e.k === 'block') { this.ring(e, 1.5, '#ffffff', 0.35); this.burst(e, 16, '#ffffff', 5); this.shake = Math.max(this.shake, 0.14); }
    else if (e.k === 'dig') { this.burst(e, 9, '#ffffff', 3.5); }
    else if (e.to) { this.burst(e, 9, '#8fe3c0', 3, { r: 0.06 }); this.ring(e, 0.8, '#b8f5d8', 0.35); }
    else if (e.k === 'bump' || e.k === 'pass' || e.k === 'serve') { this.spark(e, 9, 2.6); this.ring(e, 0.65, '#' + this.dye.getHexString(), 0.3); }
    else if (e.k === 'dive') { this.burst(e, 22, '#e6be7c', 3.6, { g: 11 }); }
    else if (e.k === 'land') { this.burst(e, 10, '#e6be7c', 2.2, { g: 9, r: 0.055 }); this.squash(e.pid, 0.8); this.mark(e.x, e.z, 0.26, 0.2, 0, 0.12, 5); }
    else if (e.k === 'jump') { const k = e.lead ?? 0; this.burst(e, 6 + Math.round(k * 16), '#e6be7c', 1.6 + k * 1.8, { g: 9, r: 0.05 + k * 0.03 }); if (k > 0.6) this.ring(e, 0.9, '#fff1cf', 0.35, true); this.squash(e.pid, 1.18 + k * 0.1); } // có đà thì cát tung nhiều hơn
    else if (e.k === 'point') {
      if (e.why === 'ground' || e.why === 'out' || e.why === 'net') { const h = this.hot ?? 0; this.burst(e, 30 + Math.round(h * 40), '#e6be7c', 5 + h * 2.5, { g: 13, up: 1.6, r: 0.09, life: 1 }); this.ring(e, 1.6 + h * 1.6, '#fff1cf', 0.5, true); this.mark(e.x, e.z, 0.5 + h * 0.25, 0.42 + h * 0.2, 0, 0.18, 9); this.mark(e.x, e.z, 0.28, 0.24, 0, 0.15, 9); this.spark(e, 14 + Math.round(h * 18), 2.2 + h * 2, { up: 3.4 + h * 1.6, g: 5, life: 1.1 }); }
      this.shake = Math.max(this.shake, 0.12); this.cheer = 1.7;
      this.banner = { team: e.team, life: 1.7, sub: e.why === 'touches' ? 'Đối phương chạm quá 3 lần' : e.why === 'double' ? `${names[e.bad] ?? 'Đối phương'} chạm 2 lần liền` : e.why === 'foot' ? `${names[e.bad] ?? 'Đối phương'} dẫm vạch khi phát bóng` : e.why === 'net' ? `${names[e.bad] ?? 'Đối phương'} phát rúc lưới` : e.why === 'out' ? (e.bad ? `${names[e.bad] ?? 'Đối phương'} phát ra ngoài` : 'Bóng ra ngoài') : '' }; // chỉ giải thích khi mất điểm vì lỗi
    } else if (e.k === 'over') { this.cheer = 9; for (let i = 0; i < 160; i++) this.parts.push({ x: (Math.random() - 0.5) * 18, y: 6 + Math.random() * 7, z: (Math.random() - 0.5) * 12, vx: (Math.random() - 0.5) * 1.5, vy: -1, vz: (Math.random() - 0.5) * 1.5, r: 0.09, col: [TEAM[e.team].main, '#ffffff', '#ffd34d', TEAM[e.team].light][i % 4], life: 6, max: 6, g: 0.7 }); }
  }
  say(t, e, col) { this.texts.push({ t, x: e.x, y: e.y + 0.6, z: e.z, col, life: 1 }); }
  squash(id, v) { const p = this.people.get(id); if (p) { p.st.sy = v; if (v < 1) p.st.crouch = 1; } }
  emoji(id, e) { this.emos.push({ id, e, life: 1, dx: (Math.random() - 0.5) * 30 }); if (this.emos.length > 40) this.emos.shift(); }
  reset() { this.trail = []; this.sparks = []; this.banner = null; this.marks = []; }
  person(id, look, team, seen) {
    const n = parseInt(String(id).slice(1), 10) || 0, num = team < 0 ? 0 : n % 100;
    seen.add(id); const key = JSON.stringify([look, team, num]); let p = this.people.get(id);
    if (p && p.key !== key) { p.dispose(); p = null; }
    if (!p) { p = new Character(look, team, num, n); this.people.set(id, p); this.scene.add(p.root); }
    return p;
  }
  flash(mesh, on, x, z, y, scale = 1) { mesh.visible = on; if (on) { mesh.position.set(x, y, z); mesh.scale.setScalar(scale); } }

  // ---------- khung hình ----------
  frame(v, dt, now, raw = dt) {
    this.adapt(raw); const t = now / 1000, { s } = v, spots = {}, seen = new Set();
    this.world.update(t, dt); this.cheer = Math.max(0, this.cheer - dt);
    const crowd = v.crowd.slice(0, 16), gap = Math.min(1.25, 15 / Math.max(1, crowd.length));
    crowd.forEach((m, i) => {
      const p = this.person(m.id, m.look, -1, seen), side = i % 2 ? 1 : -1, x = side * (1.1 + Math.floor(i / 2) * gap); // chừa giữa cho cột lưới
      p.root.position.set(x, 0, -7.7 - (i % 2) * 0.25); p.root.scale.setScalar(0.92);
      p.pose({ yaw: s ? Math.atan2(v.ball.x - x, v.ball.z + 7.7) * 0.8 : 0, cheer: this.cheer > 0, clap: !!s && Math.sin(t * 0.5 + i * 2.4) > 0.72, t: t + i * 0.37 }, dt);
      if (this.lite) p.line.visible = false;
      spots[m.id] = { x, y: 1.95, z: -7.7, name: m.name, crowd: true };
    });
    // điểm quyết định: một đội chỉ còn thiếu 1 điểm
    this.mp = s && s.phase !== 'over' ? [0, 1].find((q) => s.score[q] >= s.target - 1 && s.score[q] > s.score[1 - q]) : undefined;
    const dark = this.mp === undefined ? 0 : 1; this.drama += (dark - this.drama) * (1 - Math.exp(-dt * 2.6)); if (Math.abs(dark - this.drama) < 0.004) this.drama = dark; this.world.drama(this.drama);
    if (s) this.match(v, dt, t, spots, seen);
    else { this.auras.count = 0; this.auraOn = [0, 0]; this.heat = 0; } if (!s) for (const m of [this.halo, this.ball, this.under, this.spot, this.spotIn, this.closing, this.mine, ...this.aims]) m.visible = false;
    for (const [id, p] of this.people) if (!seen.has(id)) { p.dispose(); this.people.delete(id); }
    this.camera(v, dt, t); this.fxFrame(v, dt); this.gl.render(this.scene, this.cam); this.hud(v, dt, spots);
  }
  match(v, dt, t, spots, seen) {
    const { s, me, looks, names, ball: b } = v, done = s.phase === 'point' || s.phase === 'over', winTeam = s.phase === 'over' ? s.winner : s.serveTeam;
    this.mine.visible = false;
    for (const p of v.players) {
      const ch = this.person(p.id, looks[p.id] ?? DEF, p.team, seen), speed = Math.hypot(p.vx, p.vz), win = done && p.team === winTeam, busy = p.charge > 0 || p.swing > 0;
      ch.root.position.set(p.x, p.y, p.z); ch.root.scale.setScalar(1.12);
      const face = p.dive || p.recover > 5 || (speed > 1 && !busy && p.y < 0.1) ? Math.atan2(p.fx, p.fz) : done ? (v.side ? 0 : -fwd(p.team) * Math.PI / 2) : Math.atan2(busy || p.y > 0.1 ? fwd(p.team) : b.x - p.x, busy || p.y > 0.1 ? 0 : b.z - p.z);
      const dx = b.x - p.x, dz = b.z - p.z, serving = s.phase === 'serve' && p.id === s.servePid;
      let turn = Math.atan2(dx, dz) - (ch.st.yaw ?? face); turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      ch.pose({ yaw: face, speed, vy: p.y > 0.02 ? p.vy : 0, air: p.y > 0.05 && !p.dive, ready: s.phase === 'rally' || s.phase === 'serve', serve: serving, charge: p.charge / CHARGE_MAX, swing: p.y > 0.15 ? (p.swing > 0 && p.swing <= 4) || (!p.swing && p.swingCd > 11 && p.swingCd <= 18) : p.swing > 0 || p.swingCd > 11, up: p.y > 0.15 && (p.swing > 4 || (!p.swing && p.swingCd > 18)), set: p.arm > 0 && (b.y - p.y > 1.4 || Math.hypot(dx, dz) > 1.6), low: b.y - p.y < 1.4, // bóng thấp thì đỡ bằng cẳng tay
        block: p.y > 0.1 && !p.dive && !busy && s.phase === 'rally' && Math.abs(p.x) < 1.8 && (b.lastTeam !== p.team || s.tick - b.lastTick < 14),
        dive: p.dive > 0 || p.recover > 9, kneel: p.recover > 0, cheer: win && speed < 1, sad: done && !win, t, eye: done ? null : [Math.max(-0.8, Math.min(0.8, turn)), Math.max(-0.6, Math.min(0.35, -Math.atan2(b.y - p.y - 1.4, Math.hypot(dx, dz) + 0.6)))] }, dt);
      if (ch.stepped && p.y < 0.05) { const f = ch.st.yaw; this.mark(p.x + Math.cos(f) * 0.13 * ch.stepped, p.z - Math.sin(f) * 0.13 * ch.stepped, 0.085, 0.16, f, 0.15, 7); if (speed > 4.5) this.burst({ x: p.x, y: 0.05, z: p.z }, 2 + Math.round((p.run ?? 0) / 5), '#e6be7c', 1.3 + (p.run ?? 0) * 0.04, { g: 9, r: 0.045, life: 0.4 }); }
      if (p.dive > 0 && p.y < 0.12 && Math.hypot(p.x - (ch.slideX ?? 99), p.z - (ch.slideZ ?? 99)) > 0.08) { ch.slideX = p.x; ch.slideZ = p.z; this.mark(p.x, p.z, 0.2, 0.42, Math.atan2(p.fx, p.fz), 0.05, 6); }
      spots[p.id] = { x: p.x, y: p.y + 2.1, z: p.z, name: names[p.id] ?? '', team: p.team, charge: p.charge / CHARGE_MAX };
      if (p.id === me) { this.flash(this.mine, true, p.x, p.z, 0.03); this.mine.material.color.set(TEAM[p.team].main); }
    }
    this.ball.visible = true; this.ball.position.set(b.x, b.y, b.z);
    const rally = s.rally ?? 0, warm = s.phase === 'rally' ? Math.max(0, Math.min(1, (rally - 2) / 11)) : 0; this.heat += (warm - this.heat) * (1 - Math.exp(-dt * 6));
    if (rally !== this.seenRally) { this.seenRally = rally; this.pop = 1; }
    const shine = Math.max(this.heat * 0.95, this.drama * 0.8) * (0.88 + 0.12 * Math.sin(t * 9)); this.halo.visible = shine > 0.03;
    if (this.halo.visible) { this.halo.position.copy(this.ball.position); this.halo.scale.setScalar(BALL_R * 5.2); this.halo.material.opacity = shine; heatColor(this.halo.material.color, this.heat); if (this.heat < 0.15) this.halo.material.color.set('#fff3c4'); }
    let na = 0; for (const q of [0, 1]) this.auraOn[q] += ((s.streak >= 3 && s.streakTeam === q ? 1 : 0) - this.auraOn[q]) * (1 - Math.exp(-dt * 5));
    for (const p of v.players) {
      const k = this.auraOn[p.team]; if (k < 0.03 || na > 6) continue;
      const size = k * (1.02 + 0.06 * Math.sin(t * 5 + p.x)) * Math.max(0.6, 1 - p.y * 0.2);
      for (const [spin, sc, c] of [[t * 1.1, 1, TEAM[p.team].main], [-t * 1.7, 0.72, '#ffe27a']]) { this.auras.setMatrixAt(na, this.m.compose(this.v.set(p.x, 0.02 + (na % 2) * 0.004, p.z), this.q.setFromAxisAngle(this.v2.set(0, 1, 0), spin), this.v3.set(size * sc, 1, size * sc))); this.auras.setColorAt(na++, this.col.set(c)); }
      if (!this.lite && Math.random() < dt * 9) { const a = Math.random() * TAU; this.parts.push({ x: p.x + Math.cos(a) * 0.65, y: 0.06, z: p.z + Math.sin(a) * 0.65, vx: 0, vy: 1.1 + Math.random(), vz: 0, r: 0.045, col: Math.random() < 0.5 ? '#ffe27a' : TEAM[p.team].main, life: 0.8, max: 0.8, g: 0 }); }
    }
    this.auras.count = na; if (na) { this.auras.instanceMatrix.needsUpdate = true; this.auras.instanceColor.needsUpdate = true; }
    const mine = v.players.find((p) => p.id === me);
    this.ball.glow.visible = !!mine && s.phase === 'rally' && s.ball.ghost !== mine.team && mayTouch(s, mine) && inReach(mine, b);
    this.leave = !!mine && s.phase === 'rally' && !mayTouch(s, mine) && b.x * fwd(mine.team) < 0 && s.ball.vy < 0 && Math.hypot(b.x - mine.x, b.z - mine.z) < 1.8 && landing(s.ball).x * fwd(mine.team) < 0; // bóng rơi về phía mình mà mình vừa chạm xong
    this.flash(this.under, true, b.x, b.z, 0.022, Math.max(0.55, 1.25 - b.y * 0.1));
    for (const m of this.aims) m.visible = false;
    const l = s.phase === 'rally' ? landing(s.ball) : null; // tính từ bóng thật, không phải bóng đã làm mượt để vẽ, nên vòng đứng yên
    this.land = l;
    if (l) {
      const col = !l.in ? '#d0342c' : l.x < 0 ? TEAM[0].dark : TEAM[1].dark;
      this.flash(this.spot, true, l.x, l.z, 0.032); this.flash(this.spotIn, true, l.x, l.z, 0.026); this.flash(this.closing, true, l.x, l.z, 0.036, 0.54 + Math.min(80, l.t) * 0.015);
      for (const m of [this.spot, this.spotIn, this.closing]) m.material.color.set(col);
    } else {
      this.spot.visible = this.spotIn.visible = this.closing.visible = false;
      if (mine && s.phase === 'serve' && s.servePid === me) { // vòng là vùng bóng có thể rơi: xanh là chắc, đỏ là dễ hụt
        const a = serveShot(s, mine), risk = Math.min(1, a.miss / 0.4); this.col.set('#0c8f4c').lerp(this.col2.set('#f08a00'), Math.min(1, risk * 2)); if (risk > 0.5) this.col.lerp(this.col2.set('#d0201c'), risk * 2 - 1);
        this.flash(this.aimIn, true, a.x, a.z, 0.03, a.r); this.flash(this.aimEdge, true, a.x, a.z, 0.03, a.r); this.flash(this.aimDot, true, a.x, a.z, 0.03);
        this.aimIn.material.color.copy(this.col); this.aimEdge.material.color.copy(this.col);
      }
    }
    const vel = Math.hypot(s.ball.vx, s.ball.vy, s.ball.vz); this.hot = s.phase === 'rally' ? Math.max(0, Math.min(1, (vel - SMASH_V + 0.8) / 5)) : 0;
    this.v.set(s.ball.vz, 0, -s.ball.vx); const sp = this.v.length();
    if (sp > 0.2 && !s.freeze) this.spin.premultiply(this.q.setFromAxisAngle(this.v.normalize(), sp * dt * 1.1));
    if (vel > 1) { this.v.set(s.ball.vx, s.ball.vy, s.ball.vz).divideScalar(vel); this.ball.quaternion.setFromUnitVectors(this.v2.set(0, 0, 1), this.v); for (const r of this.rings) if (r.fresh && r.life > 0) { r.quaternion.copy(this.ball.quaternion); r.fresh = false; } }
    const pull = s.freeze ? -0.28 : this.hot * 0.42; this.ball.scale.set(1 - pull * 0.35, 1 - pull * 0.35, 1 + pull); // khựng lại thì bẹp, bay nhanh thì dài ra
    this.core.quaternion.copy(this.q.copy(this.ball.quaternion).invert()).multiply(this.spin);
    heatColor(this.tone, this.heat); if (this.heat < 0.24) this.tone.lerp(this.col2.set('#ffe680'), 1 - this.heat / 0.24); if (this.hot > 0.1) this.tone.lerp(this.col2.set('#ff8a1f'), this.hot * Math.max(0, 1 - this.heat * 1.6));
    this.dye.copy(this.tone); if (this.heat < 0.24) this.dye.lerp(this.col2.set('#ffb81f'), (1 - this.heat / 0.24) * (1 - this.hot * 0.6)); // bụi sao luôn đậm hơn để nổi trên cát
    if (!s.freeze) {
      const T0 = this.trail, l0 = T0.at(-1), run = s.phase === 'rally', p = { x: b.x, y: b.y, z: b.z, at: t, h: run ? Math.max(0.3, this.hot, this.heat * 0.85) : 0, r: this.tone.r, g: this.tone.g, b: this.tone.b };
      const gone = l0 ? Math.hypot(l0.x - b.x, l0.y - b.y, l0.z - b.z) : 0; if (gone > 3) T0.length = 0;
      else if (run && l0) { this.shed += gone * (1.1 + p.h * 2.6); if (this.shed > 1) { const n = Math.min(4, Math.floor(this.shed)); this.shed %= 1; this.spark(b, n, 0.7); } }
      // Đuôi dài theo thời gian chứ không theo số khung hình, để máy 60 hay 144 hình/giây đều như nhau
      if (T0.length > 1 && l0 && t - T0.at(-2).at < 1 / 66) T0[T0.length - 1] = { ...p, at: l0.at }; else T0.push(p);
      while (T0.length > TRAIL || (T0.length && t - T0[0].at > 0.44)) T0.shift();
    }
  }
  fxFrame(v, dt) {
    let n = 0;
    for (const p of this.parts) {
      p.life -= dt; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.03) { p.y = 0.03; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
      if (p.life > 0 && n < PARTS) { const r = p.r * Math.min(1, (p.life / p.max) * 2); this.partMesh.setMatrixAt(n, this.m.makeScale(r, r, r).setPosition(p.x, p.y, p.z)); this.partMesh.setColorAt(n++, this.col.set(p.col)); }
    }
    this.parts = this.parts.filter((p) => p.life > 0); this.partMesh.count = n; this.partMesh.instanceMatrix.needsUpdate = true; this.partMesh.instanceColor.needsUpdate = true;
    // vệt bóng
    this.clock += dt; const N = this.trail.length, tail = this.tail; this.ribbon.visible = !!v.s && N > 2; this.ribbon.material.uniforms.t.value = this.clock % 1000;
    if (this.ribbon.visible) {
      let far = 0;
      for (let i = TRAIL - 1; i >= 0; i--) {
        const j = Math.min(i, N - 1), p = this.trail[j], q = this.trail[Math.min(j + 1, N - 1)], o = this.trail[Math.max(0, j - 1)], k = j / (N - 1); if (i < N - 1) far += Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
        this.v.set(q.x - o.x, q.y - o.y, q.z - o.z); this.v2.copy(this.cam.position).sub(this.v3.set(p.x, p.y, p.z)); this.v.cross(this.v2).normalize().multiplyScalar(BALL_R * 1.75);
        for (const e of [0, 1]) { const g = e ? -1 : 1, m = i * 2 + e; tail.pos.setXYZ(m, p.x + this.v.x * g, p.y + this.v.y * g, p.z + this.v.z * g); tail.u.setXYZW(m, k, g, far, p.h); tail.tint.setXYZ(m, p.r, p.g, p.b); }
      }
      tail.pos.needsUpdate = tail.u.needsUpdate = tail.tint.needsUpdate = true;
    }
    // bụi sao: rơi chậm dần, nhấp nháy rồi tắt
    n = 0; const D = this.dust, drag = Math.exp(-dt * 2.4);
    for (const p of this.sparks) {
      p.life -= dt; if (p.life <= 0) continue; p.vx *= drag; p.vz *= drag; p.vy = p.vy * drag - p.g * dt; p.x += p.vx * dt; p.y = Math.max(0.06, p.y + p.vy * dt); p.z += p.vz * dt;
      const k = p.life / p.max; D.pos.setXYZ(n, p.x, p.y, p.z); D.tint.setXYZW(n, p.r0, p.g0, p.b0, Math.min(1, k * 2.2)); D.size.setX(n++, p.r * (0.45 + 0.55 * k) * (this.calm ? 1 : 0.75 + 0.35 * Math.sin(this.clock * 16 + p.w)));
    }
    this.sparks = this.sparks.filter((p) => p.life > 0); this.dustMesh.geometry.setDrawRange(0, n); this.dustMesh.visible = n > 0; this.dustMesh.material.uniforms.h.value = this.gl.domElement.height / 2; if (n) D.pos.needsUpdate = D.tint.needsUpdate = D.size.needsUpdate = true;
    for (const r of this.rings) { if ((r.life -= dt) <= 0) { r.visible = false; continue; } const k = 1 - r.life / r.max; r.visible = true; r.scale.setScalar(0.25 + r.size * (1 - (1 - k) ** 3)); r.material.opacity = (1 - k) * 0.75; }
    const st = this.star; st.life -= dt; st.visible = st.life > 0; if (st.visible) { st.quaternion.copy(this.cam.quaternion).multiply(this.q.setFromAxisAngle(this.v.set(0, 0, 1), st.turn)); st.scale.setScalar(st.size * Math.min(1, st.life * 14)); }
    // dấu trên cát
    n = 0; for (const m of this.marks) { m.life -= dt; if (m.life <= 0) continue; const d = 1 - m.dark * Math.min(1, m.life / 1.5); this.m.compose(this.v.set(m.x, 0.009, m.z), this.q.setFromAxisAngle(this.v2.set(0, 1, 0), m.yaw), this.v3.set(m.sx, 1, m.sz)); this.markMesh.setMatrixAt(n, this.m); this.markMesh.setColorAt(n++, this.col.setRGB(d, d * 0.985, d * 0.95)); }
    this.marks = this.marks.filter((m) => m.life > 0); this.markMesh.count = n; if (n) { this.markMesh.instanceMatrix.needsUpdate = true; this.markMesh.instanceColor.needsUpdate = true; }
    n = 0; if (!this.world.sun.castShadow) for (const p of this.people.values()) { if (n >= 24) break; const o = p.root.position, k = Math.max(0.5, 1 - o.y * 0.25); this.blobs.setMatrixAt(n, this.m.makeScale(0.42 * k, 1, 0.36 * k).setPosition(o.x, 0.014, o.z)); this.blobs.setColorAt(n++, this.col.set(INK)); }
    this.blobs.count = n; if (n) { this.blobs.instanceMatrix.needsUpdate = true; this.blobs.instanceColor.needsUpdate = true; }
    this.lines = Math.max(0, this.lines - dt * 3.2);
  }
  camera(v, dt, t) {
    const mine = v.s && v.players.find((p) => p.id === v.me); let to, at, rate = 5;
    if (mine) { // sau lưng đội mình
      const f = fwd(mine.team), depth = -mine.x * f, high = Math.max(0, v.ball.y - 3.5);
      to = [-f * Math.max(17.3, depth + 8.4), 6.7 + high * 0.12, mine.z * 0.45]; at = [f * 0.6, 1.1 + high * 0.38, mine.z * 0.25 + v.ball.z * 0.12];
      if (v.s.phase === 'serve' && v.s.servePid === v.me) { to = [-f * 18.4, 13, mine.z * 0.3]; at = [-f * 0.3, 0, mine.z * 0.15]; } // mình phát: nhìn từ trên cao cho thấy rõ sân bên kia mà nhắm
    } else if (v.s) { to = [v.ball.x * 0.22, 5.9, 15]; at = [v.ball.x * 0.35, 1.7 + Math.max(0, v.ball.y - 3) * 0.25, -0.5]; rate = 3; } // khán giả: nhìn từ cạnh sân
    else { to = [Math.sin(t * 0.07) * 13, 5.4, 15 + Math.cos(t * 0.07) * 2]; at = [0, 2.1, 0]; rate = 1.2; }
    const cut = this.view !== (mine ? 'p' + mine.team : v.s ? 's' : 'l'); this.view = mine ? 'p' + mine.team : v.s ? 's' : 'l';
    const k = cut ? 1 : 1 - Math.exp(-dt * rate);
    this.pos ??= new T.Vector3(); this.pos.lerp(this.v.set(...to), k); this.look.lerp(this.v.set(...at), k);
    this.punch = this.punch > 0.01 ? this.punch * Math.exp(-dt * 7) : 0; const fov = this.fov * (1 - (this.calm ? 0 : this.punch * 0.07)); if (Math.abs(fov - this.cam.fov) > 0.01) { this.cam.fov = fov; this.cam.updateProjectionMatrix(); } // zoom giật vào khi đập mạnh
    this.shake = this.shake > 0.005 ? this.shake * Math.exp(-dt * 8) : 0; const q = this.calm ? 0 : this.shake;
    this.cam.position.copy(this.pos).add(this.v.set((Math.random() - 0.5) * q, (Math.random() - 0.5) * q * 1.6, (Math.random() - 0.5) * q)); this.cam.lookAt(this.look); this.cam.updateMatrixWorld();
  }

  // ---------- chữ trên màn hình ----------
  at(p) { this.v.set(p.x, p.y, p.z).project(this.cam); return { x: (this.v.x + 1) / 2 * this.hw, y: (1 - this.v.y) / 2 * this.hh, ok: this.v.z < 1 }; }
  big(c, t, x, y, size, col) { c.font = `900 ${size}px ${FONT}`; c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = size / 5; c.strokeStyle = INK; c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y); }
  tag(c, text, x, y, bg, fg, size) { c.font = `700 ${size}px "Segoe UI",Roboto,sans-serif`; c.textAlign = 'center'; const w = c.measureText(text).width + size; c.fillStyle = bg; c.beginPath(); c.roundRect(x - w / 2, y - size, w, size * 1.4, size * 0.45); c.fill(); c.fillStyle = fg; c.fillText(text, x, y); return w; }
  hud(v, dt, spots) {
    const { c } = this, { s, me, names, hold } = v, cx = this.hw / 2;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.hudCv.width, this.hudCv.height); c.setTransform(this.hk, 0, 0, this.hk, 0, 0);
    if (this.lines > 0 && !this.calm && s) { // vạch tốc độ quanh màn hình
      const R0 = Math.hypot(cx, this.hh / 2), my = this.hh / 2; c.fillStyle = `rgba(255,255,255,${this.lines * 0.55})`; c.beginPath();
      for (let i = 0; i < 34; i++) { const a = (i / 34) * TAU + Math.sin(i * 7.7) * 0.07, w = 0.012 + (i % 3) * 0.008, d = R0 * (0.72 + 0.16 * Math.sin(i * 5.1) + (1 - this.lines) * 0.2); c.moveTo(cx + Math.cos(a) * d, my + Math.sin(a) * d); c.lineTo(cx + Math.cos(a - w) * R0 * 1.1, my + Math.sin(a - w) * R0 * 1.1); c.lineTo(cx + Math.cos(a + w) * R0 * 1.1, my + Math.sin(a + w) * R0 * 1.1); }
      c.fill();
    }
    const used = []; // tên khán giả chồng lên nhau thì chỉ hiện một
    for (const [id, p] of Object.entries(spots)) {
      const q = this.at(p); p.sx = q.x; p.sy = q.y; if (!q.ok) continue;
      if (p.crowd) { if (s) continue; c.font = '700 13px "Segoe UI",Roboto,sans-serif'; const h = c.measureText(p.name).width / 2 + 8; if (used.some((u) => Math.abs(u.x - q.x) < u.h + h && Math.abs(u.y - q.y) < 17)) continue; used.push({ x: q.x, y: q.y, h }); this.tag(c, p.name, q.x, q.y, '#ffffffb8', INK, 13); }
      else {
        if (id !== me) this.tag(c, p.name, q.x, q.y, '#ffffffc8', INK, 15); // mình thì đã có vòng tròn dưới chân
        if (p.charge > 0.12) { c.fillStyle = INK; c.beginPath(); c.roundRect(q.x - 42, q.y + 12, 84, 14, 7); c.fill(); c.fillStyle = p.charge >= 1 ? '#ff4b3a' : '#ffd34d'; c.beginPath(); c.roundRect(q.x - 39, q.y + 15, 78 * p.charge, 8, 4); c.fill(); }
      }
    }
    for (const e of this.emos) { e.life -= dt / 2; const p = spots[e.id]; if (!p) continue; c.globalAlpha = Math.max(0, Math.min(1, e.life * 3)); c.font = '46px "Segoe UI Emoji","Noto Color Emoji",sans-serif'; c.textAlign = 'center'; c.fillStyle = '#000'; c.fillText(e.e, p.sx + e.dx, p.sy - 24 - (1 - e.life) * 80); }
    this.emos = this.emos.filter((e) => e.life > 0);
    for (const e of this.texts) { e.life -= dt * 1.1; e.y += dt; const q = this.at(e); c.globalAlpha = Math.max(0, Math.min(1, e.life * 2)); this.big(c, e.t, q.x, q.y, 32, e.col); }
    this.texts = this.texts.filter((e) => e.life > 0); c.globalAlpha = 1;
    if (!s) return;
    if (this.land && !this.land.in) { const q = this.at({ x: this.land.x, y: 0, z: this.land.z }); c.lineCap = 'round'; for (const [w, col] of [[11, INK], [6, '#ff6b5a']]) { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); c.moveTo(q.x - 11, q.y - 8); c.lineTo(q.x + 11, q.y + 8); c.moveTo(q.x + 11, q.y - 8); c.lineTo(q.x - 11, q.y + 8); c.stroke(); } c.lineCap = 'butt'; } // dấu X: bóng sẽ ra ngoài
    const q = this.at(v.ball); // bóng khuất khỏi màn hình thì có mũi tên chỉ
    if (q.y < 0) { const x = Math.max(30, Math.min(this.hw - 30, q.x)); c.beginPath(); c.moveTo(x, 104); c.lineTo(x - 16, 130); c.lineTo(x + 16, 130); c.closePath(); c.fillStyle = '#ffd34d'; c.fill(); c.lineWidth = 4; c.strokeStyle = INK; c.stroke(); }
    for (const t of [0, 1]) {
      const d = t ? 1 : -1, x = cx + d * 98; c.fillStyle = INK; c.beginPath(); c.roundRect(x - 54, 14, 108, 76, 16); c.fill(); c.fillStyle = TEAM[t].main; c.beginPath(); c.roundRect(x - 49, 19, 98, 66, 12); c.fill();
      c.fillStyle = '#fff'; c.font = `900 50px ${FONT}`; c.textAlign = 'center'; c.fillText(s.score[t], x, 70);
      const used = s.phase === 'rally' && s.ball.lastTeam === t && s.ball.ghost !== t ? s.ball.touches : 0;
      for (let i = 0; i < MAX_TOUCHES; i++) { c.beginPath(); c.arc(x + d * (78 + i * 22), 52, 7.5, 0, TAU); c.fillStyle = i < used ? '#ffd34d' : '#ffffffb0'; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke(); }
    }
    c.fillStyle = this.drama > 0.5 ? '#ffffff' : INK; c.textAlign = 'center'; c.font = '700 17px "Segoe UI",Roboto,sans-serif'; c.fillText(`tới ${s.target}`, cx, 58);
    if (this.banner) {
      const b = this.banner; b.life -= dt; const k = Math.min(1, (1.7 - b.life) * 7); c.globalAlpha = Math.max(0, Math.min(1, b.life * 3));
      this.big(c, `${TEAM[b.team].name.toUpperCase()} +1`, cx, 160, 44 * (1.5 - 0.5 * k), TEAM[b.team].light); if (b.sub) this.big(c, b.sub, cx, 194, 20, '#fff');
      c.globalAlpha = 1; if (b.life <= 0) this.banner = null;
    }
    if (hold) {
      if (hold.r === 'start') this.big(c, hold.left || 1, cx, this.hh * 0.42, 130, '#ffd34d');
      else { this.big(c, `${hold.name} bị rớt mạng`, cx, 215, 40, '#fff'); this.big(c, `Chờ vào lại: ${hold.left}s`, cx, 260, 26, '#ffd34d'); }
    } else if (s.phase === 'serve' && s.servePid === me) {
      this.serving = true;
      if (v.players.find((p) => p.id === me)?.foot) this.big(c, 'Dẫm vạch, lùi lại', cx, 150, 26, '#ff9c8f');
      else if ((this.taught ?? 0) < 2) this.big(c, this.touch ? 'Giữ ĐÁNH, kéo cần để nhắm, thả để phát' : 'Giữ C, bấm mũi tên để nhắm, thả để phát', cx, 150, 26, '#fff'); // chỉ nhắc 2 lần đầu
      if (s.timer < 180) this.big(c, Math.ceil(s.timer / 60), cx, 195, 36, '#ffd34d');
    }
    else if (this.leave && s.phase === 'rally') this.big(c, 'Nhường đồng đội', cx, 150, 26, '#ff9c8f');
    if (this.serving && s.phase === 'rally') { this.serving = false; this.taught = (this.taught ?? 0) + 1; }
    this.pop = Math.max(0, this.pop - dt * 5);
    if (s.phase === 'rally' && s.rally >= 6 && !this.leave) this.big(c, s.rally, cx, 128, (22 + this.heat * 10) * (1 + this.pop * 0.25), '#' + heatColor(this.col, this.heat).getHexString());
  }
}
