// Bộ não của người máy: nhìn trạng thái trận, trả về các phím cần bấm. Server và bot test dùng chung.
import { IN, CHARGE_MAX, fwd, landing, inReach, mayTouch } from './sim.js';

// err: đoán điểm rơi lệch (m), react: số nhịp phản xạ [ít nhất, thêm ngẫu nhiên], leap: tỉ lệ dám nhảy đập,
// smart: tỉ lệ đập vào chỗ trống, và biết tính lúc nào phải lao mới kịp
// awe: bóng đập nhanh hơn 17 m/s thì mỗi m/s phản xạ chậm thêm mấy nhịp
// tip: tỉ lệ bỏ nhỏ thay vì đập, fooled: đối phương bỏ nhỏ thì khựng thêm mấy nhịp
// lead: tỉ lệ chịu lùi lại lấy đà trước khi đập
// serve: phát bóng [sâu ít nhất, sâu nhất, lệch ngang nhiều nhất, lực ít nhất, lực nhiều nhất]
export const LEVELS = [
  { err: 2.7, react: [20, 24], awe: 1, fooled: 10, leap: 0.35, dive: false, serve: [4, 6.5, 1.5, 0.2, 0.5] },
  { err: 1.7, react: [10, 16], awe: 2.2, tip: 0.1, fooled: 6, leap: 1, dive: true, lead: 0.5, serve: [4, 7.8, 3, 0.3, 0.75] },
  { err: 1.5, react: [9, 14], awe: 1.4, tip: 0.18, fooled: 15, leap: 1, dive: true, smart: 0.6, lead: 1, serve: [5, 8, 3.2, 0.45, 0.85] },
];

// Hướng đập xa đối thủ nhất
function openShot(s, p) {
  const f = fwd(p.team), foes = s.players.filter((q) => q.team !== p.team);
  const room = ([bits, x, z]) => Math.min(...foes.map((q) => Math.hypot(q.x - f * x, q.z - f * z)));
  const shots = [[0, 5.6, 0], [IN.L, 5.6, -3.3], [IN.R, 5.6, 3.3], [IN.F, 8.1, 0], [IN.F | IN.L, 8.1, -3.3], [IN.F | IN.R, 8.1, 3.3]];
  return shots.reduce((a, b) => (room(b) > room(a) ? b : a))[0];
}

