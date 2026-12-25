// Luật chơi + vật lý 3D. Server và client chạy CHUNG file này:
// server là bản gốc, client chạy trước để bấm phím là thấy phản hồi ngay.
// Đơn vị: mét. x = dọc sân (đội 0 ở x < 0), z = ngang sân, y = lên trời.
export const LEN = 9, WID = 4, NET_H = 2.35, NET_W = 4.3, NET_R = 0.05, BALL_R = 0.3;
export const TICK = 60, DT = 1 / TICK;
// Hướng tính theo góc nhìn của đội mình: F = về phía lưới, R = bên phải khi nhìn lên lưới
export const IN = { L: 1, R: 2, F: 4, B: 8, HIT: 16, JUMP: 32, DIVE: 64, SET: 128 };
export const IN_MASK = 255, CHARGE_MAX = 36, MAX_TOUCHES = 3, SMASH_V = 11.5;

const BALL_G = 12.5, PLAYER_G = 23, SPEED = 6.2, JUMP = 7.8;
const RUN = 0.65, BRAKE = 0.8, TURN = 0.95; // lực chân mỗi nhịp (m/s): lấy đà, hãm lại, đổi hướng
const RUN_UP = 22, LEAD_JUMP = 0.7, LEAD_HIT = 4.5; // lấy đà: số nhịp chạy về phía lưới để đủ đà, bật cao thêm và đập nhanh thêm bao nhiêu (m/s)
const FREE_X = 2.6, FREE_Z = 2.2; // khoảng chạy ngoài vạch
const QUICK = Math.sqrt(9.8 / BALL_G); // bóng nặng hơn thì bay nhanh hơn, độ cao giữ nguyên
const SERVE_TICKS = 8 * TICK, POINT_TICKS = 110;
const AIM_V = 5.5, SERVE_UP = 54; // phát bóng: tốc độ dời điểm nhắm (m/s), số nhịp để thanh lực chạy từ rỗng tới đầy rồi lại lùi về

export const fwd = (team) => (team === 0 ? 1 : -1);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const inCourt = (x, z) => Math.abs(x) <= LEN + BALL_R * 0.6 && Math.abs(z) <= WID + BALL_R * 0.6;

export function newPlayer(id, team) {
  return {
    id, team, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, fx: fwd(team), fz: 0, prev: 0,
    charge: 0, swing: 0, pow: 0, swingCd: 0, dive: 0, recover: 0, touchCd: 0, jb: 0, points: 0, smashes: 0, saves: 0, arm: 0, foot: 0, run: 0, lead: 0, // run: đà đang tích, lead: đà mang theo lúc nhảy (0..1)
  };
}

export function createMatch(roster, target = 11, serveTeam = 0, seed = 1 + Math.floor(Math.random() * 2e9)) {
  const s = {
    tick: 0, phase: 'serve', timer: 0, freeze: 0, score: [0, 0], target,
    serveTeam, serveIdx: [0, 0], servePid: null, winner: -1, rally: 0, streak: 0, streakTeam: -1, seed, aimX: 0, aimZ: 0, aimT: 0, // rally: số lần chạm trong pha bóng, streak: số điểm ăn liền
    ball: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, lastTeam: -1, lastPid: null, lastTick: -99, touches: 0, ghost: -1, side: 0 },
    players: roster.map((r) => newPlayer(r.id, r.team)),
  };
  setupServe(s);
  return s;
}

const teamOf = (s, t) => s.players.filter((p) => p.team === t);

