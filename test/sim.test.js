import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, step, fwd, removePlayer, landing, mayTouch, IN, LEN, WID, NET_H, NET_W, BALL_R } from '../shared/sim.js';
import { packState, unpackState } from '../shared/pack.js';
import { think } from '../shared/think.js';

const roster = (a, b) => [...Array(a)].map((_, i) => ({ id: 'a' + i, team: 0 })).concat([...Array(b)].map((_, i) => ({ id: 'b' + i, team: 1 })));
const rally = (n = 1, m = 1) => { const s = createMatch(roster(n, m)); s.phase = 'rally'; return s; };
const run = (s, inp, n, ev = []) => { for (let i = 0; i < n; i++) step(s, inp, ev); return ev; };
const drop = (s, x, z, o) => { for (const p of s.players) Object.assign(p, { x: p.team ? 1 : -1, z: -5.5, y: 0 }); Object.assign(s.ball, { x, z, y: 0.5, vx: 0, vy: -1, vz: 0, lastTeam: 1, lastPid: 'b0', ...o }); return run(s, {}, 12); };

test('trong sân thì mất điểm, ngoài sân thì người chạm cuối mất điểm', () => {
  let s = rally(); drop(s, -7, 3.5); assert.deepEqual(s.score, [0, 1]);
  s = rally(); drop(s, -7, 4.8); assert.deepEqual(s.score, [1, 0]);
  s = rally(); drop(s, -9.9, 0); assert.deepEqual(s.score, [1, 0]);
  s = rally(); drop(s, -9.1, 0); assert.deepEqual(s.score, [0, 1], 'chạm vạch là trong sân');
});

test('sau điểm thì đội thắng điểm giao bóng', () => { const s = rally(); drop(s, -7, 3.5); run(s, {}, 120); assert.equal(s.phase, 'serve'); assert.equal(s.servePid, 'b0'); });

test('chạm lần thứ tư là lỗi', () => {
  const s = rally(), p = s.players[0];
  Object.assign(s.ball, { x: p.x, z: p.z, y: 2.2, vx: 0, vy: -1, vz: 0, lastTeam: 0, lastPid: 'x', touches: 3 });
  const ev = run(s, {}, 20); assert.deepEqual(s.score, [0, 1]); assert.equal(ev.find((e) => e.k === 'point').why, 'touches');
});

test('giao bóng luôn vào sân đối phương, cả hai đội, mọi hướng', () => {
  for (const team of [0, 1]) for (const hold of [1, 12, 36]) for (const dir of [0, IN.L, IN.R]) for (const jump of [0, 1]) {
    const s = createMatch(roster(1, 1), 11, team), id = s.servePid;
    const other = s.players.find((p) => p.id !== id); other.x = other.x > 0 ? 10 : -10; other.z = 6;
    if (jump) { run(s, { [id]: IN.JUMP | IN.HIT }, 8); run(s, { [id]: IN.HIT }, 10); } else run(s, { [id]: IN.HIT }, hold);
    step(s, { [id]: dir }); const l = landing(s.ball);
    assert.equal(s.phase, 'rally'); assert.ok(l.in && (team ? l.x < 0 : l.x > 0), JSON.stringify({ team, hold, dir, jump, l }));
    if (dir) assert.equal(Math.sign(l.z), (dir === IN.R ? 1 : -1) * (team ? -1 : 1), 'đúng hướng trái/phải của người chơi');
  }
});

test('không giao thì hết 8 giây tự giao', () => { const s = createMatch(roster(1, 1)); assert.ok(run(s, {}, 482).some((e) => e.k === 'serve')); });

