// Bộ não đơn giản cho người chơi giả (dùng khi test)
import { IN, LEN, fwd, landing, inReach } from '../shared/sim.js';

export function think(s, id, mem = {}) {
  const p = s.players.find((q) => q.id === id), b = s.ball;
  if (!p) return 0;
  const f = fwd(p.team);
  if (s.phase === 'serve') { mem.t = (mem.t ?? 0) + 1; mem.hold ??= 10 + Math.random() * 25; const k = mem.t % 100; return s.servePid === id && k > 50 && k < 50 + mem.hold ? IN.HIT : 0; }
  mem.t = 0; mem.hold = undefined;
  if (s.phase !== 'rally') return 0;
  // Như người thật: mỗi cú đánh cần chút thời gian phản xạ và đoán điểm rơi hơi lệch
  if (mem.seen !== b.lastTick) { mem.seen = b.lastTick; mem.err = [0, 0].map(() => (Math.random() - 0.5) * 1.7); mem.react = 10 + Math.random() * 16; }
  if (b.lastTeam !== p.team && s.tick - b.lastTick < mem.react) return p.prev & ~(IN.HIT | IN.DIVE | IN.JUMP);
  const l = landing(b), blur = Math.min(1, l.t / 50); l.x += mem.err[0] * blur; l.z += mem.err[1] * blur;
  const mine = l.x * f < 0, mates = s.players.filter((q) => q.team === p.team);
  const go = (x, z, eps = 0.25) => {
    const dx = (x - p.x) * f, dz = (z - p.z) * f;
    return (dx > eps ? IN.F : dx < -eps ? IN.B : 0) | (dz > eps ? IN.R : dz < -eps ? IN.L : 0);
  };
  const dist = (q) => Math.hypot(q.x - l.x, q.z - l.z) + (q.id === b.lastPid && b.touches > 0 ? 2 : 0);
  const chaser = mates.reduce((a, q) => (dist(q) < dist(a) ? q : a));
  const home = go(-f * (mates.length === 1 ? 4.6 : mates[0].id === id ? 3.4 : 5.4), mates.length === 1 ? 0 : (mates[0].id === id ? -1.6 : 1.6), 0.4);
  if (!mine || (!l.in && b.lastTeam !== p.team)) return home; // bóng ra ngoài thì để yên
  if (chaser.id !== id) return home;
  const air = p.y > 0.15, attack = b.lastTeam === p.team && b.touches >= 1 && Math.abs(p.x) < 4;
  mem.aim ??= [0, IN.L, IN.R][Math.floor(Math.random() * 3)] | (Math.random() < 0.4 ? IN.F : 0);
  if (attack) {
    const T = l.t / 60;
    if (air) return inReach(p, b) && p.vy < 3 ? mem.aim : IN.HIT; // thả phím = đánh
    let bits = go(l.x - f * 0.25, l.z);
    if (T < 0.95) bits |= IN.HIT;
    if (T < 0.72 && T > 0.3 && Math.hypot(p.x - l.x, p.z - l.z) < 1.4) bits |= IN.JUMP;
    return bits;
  }
  mem.aim = undefined;
  let bits = go(l.x - f * 0.1, l.z, 0.2);
  const d = Math.hypot(l.x - p.x, l.z - p.z);
  if (l.t < 24 && d > 1.6 && d < 4.5 && !p.recover) return bits | IN.DIVE;
  if (inReach(p, b) && b.vy < 0) return 0;
  if (d < 1.5 && l.t < 45) bits |= IN.HIT;
  return bits;
}