export function setupServe(s) {
  const mates = teamOf(s, s.serveTeam);
  s.servePid = mates.length ? mates[s.serveIdx[s.serveTeam] % mates.length].id : null;
  for (const t of [0, 1]) {
    const ps = teamOf(s, t), f = fwd(t);
    ps.forEach((p, i) => {
      let depth = 5.2, side = ps.length === 1 ? 0 : i === 0 ? -1.9 : 1.9;
      if (t === s.serveTeam) { depth = p.id === s.servePid ? LEN + 0.5 : 2.6; side = 0; }
      Object.assign(p, { x: -f * depth, y: 0, z: f * side, vx: 0, vy: 0, vz: 0, fx: f, fz: 0, charge: 0, swing: 0, swingCd: 0, dive: 0, recover: 0, touchCd: 0, jb: 0, arm: 0, foot: 0, run: 0, lead: 0 });
    });
  }
  Object.assign(s.ball, { vx: 0, vy: 0, vz: 0, lastTeam: -1, lastPid: null, lastTick: -99, touches: 0, ghost: -1, side: s.serveTeam });
  s.phase = 'serve'; s.rally = 0; Object.assign(s, { aimX: 5.2, aimZ: 0, aimT: 0 });
  s.timer = SERVE_TICKS;
  holdBall(s);
}

export function removePlayer(s, id) {
  s.players = s.players.filter((p) => p.id !== id);
  if (s.phase === 'serve' && s.servePid === id) setupServe(s);
}

function holdBall(s) {
  const p = s.players.find((q) => q.id === s.servePid);
  if (p) Object.assign(s.ball, { x: p.x + fwd(p.team) * 0.45, y: p.y + 1.75, z: p.z });
}

export function step(s, inputs, ev = []) {
  s.tick++;
  if (s.freeze > 0) { s.freeze--; return ev; } // khựng hình khi đập mạnh
  for (const p of s.players) movePlayer(s, p, s.phase === 'over' ? 0 : inputs[p.id] | 0, ev);

  if (s.phase === 'serve') {
    holdBall(s);
    const p = s.players.find((q) => q.id === s.servePid);
    if (p && (p.swing > 0 || --s.timer <= 0)) serve(s, p, ev);
  } else {
    if (s.phase === 'rally') for (const p of s.players) contact(s, p, ev);
    if (s.freeze === 0) moveBall(s, ev);
    if (s.phase === 'point' && --s.timer <= 0) {
      if (s.winner >= 0) { s.phase = 'over'; ev.push({ k: 'over', tick: s.tick, team: s.winner }); } else setupServe(s);
    }
  }
  return ev;
}

// Hướng đang giữ, đổi sang toạ độ sân
function heading(p, bits) {
  const f = fwd(p.team);
  let x = (bits & IN.F ? 1 : 0) - (bits & IN.B ? 1 : 0), z = (bits & IN.R ? 1 : 0) - (bits & IN.L ? 1 : 0);
  const n = Math.hypot(x, z) || 1;
  return { x: f * x / n, z: f * z / n, any: x !== 0 || z !== 0 };
}