test('đập: vào sân, gồng lâu mạnh hơn, trái/phải đúng hướng', () => {
  const smash = (hold, bits) => {
    const s = rally(), p = s.players[0]; Object.assign(p, { x: -1.6, z: 0, y: 1.2, vy: 0, charge: hold, prev: IN.HIT });
    Object.assign(s.ball, { x: -1.3, z: 0, y: 3.2, vx: 0, vy: 0, vz: 0, lastTeam: 0, lastPid: 'z', touches: 1 });
    const e = step(s, { a0: bits }).find((q) => q.k === 'smash' || q.k === 'pass'); return { e, l: landing(s.ball) };
  };
  const a = smash(2, 0), b = smash(35, 0); assert.equal(a.e.k, 'smash'); assert.ok(b.e.v > a.e.v + 5, `${a.e.v} -> ${b.e.v}`);
  for (const bits of [0, IN.L, IN.R, IN.F, IN.F | IN.L, IN.B, IN.DIVE]) for (const h of [2, 35]) { const { l } = smash(h, bits); assert.ok(l.in && l.x > 0, JSON.stringify({ bits, h, l })); }
  assert.ok(smash(20, IN.L).l.z < -2 && smash(20, IN.R).l.z > 2); assert.ok(smash(20, IN.B).l.x < 2.5, 'bỏ nhỏ phải rơi gần lưới');
});

test('lượt chạm thứ ba luôn đưa bóng qua lưới', () => {
  const s = rally(2, 1), p = s.players[0]; Object.assign(p, { x: -5, z: 1, charge: 10, prev: IN.HIT });
  Object.assign(s.ball, { x: -5, z: 1, y: 1.4, vx: 0, vy: 0, vz: 0, lastTeam: 0, lastPid: 'a1', touches: 2 });
  run(s, {}, 9); const l = landing(s.ball); assert.ok(l.x > 0 && l.in);
});

test('chắn bóng trên lưới', () => {
  const s = rally(), p = s.players[0]; Object.assign(p, { x: -0.6, z: 0, y: 1, vy: 0 });
  Object.assign(s.ball, { x: 0.1, z: 0.1, y: 2.8, vx: -14, vy: -2, vz: 0, lastTeam: 1, lastPid: 'b0', touches: 2, side: 1 });
  const ev = run(s, {}, 6); assert.ok(ev.some((e) => e.k === 'block')); assert.ok(s.ball.vx > 0);
});

test('chắn xong bóng cắm xuống gần lưới bên kia; nhảy chưa tới thì hụt', () => {
  for (const team of [0, 1]) for (const v of [11, 14, 18]) for (const [gap, y] of [[0.5, 1], [0.8, 0.8], [0.95, 1.1], [0.5, 0.2]]) {
    const s = rally(), f = fwd(team), p = s.players[team]; Object.assign(p, { x: -f * gap, z: 0, y, vy: 0.5 }); Object.assign(s.players[1 - team], { x: f * 7, z: 3.5 });
    Object.assign(s.ball, { x: f * 0.9, z: 0.1, y: 2.75, vx: -f * v, vy: -1, vz: 0, lastTeam: 1 - team, lastPid: s.players[1 - team].id, touches: 2, side: 1 - team, ghost: -1 });
    const ev = run(s, {}, 70), k = ev.find((e) => e.k === 'block'), pt = ev.find((e) => e.k === 'point'), tag = `đội ${team}, ${v} m/s, cách lưới ${gap}, cao ${y}`;
    if (y < 0.5) { assert.equal(k, undefined, tag); continue; }
    assert.ok(k, tag); assert.equal(pt?.team, team, tag); assert.ok(pt.x * f > 1.2 && pt.x * f < 3.2, tag + ' rơi ở ' + pt.x); assert.ok(pt.tick - k.tick < 40, tag);
  }
});

