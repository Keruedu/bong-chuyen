import * as T from '/lib/three.module.js';
import { LEN, WID, BALL_R, CHARGE_MAX, MAX_TOUCHES, SMASH_V, fwd, landing, inReach } from '/shared/sim.js';
import { Character, makeBall, TEAM, INK } from './models.js';
import { buildWorld } from './world.js';

export { TEAM };
const FONT = '"Segoe UI Black","Segoe UI",Roboto,system-ui,sans-serif', TAU = Math.PI * 2;
const PARTS = 260, TRAIL = 16;
const DEF = { skin: 0, hair: 0, hairColor: 0, face: 0, hat: 0 };

export class Renderer {
  constructor(canvas, hud) {
    this.gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = T.PCFShadowMap;
    this.hudCv = hud; this.c = hud.getContext('2d');
    this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(48, 1, 0.1, 400); this.cam.position.set(0, 9, 18);
    this.look = new T.Vector3(0, 1.2, 0); this.world = buildWorld(this.scene);
    this.people = new Map(); this.quality = 1; this.slow = 0; this.lock = new URLSearchParams(location.search).has('net'); // ?net: luôn giữ nét cao
    this.ball = makeBall(BALL_R); this.ball.visible = false; this.scene.add(this.ball); this.spin = new T.Vector3();
    const ground = (geo, color, opacity) => { const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.visible = false; this.scene.add(m); return m; };
    this.under = ground(new T.CircleGeometry(0.3, 24), INK, 0.42); this.spot = ground(new T.RingGeometry(0.42, 0.54, 40), '#ffffff', 0.95);
    this.spotIn = ground(new T.CircleGeometry(0.42, 32), '#ffffff', 0.25); this.closing = ground(new T.RingGeometry(0.93, 1, 48), '#ffffff', 0.8);
    this.mine = ground(new T.RingGeometry(0.42, 0.5, 36), '#ffffff', 0.9);
    const inst = (geo, n) => { const m = new T.InstancedMesh(geo, new T.MeshBasicMaterial({ transparent: true }), n); m.frustumCulled = false; m.count = 0; m.setColorAt(0, new T.Color()); this.scene.add(m); return m; };
    this.partMesh = inst(new T.SphereGeometry(1, 7, 5), PARTS); this.trailMesh = inst(new T.SphereGeometry(1, 10, 8), TRAIL); this.trailMesh.material.opacity = 0.6; this.trailMesh.material.depthWrite = false;
    this.parts = []; this.trail = []; this.emos = []; this.texts = []; this.shake = 0; this.cheer = 0;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; this.touch = false;
    this.m = new T.Matrix4(); this.v = new T.Vector3(); this.q = new T.Quaternion(); this.col = new T.Color();
    this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() {
    const w = innerWidth, h = innerHeight; if (!w || !h) return;
    const cap = Math.sqrt((1920 * 1080) / (w * h)), d = Math.min(devicePixelRatio || 1, 2, cap);
    this.gl.setPixelRatio(d * this.quality); this.gl.setSize(w, h, false);
    this.cam.aspect = w / h; this.cam.fov = w / h > 1.5 ? 48 : w / h > 1 ? 56 : 74; this.cam.updateProjectionMatrix();
    this.u = Math.min(1.5, Math.max(0.52, Math.min(w / 1280, h / 720))); this.hw = w / this.u; this.hh = h / this.u; // đơn vị vẽ chữ
    const hd = Math.min(devicePixelRatio || 1, 2); this.hudCv.width = w * hd; this.hudCv.height = h * hd; this.hk = hd * this.u;
  }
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
  fx(e, names) {
    if (e.k === 'smash') { this.burst(e, 22, '#ffd34d', 7); this.burst(e, 12, '#ffffff', 5); this.shake = Math.max(this.shake, 0.12 + (e.v - SMASH_V) * 0.016); }
    else if (e.k === 'block') { this.burst(e, 16, '#ffffff', 5); this.shake = Math.max(this.shake, 0.14); this.say('CHẮN!', e, '#fff'); }
    else if (e.k === 'dig') { this.burst(e, 9, '#ffffff', 3.5); this.say('CỨU BÓNG!', e, '#fff'); }
    else if (e.to) { this.burst(e, 9, '#8fe3c0', 3, { r: 0.06 }); this.say('CHUYỀN!', e, '#b8f5d8'); }
    else if (e.k === 'bump' || e.k === 'pass' || e.k === 'serve') this.burst(e, 6, '#ffffff', 2.4, { r: 0.05 });
    else if (e.k === 'dive') this.burst(e, 16, '#e6be7c', 3.2, { g: 11 });
    else if (e.k === 'land') { this.burst(e, 7, '#e6be7c', 1.8, { g: 9, r: 0.05 }); this.squash(e.pid, 0.8); }
    else if (e.k === 'jump') { this.burst(e, 6, '#e6be7c', 1.6, { g: 9, r: 0.05 }); this.squash(e.pid, 1.18); }
    else if (e.k === 'point') {
      if (e.why !== 'touches') this.burst(e, 32, '#e6be7c', 5.5, { g: 13, up: 1.5, r: 0.09, life: 1 });
      this.shake = Math.max(this.shake, 0.12); this.cheer = 1.7;
      this.banner = { team: e.team, life: 1.7, sub: e.why === 'touches' ? 'Đối phương chạm quá 3 lần' : e.why === 'out' ? 'Bóng ra ngoài' : e.pid && names[e.pid] ? `${names[e.pid]} ghi điểm` : '' };
    } else if (e.k === 'over') { this.cheer = 9; for (let i = 0; i < 160; i++) this.parts.push({ x: (Math.random() - 0.5) * 18, y: 6 + Math.random() * 7, z: (Math.random() - 0.5) * 12, vx: (Math.random() - 0.5) * 1.5, vy: -1, vz: (Math.random() - 0.5) * 1.5, r: 0.09, col: [TEAM[e.team].main, '#ffffff', '#ffd34d', TEAM[e.team].light][i % 4], life: 6, max: 6, g: 0.7 }); }
  }
  say(t, e, col) { this.texts.push({ t, x: e.x, y: e.y + 0.6, z: e.z, col, life: 1 }); }
  squash(id, v) { const p = this.people.get(id); if (p) p.st.sy = v; }
  emoji(id, e) { this.emos.push({ id, e, life: 1, dx: (Math.random() - 0.5) * 30 }); if (this.emos.length > 40) this.emos.shift(); }
  reset() { this.trail = []; this.banner = null; }
  person(id, look, team, seen) {
    seen.add(id); const key = JSON.stringify([look, team]); let p = this.people.get(id);
    if (p && p.key !== key) { p.dispose(); p = null; }
    if (!p) { p = new Character(look, team); this.people.set(id, p); this.scene.add(p.root); }
    return p;
  }
  flash(mesh, on, x, z, y, scale = 1) { mesh.visible = on; if (on) { mesh.position.set(x, y, z); mesh.scale.setScalar(scale); } }

  // ---------- khung hình ----------
  frame(v, dt, now, raw = dt) {
    this.adapt(raw); const t = now / 1000, { s } = v, spots = {}, seen = new Set();
    this.world.update(t); this.cheer = Math.max(0, this.cheer - dt);
    const crowd = v.crowd.slice(0, 16), gap = Math.min(1.25, 15 / Math.max(1, crowd.length));
    crowd.forEach((m, i) => {
      const p = this.person(m.id, m.look, -1, seen), side = i % 2 ? 1 : -1, x = side * (1.1 + Math.floor(i / 2) * gap); // chừa giữa cho cột lưới
      p.root.position.set(x, 0, -7.7 - (i % 2) * 0.25); p.root.scale.setScalar(0.92);
      p.pose({ yaw: s ? Math.atan2(v.ball.x - x, v.ball.z + 7.7) * 0.8 : 0, cheer: this.cheer > 0, t: t + i * 0.37 }, dt);
      spots[m.id] = { x, y: 1.75, z: -7.7, name: m.name, crowd: true };
    });
    if (s) this.match(v, dt, t, spots, seen);
    else for (const m of [this.ball, this.under, this.spot, this.spotIn, this.closing, this.mine]) m.visible = false;
    for (const [id, p] of this.people) if (!seen.has(id)) { p.dispose(); this.people.delete(id); }
    this.fxFrame(dt); this.camera(v, dt, t); this.gl.render(this.scene, this.cam); this.hud(v, dt, spots);
  }
  match(v, dt, t, spots, seen) {
    const { s, me, looks, names, ball: b } = v, done = s.phase === 'point' || s.phase === 'over', winTeam = s.phase === 'over' ? s.winner : s.serveTeam;
    this.mine.visible = false;
    for (const p of v.players) {
      const ch = this.person(p.id, looks[p.id] ?? DEF, p.team, seen), speed = Math.hypot(p.vx, p.vz), win = done && p.team === winTeam, busy = p.charge > 0 || p.swing > 0;
      ch.root.position.set(p.x, p.y, p.z); ch.root.scale.setScalar(1.12);
      const face = p.dive || p.recover > 5 || (speed > 1 && !busy && p.y < 0.1) ? Math.atan2(p.fx, p.fz) : done ? (v.side ? 0 : -fwd(p.team) * Math.PI / 2) : Math.atan2(busy || p.y > 0.1 ? fwd(p.team) : b.x - p.x, busy || p.y > 0.1 ? 0 : b.z - p.z);
      ch.pose({ yaw: face, speed, air: p.y > 0.05, charge: p.charge / CHARGE_MAX, swing: p.swing > 0 || p.swingCd > 11, set: p.arm > 0, dive: p.dive > 0 || p.recover > 7, cheer: win && speed < 1, sad: done && !win, t }, dt);
      spots[p.id] = { x: p.x, y: p.y + 1.95, z: p.z, name: names[p.id] ?? '', team: p.team, charge: p.charge / CHARGE_MAX };
      if (p.id === me) { this.flash(this.mine, true, p.x, p.z, 0.03); this.mine.material.color.set(TEAM[p.team].main); }
    }
    this.ball.visible = true; this.ball.position.set(b.x, b.y, b.z);
    this.v.set(s.ball.vz, 0, -s.ball.vx); const sp = this.v.length();
    if (sp > 0.2 && !s.freeze) this.ball.quaternion.premultiply(this.q.setFromAxisAngle(this.v.normalize(), sp * dt * 1.1));
    const mine = v.players.find((p) => p.id === me);
    this.ball.glow.visible = !!mine && s.phase === 'rally' && s.ball.ghost !== mine.team && inReach(mine, b);
    this.flash(this.under, true, b.x, b.z, 0.022, Math.max(0.55, 1.25 - b.y * 0.1));
    const l = s.phase === 'rally' ? landing({ ...s.ball, x: b.x, y: b.y, z: b.z }) : null; this.land = l;
    if (l) {
      const col = !l.in ? '#d0342c' : l.x < 0 ? TEAM[0].dark : TEAM[1].dark;
      this.flash(this.spot, true, l.x, l.z, 0.032); this.flash(this.spotIn, true, l.x, l.z, 0.026); this.flash(this.closing, true, l.x, l.z, 0.036, 0.54 + Math.min(80, l.t) * 0.015);
      for (const m of [this.spot, this.spotIn, this.closing]) m.material.color.set(col);
    } else this.spot.visible = this.spotIn.visible = this.closing.visible = false;
    const vel = Math.hypot(s.ball.vx, s.ball.vy, s.ball.vz); this.hot = s.phase === 'rally' ? Math.max(0, Math.min(1, (vel - SMASH_V + 0.8) / 5)) : 0;
    this.trail.push({ x: b.x, y: b.y, z: b.z, h: this.hot }); if (this.trail.length > TRAIL) this.trail.shift();
  }
  fxFrame(dt) {
    let n = 0;
    for (const p of this.parts) {
      p.life -= dt; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.03) { p.y = 0.03; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
      if (p.life > 0 && n < PARTS) { const r = p.r * Math.min(1, (p.life / p.max) * 2); this.partMesh.setMatrixAt(n, this.m.makeScale(r, r, r).setPosition(p.x, p.y, p.z)); this.partMesh.setColorAt(n++, this.col.set(p.col)); }
    }
    this.parts = this.parts.filter((p) => p.life > 0); this.partMesh.count = n; this.partMesh.instanceMatrix.needsUpdate = true; this.partMesh.instanceColor.needsUpdate = true;
    n = 0; this.trail.forEach((q, i) => { if (q.h <= 0) return; const k = i / this.trail.length, r = BALL_R * k * (0.5 + 0.5 * q.h); this.trailMesh.setMatrixAt(n, this.m.makeScale(r, r, r).setPosition(q.x, q.y, q.z)); this.trailMesh.setColorAt(n++, this.col.set(k > 0.75 ? '#fff0a8' : k > 0.4 ? '#ffa62b' : '#f2622e')); });
    this.trailMesh.count = n; this.trailMesh.instanceMatrix.needsUpdate = true; this.trailMesh.instanceColor.needsUpdate = true;
  }
  camera(v, dt, t) {
    const mine = v.s && v.players.find((p) => p.id === v.me); let to, at, rate = 5;
    if (mine) { // sau lưng đội mình
      const f = fwd(mine.team), depth = -mine.x * f, high = Math.max(0, v.ball.y - 3.5);
      to = [-f * Math.max(16.2, depth + 8.4), 6.4 + high * 0.12, mine.z * 0.45]; at = [f * 0.6, 1.1 + high * 0.38, mine.z * 0.25 + v.ball.z * 0.12];
    } else if (v.s) { to = [v.ball.x * 0.22, 5.9, 15]; at = [v.ball.x * 0.35, 1.7 + Math.max(0, v.ball.y - 3) * 0.25, -0.5]; rate = 3; } // khán giả: nhìn từ cạnh sân
    else { to = [Math.sin(t * 0.07) * 13, 5.4, 15 + Math.cos(t * 0.07) * 2]; at = [0, 2.1, 0]; rate = 1.2; }
    const cut = this.view !== (mine ? 'p' + mine.team : v.s ? 's' : 'l'); this.view = mine ? 'p' + mine.team : v.s ? 's' : 'l';
    const k = cut ? 1 : 1 - Math.exp(-dt * rate);
    this.pos ??= new T.Vector3(); this.pos.lerp(this.v.set(...to), k); this.look.lerp(this.v.set(...at), k);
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
    for (const [id, p] of Object.entries(spots)) {
      const q = this.at(p); p.sx = q.x; p.sy = q.y; if (!q.ok) continue;
      if (p.crowd) this.tag(c, p.name, q.x, q.y, '#ffffffb8', INK, 13);
      else {
        this.tag(c, p.name, q.x, q.y, id === me ? TEAM[p.team].main : '#ffffffe0', id === me ? '#fff' : INK, 18);
        if (p.charge > 0.12) { c.fillStyle = INK; c.beginPath(); c.roundRect(q.x - 42, q.y + 12, 84, 14, 7); c.fill(); c.fillStyle = p.charge >= 1 ? '#ff4b3a' : '#ffd34d'; c.beginPath(); c.roundRect(q.x - 39, q.y + 15, 78 * p.charge, 8, 4); c.fill(); }
      }
    }
    for (const e of this.emos) { e.life -= dt / 2; const p = spots[e.id]; if (!p) continue; c.globalAlpha = Math.max(0, Math.min(1, e.life * 3)); c.font = '46px "Segoe UI Emoji","Noto Color Emoji",sans-serif'; c.textAlign = 'center'; c.fillStyle = '#000'; c.fillText(e.e, p.sx + e.dx, p.sy - 24 - (1 - e.life) * 80); }
    this.emos = this.emos.filter((e) => e.life > 0);
    for (const e of this.texts) { e.life -= dt * 1.1; e.y += dt; const q = this.at(e); c.globalAlpha = Math.max(0, Math.min(1, e.life * 2)); this.big(c, e.t, q.x, q.y, 32, e.col); }
    this.texts = this.texts.filter((e) => e.life > 0); c.globalAlpha = 1;
    if (!s) return;
    if (this.land && !this.land.in) { const q = this.at({ x: this.land.x, y: 0, z: this.land.z }); this.big(c, 'NGOÀI', q.x, q.y + 34, 20, '#ff9c8f'); }
    const q = this.at(v.ball); // bóng khuất khỏi màn hình thì có mũi tên chỉ
    if (q.y < 0) { const x = Math.max(30, Math.min(this.hw - 30, q.x)); c.beginPath(); c.moveTo(x, 104); c.lineTo(x - 16, 130); c.lineTo(x + 16, 130); c.closePath(); c.fillStyle = '#ffd34d'; c.fill(); c.lineWidth = 4; c.strokeStyle = INK; c.stroke(); }
    for (const t of [0, 1]) {
      const d = t ? 1 : -1, x = cx + d * 98; c.fillStyle = INK; c.beginPath(); c.roundRect(x - 54, 14, 108, 76, 16); c.fill(); c.fillStyle = TEAM[t].main; c.beginPath(); c.roundRect(x - 49, 19, 98, 66, 12); c.fill();
      c.fillStyle = '#fff'; c.font = `900 50px ${FONT}`; c.textAlign = 'center'; c.fillText(s.score[t], x, 70);
      const used = s.phase === 'rally' && s.ball.lastTeam === t && s.ball.ghost !== t ? s.ball.touches : 0;
      for (let i = 0; i < MAX_TOUCHES; i++) { c.beginPath(); c.arc(x + d * (78 + i * 22), 52, 7.5, 0, TAU); c.fillStyle = i < used ? '#ffd34d' : '#ffffffb0'; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke(); }
    }
    c.fillStyle = INK; c.textAlign = 'center'; c.font = '700 17px "Segoe UI",Roboto,sans-serif'; c.fillText(`tới ${s.target}`, cx, 58);
    if (this.banner) {
      const b = this.banner; b.life -= dt; const k = Math.min(1, (1.7 - b.life) * 7); c.globalAlpha = Math.max(0, Math.min(1, b.life * 3));
      this.big(c, `${TEAM[b.team].name.toUpperCase()} +1`, cx, 205, 58 * (1.5 - 0.5 * k), TEAM[b.team].light); if (b.sub) this.big(c, b.sub, cx, 246, 24, '#fff');
      c.globalAlpha = 1; if (b.life <= 0) this.banner = null;
    }
    if (hold) {
      if (hold.r === 'start') this.big(c, hold.left || 1, cx, this.hh * 0.42, 130, '#ffd34d');
      else { this.big(c, `${hold.name} bị rớt mạng`, cx, 215, 40, '#fff'); this.big(c, `Chờ vào lại: ${hold.left}s`, cx, 260, 26, '#ffd34d'); }
    } else if (s.phase === 'serve') {
      if (s.servePid === me) this.big(c, this.touch ? 'Giữ nút ĐÁNH rồi thả để giao bóng' : 'Giữ phím C rồi thả để giao bóng', cx, 165, 30, '#fff'); else this.big(c, `${names[s.servePid] ?? ''} giao bóng`, cx, 165, 26, '#fff');
      if (s.timer < 180) this.big(c, Math.ceil(s.timer / 60), cx, 215, 40, '#ffd34d');
    }
    const mp = s.phase !== 'over' ? [0, 1].find((t) => s.score[t] >= s.target - 1 && s.score[t] > s.score[1 - t]) : undefined;
    if (mp !== undefined) this.big(c, 'Điểm quyết định', cx, 118, 20, TEAM[mp].light);
  }
}