function movePlayer(s, p, bits, ev) {
  const pressed = bits & ~p.prev, released = p.prev & ~bits;
  p.prev = bits;
  let h = heading(p, bits); const grounded = p.y <= 0, serving = s.phase === 'serve' && p.id === s.servePid, aiming = serving && !!(bits & IN.HIT);
  if (aiming) { // giữ nút đánh thì phím hướng dời điểm nhắm trên sân bên kia, người đứng yên
    const f = fwd(p.team);
    if (grounded) { s.aimX = clamp(s.aimX + h.x * f * AIM_V * DT, 1.6, LEN - 0.2); s.aimZ = clamp(s.aimZ + h.z * f * AIM_V * DT, 0.2 - WID, WID - 0.2); }
    h = { x: 0, z: 0, any: false }; s.aimT++;
  } else if (serving) s.aimT = 0;
  if (p.touchCd > 0) p.touchCd--;
  if (p.swing > 0) p.swing--;
  if (p.swingCd > 0) p.swingCd--;
  if (p.jb > 0) p.jb--;
  if (pressed & IN.SET) p.arm = 12; else if (p.arm > 0 && !(bits & IN.SET)) p.arm--; // giữ nút là chờ bóng tới, chuyền xong phải bấm lại
  if (pressed & IN.JUMP) p.jb = 7; // bấm nhảy sớm một chút vẫn ăn

  if (pressed & IN.DIVE && grounded && !p.dive && !p.recover && !serving) {
    if (h.any) { p.fx = h.x; p.fz = h.z; }
    p.dive = 17; p.vy = 1.6; p.charge = 0; p.swing = 0; p.arm = 0;
    ev.push({ k: 'dive', tick: s.tick, pid: p.id, x: p.x, y: 0.2, z: p.z });
  }
  if (grounded) { const v = p.vx * fwd(p.team); p.lead = 0; p.run = !serving && !p.dive && !p.recover && v > 2.5 && Math.hypot(v, p.vz) > 3.5 ? Math.min(RUN_UP, p.run + 1) : Math.max(0, p.run - 3); }
  if (p.dive > 0) {
    p.vx = p.fx * 10.5; p.vz = p.fz * 10.5;
    if (--p.dive === 0) p.recover = 20;
  } else if (p.recover > 0) {
    p.recover--; p.vx *= 0.82; p.vz *= 0.82;
  } else {
    const v = SPEED * (p.charge > 8 ? 0.8 : 1), ax = h.x * v - p.vx, az = h.z * v - p.vz;
    const push = !h.any ? BRAKE : h.x * p.vx + h.z * p.vz < 0 ? TURN : RUN, k = aiming && !grounded ? 0 : grounded ? Math.min(1, push / (Math.hypot(ax, az) || 1)) : 0.12;
    p.vx += ax * k; p.vz += az * k;
    const b = s.ball, f = fwd(p.team), gap = -p.x * f; // nhảy chắn thì tự áp sát lưới
    if (!grounded && gap < 1.7 && gap > 0.5 && !p.charge && !(bits & IN.B) && s.phase === 'rally' && b.lastTeam === 1 - p.team && b.x * f > 0) p.vx = f * Math.max(p.vx * f, Math.min(3, (gap - 0.5) * 10));
    if (h.any) { p.fx = h.x; p.fz = h.z; }
    if (p.jb > 0 && grounded) {
      p.lead = p.run / RUN_UP; p.run = 0; p.vy = JUMP + LEAD_JUMP * p.lead; p.jb = 0; if (aiming) p.vx = fwd(p.team) * 3.2; // nhảy phát thì tự lấy đà tới
      ev.push({ k: 'jump', tick: s.tick, pid: p.id, x: p.x, y: 0.1, z: p.z, lead: p.lead });
    }
    if (aiming) p.charge = Math.max(1, Math.round(CHARGE_MAX * (1 - Math.abs(1 - (s.aimT / SERVE_UP) % 2))));
    else if (bits & IN.HIT && p.swingCd === 0) p.charge = Math.min(CHARGE_MAX, p.charge + 1);
    if (released & IN.HIT && p.charge > 0) startSwing(s, p, ev);
  }

  if (p.y > 0 || p.vy > 0) {
    p.vy -= PLAYER_G * DT; p.y += p.vy * DT;
    if (p.y <= 0) {
      if (p.vy < -4) ev.push({ k: 'land', tick: s.tick, pid: p.id, x: p.x, y: 0.1, z: p.z });
      p.y = 0; p.vy = 0;
    }
  }
  const f = fwd(p.team);
  p.x += p.vx * DT; p.z += p.vz * DT;
  p.x = -f * clamp(-f * p.x, serving ? LEN - 1.2 : 0.45, LEN + (serving ? 1.2 : FREE_X));
  p.z = clamp(p.z, -WID - (serving ? 0 : FREE_Z), WID + (serving ? 0 : FREE_Z));
  if (serving && p.y <= 0) p.foot = -f * p.x < LEN ? 1 : 0; // đang dẫm vạch hay đứng trong sân; đã nhảy thì tính theo chỗ giậm nhảy
}