test('bóng chỉ bật khi đã tới gần tay: đập, đỡ và chuyền', () => {
  for (const team of [0, 1]) for (const side of [-0.9, 0, 0.9]) for (const [y, by, vy, hold, up] of [[1.1, 3.7, -3, IN.HIT, 1.9], [0, 2.5, -5, IN.HIT, 1.2], [0, 2.5, -5, IN.SET, 1.6]]) {
    const s = rally(2, 2), f = fwd(team), p = s.players.find((q) => q.team === team); Object.assign(p, { x: -f * 3, z: 0, y, vy: 0, charge: hold === IN.HIT ? 10 : 0, prev: hold === IN.HIT ? IN.HIT : 0 });
    s.players.filter((q) => q.team === team)[1].z = 3.9; Object.assign(s.ball, { x: -f * 2.8, z: side, y: by, vx: 0, vy, vz: 0, lastTeam: 1 - team, lastPid: 'z', touches: 1, side: team, ghost: -1 });
    let e; for (let i = 0; i < 14 && !e; i++) e = step(s, { [p.id]: hold === IN.SET ? IN.SET : 0 }).find((q) => q.k === 'pass' || q.k === 'smash');
    const tag = JSON.stringify({ team, side, hold }); assert.ok(e, tag); assert.ok(Math.hypot(e.x - p.x, e.z - p.z) < 0.7, tag + ' lệch ngang'); assert.ok(Math.abs(e.y - p.y - up) < 0.8, tag + ' cao ' + (e.y - p.y));
  }
});

test('phải hơn 2 điểm mới thắng', () => {
  const s = rally(); s.score = [10, 10]; drop(s, 5, 0); assert.equal(s.winner, -1); s.phase = 'rally'; drop(s, 5, 0); assert.equal(s.winner, 0);
  run(s, {}, 120); assert.equal(s.phase, 'over');
});

test('người giao bóng rời trận thì đồng đội giao', () => { const s = createMatch(roster(2, 1)); removePlayer(s, 'a0'); assert.equal(s.servePid, 'a1'); });

test('gói rồi mở gói không mất dữ liệu', () => { const s = rally(2, 2); run(s, {}, 30); const u = unpackState(JSON.parse(JSON.stringify(packState(s)))); assert.deepEqual(Object.keys(u).sort(), Object.keys(s).sort()); assert.deepEqual(Object.keys(u.players[0]), Object.keys(s.players[0])); assert.ok(Math.abs(u.ball.y - s.ball.y) < 0.001); });

test('bot đánh hết trận: không kẹt, không lọt lưới, không số lỗi', () => {
  for (const [n, m] of [[1, 1], [2, 2], [2, 1]]) { const c = {}, why = {}; let ticks = 0, rallies = 0;
    for (let g = 0; g < 8; g++) {
      const s = createMatch(roster(n, m), 11, g % 2), mem = {}, ev = []; let t = 0, px = s.ball.x;
      for (; t < 60 * 60 * 15 && s.phase !== 'over'; t++) {
        step(s, Object.fromEntries(s.players.map((p) => [p.id, think(s, p.id, (mem[p.id] ??= {}))])), ev);
        for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) assert.ok(Number.isFinite(s.ball[k]));
        assert.ok(s.ball.y >= BALL_R - 1e-6);
        if (s.phase === 'rally' && s.ball.y < NET_H - 0.1 && Math.abs(s.ball.z) < NET_W) assert.ok(px * s.ball.x > 0, 'bóng xuyên lưới');
        px = s.ball.x;
        for (const p of s.players) assert.ok((p.team === 0 ? p.x < 0 : p.x > 0) && p.y >= 0);
      }
      assert.equal(s.phase, 'over'); ticks += t; for (const e of ev) { c[e.k] = (c[e.k] ?? 0) + 1; if (e.k === 'point') { rallies++; why[e.why] = (why[e.why] ?? 0) + 1; } }
    }
    console.log(`${n}v${m}`, `${(ticks / 480).toFixed(0)}s/trận`, `${((c.pass + c.bump + c.smash + (c.dig ?? 0)) / rallies).toFixed(1)} chạm/điểm`, JSON.stringify(c), JSON.stringify(why));
  }
});

