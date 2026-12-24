import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { startServer } from '../server.js';
import { botClient } from '../tools/bot.js';

const boot = (o) => startServer({ port: 0, host: '127.0.0.1', countdown: 100, offlineGrace: 600, overTime: 400, ...o });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function four(port, extra = 0, opt = {}) {
  const a = botClient({ port, name: 'A', create: true, auto: false, ...opt }); await a.waitFor((c) => c.room);
  const rest = []; for (let i = 0; i < 3 + extra; i++) { const c = botClient({ port, name: 'N' + i, code: a.code, auto: false, ...opt }); await c.waitFor((x) => x.room); rest.push(c); }
  return [a, ...rest];
}
const ready = (cs) => cs.forEach((c) => c.send({ t: 'ready', v: true }));

test('4 người vào chơi, người thứ 5 và 6 là khán giả và vẫn xem được', async () => {
  const s = await boot(); const cs = await four(s.port, 2);
  await cs[0].waitFor((c) => c.room.members.length === 6);
  const teams = cs[0].room.members.map((m) => m.team);
  assert.deepEqual([...teams].sort(), [-1, -1, 0, 0, 1, 1]);
  cs[5].send({ t: 'seat', team: 0 }); cs[5].send({ t: 'ready', v: true }); await sleep(80);
  assert.equal(cs[0].room.members[5].team, -1, 'không chen được vào đội đã đủ');
  ready(cs.slice(0, 4)); for (const c of cs) await c.waitFor((x) => x.snaps > 20);
  assert.equal(cs[5].last.s.players.length, 4);
  cs[5].send({ t: 'emo', e: '🔥' }); cs[5].send({ t: 'i', s: 1, b: [31] }); await sleep(50);
  await s.close();
});

test('vào giữa trận là khán giả', async () => {
  const s = await boot(); const a = botClient({ port: s.port, name: 'A', create: true }); await a.waitFor((c) => c.room);
  const b = botClient({ port: s.port, name: 'B', code: a.code }); await b.waitFor((c) => c.snaps > 3);
  const c = botClient({ port: s.port, name: 'C', code: a.code.toLowerCase() }); await c.waitFor((x) => x.snaps > 3);
  assert.equal(c.room.members[2].team, -1); await s.close();
});

test('rớt mạng: trận tạm dừng, vào lại đúng chỗ; quá hạn thì trận dừng', async () => {
  const s = await boot(); const a = botClient({ port: s.port, name: 'A', create: true }); await a.waitFor((c) => c.room);
  const b = botClient({ port: s.port, name: 'B', code: a.code }); await b.waitFor((c) => c.snaps > 20);
  b.ws.terminate(); await a.waitFor((c) => c.last.h?.r === 'offline');
  const t0 = a.last.s.tick; await sleep(150); assert.equal(a.last.s.tick, t0, 'trận phải đứng yên');
  const ws = new WebSocket(`ws://127.0.0.1:${s.port}`); await new Promise((r) => ws.on('open', r));
  const got = new Promise((r) => ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'joined') r(m); }));
  ws.send(JSON.stringify({ t: 'join', code: a.code, token: b.token })); assert.equal((await got).you, b.id);
  await a.waitFor((c) => !c.last.h && c.last.s.tick > t0 + 5);
  ws.terminate(); await a.waitFor((c) => !c.room.playing, 3000); assert.match(a.toasts.join(), /đã rời/); await s.close();
});

test('2v2 mất một người thì đội còn lại vẫn chơi tiếp', async () => {
  const s = await boot(); const cs = await four(s.port); ready(cs); await cs[0].waitFor((c) => c.snaps > 20);
  cs[1].send({ t: 'leave' }); await cs[0].waitFor((c) => c.last.s.players.length === 3 && !c.last.h);
  const t = cs[0].last.s.tick; await cs[0].waitFor((c) => c.last.s.tick > t + 20); await s.close();
});

test('dữ liệu bậy không làm sập server', async () => {
  const s = await boot(); const ws = new WebSocket(`ws://127.0.0.1:${s.port}`); await new Promise((r) => ws.on('open', r)); const out = []; ws.on('message', (d) => out.push(JSON.parse(d)));
  for (const x of ['', '{', 'null', '[]', '1', '{"t":"i"}', '{"t":"join"}', '{"t":"join","code":{}}', '{"t":"create","name":{"a":1},"look":"x"}', '{"t":"seat","team":9}', '{"t":"target","v":-1}', '{"t":"i","s":"x","b":1e9}', '{"t":"i","s":1,"b":[{},null,1e99]}', '{"t":"emo","e":"<b>"}', '{"t":"ready","v":{}}']) ws.send(x);
  await sleep(150); assert.ok(out.some((m) => m.t === 'joined'));
  for (const u of ['/server.js', '/package.json', '/../server.js', '/%2e%2e/server.js']) assert.equal((await fetch(`http://127.0.0.1:${s.port}${u}`)).status, 404);
  for (const u of ['/', '/style.css', '/js/main.js', '/js/render.js', '/js/audio.js', '/js/models.js', '/js/world.js', '/js/touch.js', '/js/human.js', '/js/body.js', '/js/sdf.js', '/shared/pack.js', '/lib/three.module.js', '/lib/three.core.js', '/healthz', '/shared/sim.js', '/shared/look.js']) assert.equal((await fetch(`http://127.0.0.1:${s.port}${u}`)).status, 200);
  await s.close();
});