function startSwing(s, p, ev) {
  p.pow = p.charge / CHARGE_MAX; p.charge = 0; p.swing = 10; p.swingCd = 20;
  ev.push({ k: 'swing', tick: s.tick, pid: p.id, x: p.x, y: p.y + 1, z: p.z });
}

// Đặt vận tốc để bóng rơi đúng (tx, tz) sau T giây. Trả về false nếu đường bay vướng lưới.
function aim(b, tx, tz, T) {
  b.vx = (tx - b.x) / T; b.vz = (tz - b.z) / T;
  b.vy = (BALL_R - b.y + 0.5 * BALL_G * T * T) / T;
  return [-0.25, 0, 0.25].every((o) => {
    const t = (o - b.x) / b.vx;
    return !(t > 0 && t < T) || b.y + b.vy * t - 0.5 * BALL_G * t * t > NET_H + BALL_R + NET_R;
  });
}
function launchTo(b, tx, tz, T) { T *= QUICK; while (!aim(b, tx, tz, T) && T < 2.4) T *= 1.05; }
// Cú đập: giữ nguyên tốc độ, vướng lưới thì rơi sâu hơn; hết sân mới chịu bay chậm lại
function smashTo(b, foe, depth, z, speed) {
  const time = (tx) => Math.hypot(tx - b.x, z - b.z, b.y) / speed;
  for (let d = depth; d <= LEN - 0.5; d += 0.4) { const tx = -fwd(foe) * d; if (aim(b, tx, z, time(tx))) return; }
  const tx = -fwd(foe) * 7.6; launchTo(b, tx, z, time(tx));
}

// Chắn: đứng sát thì tay vươn qua lưới, bóng dội cắm xuống ngay sau lưới. Đứng xa thì chỉ hất nhẹ được bóng về
function blockTo(b, p, z) {
  const f = fwd(p.team), v = Math.hypot(b.vx, b.vy, b.vz);
  if (Math.abs(p.x) > 1) return launchTo(b, f * 2.6, z, 0.8);
  b.x = f * Math.max(b.x * f, 0.36); // chạm tay ngay trên mép lưới, phía bên kia
  aim(b, f * (1.4 + v * 0.07), z, clamp(0.6 - v * 0.014, 0.32, 0.46));
}

// Ngẫu nhiên nằm trong trạng thái trận, để client đoán trước cũng ra đúng cú phát như server
function roll(s) { s.seed = (s.seed * 48271) % 2147483647; return s.seed / 2147483647; }

// Cú phát đang ngắm: điểm nhắm, bóng có thể lệch tới r mét, net: tỉ lệ rúc lưới, miss: tỉ lệ hụt tính gộp. Càng mạnh càng dễ hụt, nhảy phát thì dễ hụt hơn nữa.
export function serveShot(s, p, c = p.charge / CHARGE_MAX) {
  const f = fwd(p.team), air = p.y > 0.4, r = air ? 0.55 + 1.45 * c * c : 0.35 + 1.05 * c * c, net = air ? 0.05 * c + 0.13 * c ** 3 : 0.03 * c + 0.08 * c ** 3;
  let out = 0; for (let i = 0; i < 60; i++) { const d = r * Math.sqrt((i + 0.5) / 60), a = i * 2.4; if (!inCourt(s.aimX + Math.cos(a) * d, s.aimZ + Math.sin(a) * d)) out++; }
  return { x: f * s.aimX, z: f * s.aimZ, r, net, miss: net + (1 - net) * out / 60 };
}