test('nút chuyền: bóng tới chỗ đồng đội, cả hai đội; bấm sớm hay giữ sẵn đều được', () => {
  for (const team of [0, 1]) for (const [mx, mz] of [[2, 3], [3, -2], [6, 1]]) for (const tap of [0, 1]) {
    const s = rally(2, 2), f = team ? -1 : 1, [p, m] = s.players.filter((q) => q.team === team);
    Object.assign(p, { x: -f * 5.5, z: 0 }); Object.assign(m, { x: -f * mx, z: mz });
    Object.assign(s.ball, { x: -f * 5.5, z: 0.3, y: 3.2, vx: 0, vy: -4, vz: 0, lastTeam: 1 - team, lastPid: 'z', touches: 1, side: team });
    const ev = tap ? run(s, { [p.id]: IN.SET }, 1) : []; run(s, tap ? {} : { [p.id]: IN.SET }, 14, ev);
    const e = ev.find((q) => q.k === 'pass'), l = landing(s.ball); assert.equal(e?.to, m.id); assert.equal(s.ball.touches, 1);
    assert.ok(Math.abs(l.z - mz) < 0.3 && Math.abs(-f * l.x - Math.min(3.4, mx)) < 0.3 && l.in, JSON.stringify({ team, mx, mz, l }));
  }
});

test('nút chuyền: một mình thì tự tung gần lưới, lượt thứ ba thì qua lưới', () => {
  const go = (touches) => { const s = rally(1, 1), p = s.players[0]; Object.assign(p, { x: -4, z: 1 }); Object.assign(s.ball, { x: -4, z: 1, y: 1.6, vx: 0, vy: -1, vz: 0, lastTeam: 0, lastPid: 'x', touches }); for (let i = 0; i < 12 && !step(s, { a0: IN.SET }).some((e) => e.k === 'pass'); i++); return landing(s.ball); };
  const a = go(1); assert.ok(a.x < -1 && a.x > -2.2 && a.in); const b = go(2); assert.ok(b.x > 0 && b.in);
});

test('một người chạm 2 lần liền là lỗi; đội một người thì miễn; chắn bóng không tính', () => {
  const go = (n, o, bits = 0) => { const s = rally(n, 1), p = s.players[0]; if (n > 1) s.players[1].z = 3.5; s.tick = 100; Object.assign(p, { x: -4, z: 0 }); Object.assign(s.ball, { x: -4, z: 0, y: 2.6, vx: 0, vy: -3, vz: 0, lastTeam: 0, lastPid: 'a0', lastTick: 50, touches: 1, ...o }); return { s, ev: run(s, { a0: bits }, 15) }; };
  for (const bits of [0, IN.SET, IN.HIT]) { const { s, ev } = go(2, {}, bits), e = ev.find((q) => q.k === 'point'); assert.equal(e?.why, 'double', 'phím ' + bits); assert.equal(e.bad, 'a0'); assert.deepEqual(s.score, [0, 1]); }
  assert.deepEqual(go(1, {}).s.score, [0, 0], 'một mình thì được'); assert.deepEqual(go(2, { lastPid: 'a1' }).s.score, [0, 0], 'đồng đội vừa chạm thì được');
  assert.deepEqual(go(2, { touches: 0 }).s.score, [0, 0], 'vừa chắn xong thì được'); assert.deepEqual(go(2, { lastTeam: 1, lastPid: 'b0' }).s.score, [0, 0], 'bóng từ đối phương thì được');
  const late = go(2, { lastTick: 90, y: 1.6, vy: 3.6 }, IN.SET); assert.deepEqual(late.s.score, [0, 0], 'bấm hơi trễ sau khi chạm thì bỏ qua');
  const s = rally(2, 1); Object.assign(s.ball, { lastTeam: 0, lastPid: 'a0', touches: 1 }); assert.equal(mayTouch(s, s.players[0]), false); removePlayer(s, 'a1'); assert.equal(mayTouch(s, s.players[0]), true, 'đồng đội rời trận thì hết luật này');
});