test('chơi một mình: có sẵn máy, bấm sẵn sàng là đánh; bạn vào sau thì thay chỗ máy', async () => {
  const s = await boot(); const ws = botClient({ port: s.port, name: 'A', create: true, solo: true, auto: false }); await ws.waitFor((c) => c.room);
  assert.equal(ws.room.size, 1); assert.deepEqual(ws.room.members.map((m) => [m.team, !!m.bot]), [[0, false], [1, true]]);
  ws.send({ t: 'level', v: 2 }); ws.send({ t: 'level', v: 9 }); await ws.waitFor((c) => c.room.level === 2);
  ready([ws]); await ws.waitFor((c) => c.last && !c.last.h && c.last.s.phase === 'rally' && c.last.s.tick > 200, 12000);
  ws.send({ t: 'stop' }); await ws.waitFor((c) => !c.room.playing); assert.ok(ws.room.members[1].ready && !ws.room.members[0].ready);
  const b = botClient({ port: s.port, name: 'B', code: ws.code, auto: false }); await b.waitFor((c) => c.room);
  assert.deepEqual(b.room.members.map((m) => [m.name, m.team]), [['A', 0], ['B', 1]]);
  const c = botClient({ port: s.port, name: 'C', code: ws.code, auto: false }); await c.waitFor((x) => x.room); assert.equal(c.room.members[2].team, -1, '1 đấu 1 thì người thứ 3 là khán giả');
  await s.close();
});

test('2 người cùng đội đấu 2 máy; chỉ chủ phòng chỉnh được; đổi 1 đấu 1 thì bỏ bớt máy trước', async () => {
  const s = await boot(); const a = botClient({ port: s.port, name: 'A', create: true, auto: false }); await a.waitFor((c) => c.room);
  const b = botClient({ port: s.port, name: 'B', code: a.code, auto: false }); await b.waitFor((c) => c.room);
  b.send({ t: 'addbot', team: 1 }); b.send({ t: 'size', v: 1 }); b.send({ t: 'seat', team: 0 }); await a.waitFor((c) => c.room.members[1]?.team === 0);
  assert.equal(a.room.members.length, 2); assert.equal(a.room.size, 2);
  for (let i = 0; i < 4; i++) a.send({ t: 'addbot', team: 1 }); a.send({ t: 'addbot', team: 0 }); await a.waitFor((c) => c.room.members.length === 4); await sleep(50);
  assert.deepEqual(a.room.members.map((m) => m.team), [0, 0, 1, 1]); assert.equal(new Set(a.room.members.map((m) => m.name)).size, 4);
  ready([a, b]); await a.waitFor((c) => c.last?.s.players.length === 4 && !c.last.h);
  b.send({ t: 'leave' }); await a.waitFor((c) => c.last.s.players.length === 3 && !c.last.h); a.send({ t: 'stop' }); await a.waitFor((c) => !c.room.playing);
  a.send({ t: 'addbot', team: 0 }); await a.waitFor((c) => c.room.members.length === 4); a.send({ t: 'size', v: 1 }); await a.waitFor((c) => c.room.size === 1);
  assert.deepEqual(a.room.members.map((m) => [m.team, !!m.bot]).sort(), [[0, false], [1, true]]);
  await s.close();
});

test('người thật rời hết thì máy không tự chơi tiếp', async () => {
  const s = await boot(); const a = botClient({ port: s.port, name: 'A', create: true, auto: false }); await a.waitFor((c) => c.room);
  const r = s.rooms.get(a.code); a.send({ t: 'addbot', team: 0 }); a.send({ t: 'addbot', team: 1 }); a.send({ t: 'addbot', team: 1 }); ready([a]);
  await a.waitFor((c) => c.last); a.send({ t: 'leave' }); await sleep(80);
  assert.equal(r.match, null); assert.equal(r.hostId, null); assert.equal(r.humans().length, 0);
  const b = botClient({ port: s.port, name: 'B', code: a.code, auto: false }); await b.waitFor((c) => c.room); assert.equal(b.room.host, b.id, 'người mới vào thành chủ phòng');
  await s.close();
});