function serve(s, p, ev) {
  if (p.foot) { // dẫm vạch lúc phát bóng
    s.phase = 'rally'; p.swing = 0; p.charge = 0; Object.assign(s.ball, { lastTeam: p.team, lastPid: p.id, lastTick: s.tick });
    return award(s, 1 - p.team, 'foot', ev, p.id);
  }
  const b = s.ball, f = fwd(p.team), c = p.swing > 0 ? p.pow : p.charge / CHARGE_MAX, shot = serveShot(s, p, c);
  const d = shot.r * Math.sqrt(roll(s)), a = roll(s) * Math.PI * 2, tx = f * Math.max(0.8, f * shot.x + Math.cos(a) * d), tz = shot.z + Math.sin(a) * d;
  launchTo(b, tx, tz, p.y > 0.4 ? Math.hypot(tx - b.x, tz - b.z) / (11.5 + 6.5 * c) / QUICK : 1.75 - 0.6 * c);
  if (roll(s) < shot.net) { const t = -b.x / b.vx; b.vy = (NET_H - 0.35 - b.y + 0.5 * BALL_G * t * t) / t; } // rúc lưới
  s.phase = 'rally';
  p.swing = 0; p.swingCd = 20; p.charge = 0; p.touchCd = 14;
  Object.assign(b, { lastTeam: p.team, lastPid: p.id, lastTick: s.tick, touches: MAX_TOUCHES, ghost: p.team, side: p.team });
  ev.push({ k: 'serve', tick: s.tick, pid: p.id, x: b.x, y: b.y, z: b.z });
}

// Một người không được chạm hai lần liền, phải để đồng đội chạm xen giữa. Đội chỉ có một người thì miễn; chắn bóng không tính.
export function mayTouch(s, p) {
  const b = s.ball;
  return !(b.lastPid === p.id && b.lastTeam === p.team && b.touches > 0 && teamOf(s, p.team).length > 1);
}

// Ghi nhận một lần chạm. Trả về false nếu phạm lỗi: một người chạm 2 lần liền, hoặc đội chạm quá 3 lần.
function countTouch(s, p, ev) {
  const b = s.ball;
  if (b.lastTeam !== p.team) b.touches = 0;
  const same = b.lastPid === p.id && s.tick - b.lastTick < 9; // chạm người rồi vung tay ngay = 1 lần
  if (!same && !mayTouch(s, p)) { award(s, 1 - p.team, 'double', ev, p.id); return false; }
  if (!same) { b.touches++; s.rally++; }
  Object.assign(b, { lastTeam: p.team, lastPid: p.id, lastTick: s.tick });
  if (b.touches > MAX_TOUCHES) { award(s, 1 - p.team, 'touches', ev); return false; }
  return true;
}

// Bóng có trong tầm vung tay không (client cũng dùng để báo "đánh được")
export function inReach(p, b) {
  const f = fwd(p.team), air = p.y > 0.15;
  return b.x * f < 0.35 && Math.hypot(b.x - p.x - f * 0.2, b.z - p.z) < 1.35 && Math.abs(b.y - p.y - (air ? 1.67 : 1.45)) < (air ? 1.03 : 1.1);
}

// Tay ở đâu thì bóng chạm ở đó: đã vung mà bóng còn đang bay tới thì chờ một nhịp, người rướn theo bóng
function reaching(p, b, left, fwdHand, low, high) { // low..high: tầm cao tay với tới được, tính từ bàn chân
  const f = fwd(p.team), dx = b.x - p.x - f * fwdHand, h = b.y - p.y, dy = h - clamp(h, low, high), dz = b.z - p.z, d = Math.hypot(dx, dy, dz), air = p.y > 0.15, pull = air ? 0.16 : 0.1;
  if (left <= (air ? 5 : 3) || d < (air ? 0.4 : 0.2) || (air && p.y < 0.4 && p.vy < 0)) return false;
  const h2 = h + (b.vy - p.vy) * DT, step = (v) => v - clamp(v, -pull, pull);
  const next = Math.hypot(step(dx) + (b.vx - p.vx) * DT, h2 - clamp(h2, low, high), step(dz) + (b.vz - p.vz) * DT);
  if (next >= d || h2 < low) return false; // để nữa thì xa thêm hoặc rơi quá thấp
  p.x = -f * clamp(-f * (p.x + clamp(dx, -pull, pull)), 0.45, LEN + FREE_X); p.z = clamp(p.z + clamp(dz, -pull, pull), -WID - FREE_Z, WID + FREE_Z);
  return true;
}