test('phát bóng dẫm vạch là mất điểm; lùi ra kịp hoặc nhảy từ sau vạch thì được', () => {
  for (const team of [0, 1]) {
    const start = () => { const s = createMatch(roster(1, 1), 11, team); return [s, s.servePid]; };
    let [s, id] = start(); run(s, { [id]: IN.F }, 30); assert.equal(s.players.find((p) => p.id === id).foot, 1); run(s, { [id]: IN.HIT }, 10);
    let ev = run(s, {}, 2); assert.equal(ev.find((e) => e.k === 'point')?.why, 'foot'); assert.equal(s.score[1 - team], 1); assert.ok(!ev.some((e) => e.k === 'serve')); run(s, {}, 130); assert.equal(s.phase, 'serve'); assert.equal(s.serveTeam, 1 - team);
    [s, id] = start(); run(s, { [id]: IN.F }, 30); run(s, { [id]: IN.B }, 40); run(s, { [id]: IN.HIT }, 10); ev = run(s, {}, 2); assert.ok(ev.some((e) => e.k === 'serve'), 'lùi ra kịp');
    [s, id] = start(); run(s, { [id]: IN.F | IN.JUMP | IN.HIT }, 1); run(s, { [id]: IN.F | IN.HIT }, 18); assert.ok(Math.abs(s.players.find((p) => p.id === id).x) < LEN, 'đang bay trong sân'); ev = run(s, {}, 2); assert.ok(ev.some((e) => e.k === 'serve'), 'nhảy từ sau vạch');
    [s, id] = start(); run(s, { [id]: IN.F }, 30); run(s, { [id]: IN.JUMP | IN.HIT }, 1); run(s, { [id]: IN.HIT }, 12); ev = run(s, {}, 2); assert.equal(ev.find((e) => e.k === 'point')?.why, 'foot', 'giậm nhảy trong sân');
    [s, id] = start(); run(s, { [id]: IN.F }, 30); ev = run(s, {}, 480); assert.equal(ev.find((e) => e.k === 'point')?.why, 'foot', 'hết giờ mà còn đứng trong sân');
  }
});

test('đếm số chạm trong pha bóng và số điểm ăn liền', () => {
  const s = rally(2, 1); Object.assign(s.players[0], { x: -4, z: 0 }); s.players[1].z = 3.5; Object.assign(s.ball, { x: -4, z: 0, y: 2.4, vy: -3, lastTeam: 1, lastPid: 'b0' });
  run(s, {}, 15); assert.equal(s.rally, 1);
  const m = createMatch(roster(1, 1)), got = []; for (const x of [5, 5, 5, -5]) { m.phase = 'rally'; m.rally = 7; drop(m, x, 3.5); got.push([m.streakTeam, m.streak]); run(m, {}, 120); assert.equal(m.rally, 0); }
  assert.deepEqual(got, [[0, 1], [0, 2], [0, 3], [1, 1]]);
});

test('vòng báo điểm rơi đứng yên suốt đường bay và đúng chỗ bóng chạm cát', () => {
  for (const [vx, vy, vz] of [[4, 9, 1.5], [17, 1, -2], [9, 6, 2.5]]) {
    const s = rally(); for (const p of s.players) Object.assign(p, { x: p.team ? 1 : -1, z: -5.5, y: 0 });
    Object.assign(s.ball, { x: -5, z: 0, y: 3, vx, vy, vz, lastTeam: 0, lastPid: 'a0' });
    const first = landing(s.ball); let last = s.ball;
    for (let i = 0; i < 200 && s.phase === 'rally'; i++) { const l = landing(s.ball); assert.ok(Math.hypot(l.x - first.x, l.z - first.z) < 0.01, `vòng xê dịch ở nhịp ${i}`); last = { ...s.ball }; run(s, {}, 1); }
    assert.notEqual(s.phase, 'rally'); const k = (first.x - last.x) / last.vx; assert.ok(k >= -1e-6 && k <= 1 / 60 + 1e-6, 'bóng chạm cát đúng trong vòng');
  }
});