export function think(s, id, mem = {}, level = 1) {
  const lv = LEVELS[level];
  const p = s.players.find((q) => q.id === id), b = s.ball;
  if (!p) return 0;
  const f = fwd(p.team);
  if (s.phase === 'serve') {
    if (s.servePid !== id) return 0;
    const [near, far, wide, lo, hi] = lv.serve, r = Math.random, t = 480 - s.timer; // t: số nhịp đã qua từ lúc được phát
    mem.go ??= { x: near + r() * (far - near), z: (r() * 2 - 1) * wide, c: lo + r() * (hi - lo) };
    if (t < 35) return 0; // lấy hơi rồi mới gồng
    const ease = Math.max(0, t - 90) * 0.012; // ngắm lâu quá thì gần đúng cũng phát (mạng trễ thì khó canh trúng)
    const dx = mem.go.x - s.aimX, dz = mem.go.z - s.aimZ, eps = 0.12 + ease, dirs = (dx > eps ? IN.F : dx < -eps ? IN.B : 0) | (dz > eps ? IN.R : dz < -eps ? IN.L : 0);
    return !dirs && p.charge > 1 && Math.abs(p.charge / CHARGE_MAX - mem.go.c) < 0.05 + ease * 0.3 ? 0 : IN.HIT | dirs;
  }
  mem.go = undefined;
  if (s.phase !== 'rally') return 0;
  // Như người thật: mỗi cú đánh cần chút thời gian phản xạ và đoán điểm rơi hơi lệch
  if (mem.seen !== b.lastTick) { mem.seen = b.lastTick; mem.err = [0, 0].map(() => (Math.random() - 0.5) * lv.err); mem.fast = b.lastTeam === p.team ? 0 : Math.max(0, Math.hypot(b.vx, b.vy, b.vz) - 17); mem.react = lv.react[0] + Math.random() * lv.react[1] + mem.fast * lv.awe; mem.tip = Math.random() < (lv.tip ?? 0); const t = landing(b); if (b.lastTeam !== p.team && Math.abs(t.x) < 2.3 && s.rally > 0) mem.react += lv.fooled; mem.leap = Math.random() < lv.leap; mem.lead = Math.random() < (lv.lead ?? 0); }
  if (b.lastTeam !== p.team && s.tick - b.lastTick < mem.react) return p.prev & ~(IN.HIT | IN.DIVE | IN.JUMP | IN.SET);
  const l = landing(b), at = { x: l.x, z: l.z }, blur = Math.min(1, l.t / 50 + (mem.fast ?? 0) * 0.05); l.x += mem.err[0] * blur; l.z += mem.err[1] * blur;
  const mine = l.x * f < 0, mates = s.players.filter((q) => q.team === p.team);
  const go = (x, z, eps = 0.25) => {
    const dx = (x - p.x) * f, dz = (z - p.z) * f;
    return (dx > eps ? IN.F : dx < -eps ? IN.B : 0) | (dz > eps ? IN.R : dz < -eps ? IN.L : 0);
  };
  const dist = (q) => Math.hypot(q.x - l.x, q.z - l.z) + (mayTouch(s, q) ? 0 : 99); // vừa chạm xong thì phải nhường đồng đội
  const chaser = mates.reduce((a, q) => (dist(q) < dist(a) ? q : a));
  const home = go(-f * (mates.length === 1 ? 5.2 : mates[0].id === id ? 3.8 : 6.1), mates.length === 1 ? 0 : f * (mates[0].id === id ? -1.6 : 1.6), 0.4);
  if (!mine || b.ghost === p.team || (!l.in && b.lastTeam !== p.team)) return home; // bóng ra ngoài thì để yên
  if (chaser.id !== id) {
    const dx = p.x - at.x, dz = p.z - at.z, d = Math.hypot(dx, dz);
    if (!mayTouch(s, p) && d < 1.7) return d < 0.2 ? IN.B : go(p.x + dx / d * 2, p.z + dz / d * 2); // tránh ra kẻo bóng rơi trúng người
    return home;
  }
  const air = p.y > 0.15, attack = b.lastTeam === p.team && b.touches >= 1 && Math.abs(p.x) < 4 && (mem.leap || p.y > 0.15);
  if (attack && mem.aim === undefined && Math.random() < (lv.smart ?? 0)) mem.aim = openShot(s, p);
  mem.aim ??= [0, IN.L, IN.R][Math.floor(Math.random() * 3)] | (Math.random() < 0.4 ? IN.F : 0);
  if (attack) {
    const T = l.t / 60;
    if (air && mem.tip) return inReach(p, b) && p.vy < 3 ? IN.SET | (mem.aim & (IN.L | IN.R)) : 0;
    if (air) return inReach(p, b) && p.vy < 3 ? mem.aim : IN.HIT; // thả phím = đánh
    let bits = go(l.x - f * (mem.lead && T > 1.15 ? 2.6 : 0.25), l.z);
    if (T < 1.1) bits |= IN.HIT;
    if (T < 0.9 && T > 0.28 && Math.hypot(p.x - l.x, p.z - l.z) < 1.4) bits |= IN.JUMP;
    return bits;
  }
  mem.aim = undefined;
  let bits = go(l.x - f * 0.1, l.z, 0.2);
  const d = Math.hypot(l.x - p.x, l.z - p.z);
  const late = lv.smart ? l.t < 26 && d > 1.1 && d - 1 > 6.2 * l.t / 60 : l.t < 24 && d > 1.6; // chạy không kịp nữa
  if (lv.dive && late && d < 4.5 && !p.recover) return bits | IN.DIVE;
  if (mates.length > 1 && (b.lastTeam !== p.team || b.touches === 0)) return d < 1.8 && l.t < 45 ? bits | IN.SET : bits; // chạm đầu: chuyền cho đồng đội đập
  if (inReach(p, b) && b.vy < 0) return 0;
  if (d < 1.5 && l.t < 45) bits |= IN.HIT;
  return bits;
}