function contact(s, p, ev) {
  const b = s.ball, f = fwd(p.team);
  if (s.phase !== 'rally' || b.ghost === p.team || b.x * f > 0.35) return;
  const air = p.y > 0.15, diving = p.dive > 0 || p.recover > 12;
  const since = s.tick - b.lastTick; if (since >= 9 && since < 22 && !mayTouch(s, p)) return; // vừa chạm xong, vung tay hơi trễ thì bỏ qua, chưa bắt lỗi
  const dx = b.x - p.x, dz = b.z - p.z, dy = b.y - p.y;
  const body = diving
    ? Math.hypot(dx - p.fx * 0.6, dz - p.fz * 0.6) < 1.15 && dy < 1.25
    : Math.hypot(dx, dz) < 0.7 && dy < 1.95;

  if (p.arm > 0 && !diving && ((p.touchCd === 0 && mayTouch(s, p)) || (since < 9 && b.lastPid === p.id)) && inReach(p, b)) {
    const tip = air && Math.abs(p.x) < 4; // đang nhảy gần lưới thì nút chuyền thành bỏ nhỏ
    return (tip ? reaching(p, b, p.arm, 0.25, 1.75, 2.2) : reaching(p, b, p.arm, b.y - p.y < 1.4 ? 0.4 : 0.25, 0.85, 1.95)) ? undefined : setBall(s, p, ev, tip);
  }
  if (body && p.charge > 0) startSwing(s, p, ev); // đang gồng mà bóng tới thì tự đánh
  if (p.swing > 0 && (p.touchCd === 0 || (s.tick - b.lastTick < 9 && b.lastPid === p.id)) && inReach(p, b)) return (air ? reaching(p, b, p.swing, 0.25, 1.75, 2.2) : reaching(p, b, p.swing, 0.4, 0.8, 1.5)) ? undefined : strike(s, p, air, ev);
  if (p.touchCd > 0) return;

  // Chắn: đang nhảy sát lưới, bóng từ đối phương bay qua
  if (air && p.x * f > -1.5 && b.lastTeam === 1 - p.team && b.vx * f < 0 && b.y > NET_H - 0.15 && dy < 2.2 && dx * f > -0.4 && dx * f < 0.85 && Math.abs(dz) < 0.85) {
    Object.assign(b, { lastTeam: p.team, lastPid: p.id, lastTick: s.tick, touches: 0 }); s.rally++; // chắn không tính lượt chạm
    blockTo(b, p, clamp(b.z + b.vz * 0.12 + dz * 0.8, -3.6, 3.6));
    p.touchCd = 14; s.freeze = 3;
    ev.push({ k: 'block', tick: s.tick, pid: p.id, x: b.x, y: b.y, z: b.z });
    return;
  }
  if (!body) return;
  const fast = Math.hypot(b.vx, b.vy, b.vz) > 11.5;
  if (!countTouch(s, p, ev)) return;
  p.touchCd = 12;
  if (fast || diving) p.saves++;
  if (diving) { // cứu bóng: dựng bổng lên giữa sân mình
    launchTo(b, -f * 3.6, clamp(b.z * 0.4, -2, 2), 1.55);
    ev.push({ k: 'dig', tick: s.tick, pid: p.id, x: b.x, y: b.y, z: b.z });
    return;
  }
  // Không bấm gì mà bóng chạm người: tự nảy lên, đập càng mạnh nảy càng lệch
  b.vx = (dx * 1.6 + p.vx * 0.25 + f * 0.5) / QUICK + (fast ? b.vx * 0.16 : 0);
  b.vz = (dz * 1.6 + p.vz * 0.25) / QUICK + (fast ? b.vz * 0.16 : 0);
  b.vy = (fast ? 6.2 : 6.8) / QUICK;
  ev.push({ k: 'bump', tick: s.tick, pid: p.id, x: b.x, y: b.y, z: b.z });
}

// Nút Chuyền: đưa bóng bổng tới đồng đội, kéo vào vùng đập được gần lưới. Không có đồng đội thì tự tung cho mình.
function setBall(s, p, ev, tip) {
  const b = s.ball, f = fwd(p.team), mate = s.players.find((q) => q.team === p.team && q.id !== p.id);
  p.arm = 0; p.charge = 0; p.swing = 0; p.swingCd = 20; p.touchCd = 12;
  if (!countTouch(s, p, ev)) return;
  const e = { k: 'pass', tick: s.tick, pid: p.id, x: b.x, y: b.y, z: b.z };
  if (tip) { tipOver(b, p); return ev.push({ ...e, tip: 1 }); }
  if (b.touches >= MAX_TOUCHES) launchTo(b, f * 6.3, Math.sign(heading(p, p.prev).z) * 2.9, 1.6); // hết lượt thì đưa qua lưới
  else if (mate) {
    const depth = -f * (mate.x + mate.vx * 0.5);
    launchTo(b, -f * clamp(depth, 1.4, 3.4), clamp(mate.z + mate.vz * 0.5, -3.4, 3.4), 1.6);
    e.to = mate.id;
  } else launchTo(b, -f * 1.6, clamp(b.z, -3, 3), 1.75);
  ev.push(e);
}

// Bỏ nhỏ: chạm nhẹ cho bóng rơi ngay sau lưới, trái/phải chọn góc
function tipOver(b, p) { const side = Math.sign(heading(p, p.prev).z); launchTo(b, fwd(p.team) * 1.5, side ? side * 2.6 : b.z * 0.7, 0.9); }

function strike(s, p, air, ev) {
  const b = s.ball, f = fwd(p.team), foe = 1 - p.team, c = p.pow, bits = p.prev;
  const side = Math.sign(heading(p, bits).z), F = !!(bits & IN.F), B = !!(bits & IN.B);
  const done = (k, o) => ev.push({ k, tick: s.tick, pid: p.id, x: b.x, y: b.y, z: b.z, ...o });
  p.swing = 0; p.swingCd = 20; p.touchCd = 12;
  if (!countTouch(s, p, ev)) return;
  if (!air) {
    const last = b.touches >= MAX_TOUCHES; // lượt chạm cuối thì luôn đưa qua lưới
    if ((F && !B) || last) launchTo(b, f * (4.5 + 3.6 * c), side * 2.9, 1.6);
    else if (B) launchTo(b, -f * 5.8, side * 2.6, 1.6 + 0.2 * c);
    else launchTo(b, -f * 1.5, side ? side * 2.5 : clamp(b.z * 0.5, -1.6, 1.6), 1.65 + 0.2 * c); // chuyền lên sát lưới
    return done('pass');
  }
  if (B && !F) { tipOver(b, p); return done('pass', { tip: 1 }); }
  smashTo(b, foe, bits & IN.DIVE ? 2.8 : F ? 8.1 : 5.6, side ? side * 3.3 : clamp(b.z * 0.6, -2, 2), 13.5 + 8.5 * c + LEAD_HIT * p.lead);
  const v = Math.hypot(b.vx, b.vy, b.vz);
  if (v > SMASH_V) { p.smashes++; s.freeze = 3 + Math.round(4 * c); return done('smash', { v: Math.round(v * 10) / 10 }); }
  done('pass');
}

function award(s, team, why, ev, bad = null) { // bad: người phạm lỗi
  if (s.phase !== 'rally') return;
  s.score[team]++;
  s.streak = s.streakTeam === team ? s.streak + 1 : 1; s.streakTeam = team;
  const scorer = why === 'ground' && s.ball.lastTeam === team ? s.players.find((p) => p.id === s.ball.lastPid) : null;
  if (scorer) scorer.points++;
  if (s.serveTeam !== team) { s.serveTeam = team; s.serveIdx[team]++; }
  if (s.score[team] >= s.target && s.score[team] - s.score[1 - team] >= 2) s.winner = team;
  s.phase = 'point'; s.timer = POINT_TICKS;
  ev.push({ k: 'point', tick: s.tick, team, why, streak: s.streak, pid: scorer ? scorer.id : null, bad, x: s.ball.x, y: s.ball.y, z: s.ball.z });
}

function moveBall(s, ev) {
  const b = s.ball, h = DT / 2;
  for (let i = 0; i < 2; i++) {
    const px = b.x;
    b.vy -= BALL_G * h; b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
    collideNet(s, b, px, ev);
    if (b.y < BALL_R) {
      b.y = BALL_R;
      if (s.phase === 'rally') {
        const side = b.x < 0 ? 0 : 1, bad = s.rally === 0 && b.lastPid === s.servePid ? b.lastPid : null; // chưa ai chạm mà mất điểm là phát hụt
        if (bad && side === b.lastTeam) award(s, 1 - side, 'net', ev, bad);
        else if (inCourt(b.x, b.z)) award(s, 1 - side, 'ground', ev);
        else award(s, 1 - b.lastTeam, 'out', ev, bad);
      }
      b.vy = Math.abs(b.vy) < 1.2 ? 0 : Math.min(4, -b.vy * 0.45); b.vx *= 0.6; b.vz *= 0.6;
    }
  }
  const side = b.x < 0 ? 0 : 1;
  if (side !== b.side) { b.side = side; b.touches = 0; b.ghost = -1; }
}

function collideNet(s, b, px, ev) {
  const lim = BALL_R + NET_R;
  if (Math.abs(b.x) >= lim || Math.abs(b.z) > NET_W + BALL_R) return;
  if (b.y <= NET_H) {
    const side = px < 0 ? -1 : 1;
    b.x = side * lim;
    if (b.vx * side < 0) { b.vx *= -0.25; b.vz *= 0.6; ev.push({ k: 'net', tick: s.tick, x: b.x, y: b.y, z: b.z }); }
    return;
  }
  const dy = b.y - NET_H, d = Math.hypot(b.x, dy) || 1;
  if (d >= lim) return;
  const nx = b.x / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
  b.x = nx * lim; b.y = NET_H + ny * lim;
  if (vn < 0) {
    b.vx -= 1.4 * vn * nx; b.vy -= 1.4 * vn * ny;
    if (Math.abs(b.vx) < 0.6) b.vx = (b.vx < 0 || (b.vx === 0 && px < 0) ? -1 : 1) * 0.6; // không kẹt trên mép lưới
    ev.push({ k: 'net', tick: s.tick, x: b.x, y: b.y, z: b.z });
  }
}

// Điểm rơi dự đoán: vẽ vòng tròn trên cát, và cho bot trong test
export function landing(ball) {
  const b = { ...ball }, none = [], h = DT / 2;
  for (let i = 0; i < 600; i++) { // cùng cỡ bước với bóng thật thì mới ra đúng chỗ
    const px = b.x, py = b.y;
    b.vy -= BALL_G * h; b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
    collideNet({ tick: 0 }, b, px, none);
    if (b.y <= BALL_R) { // lùi lại đúng lúc vừa chạm cát, không thì vòng tròn rung theo từng nhịp
      const r = py > b.y ? clamp((BALL_R - b.y) / (py - b.y), 0, 1) * h : 0, x = b.x - b.vx * r, z = b.z - b.vz * r;
      return { x, z, t: i >> 1, in: inCourt(x, z) };
    }
  }
  return { x: b.x, z: b.z, t: 300, in: inCourt(b.x, b.z) };
}
