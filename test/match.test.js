import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../server.js';
import { botClient } from '../tools/bot.js';

test('đánh trọn trận ngắn qua mạng, trễ 40 ms mỗi chiều đi, rồi về phòng chờ', { timeout: 120000 }, async () => {
  const s = await startServer({ port: 0, host: "127.0.0.1", countdown: 100, overTime: 400, targets: [2, 11] }); const cs = [];
  for (let i = 0; i < 5; i++) { const c = botClient({ port: s.port, name: "P" + i, auto: false, delay: 40, create: i === 0, code: cs[0]?.code }); await c.waitFor((x) => x.room); cs.push(c); } cs[0].send({ t: 'target', v: 2 });
  await cs[0].waitFor((c) => c.room.target === 2); const t0 = Date.now(); cs.slice(0, 4).forEach((c) => c.send({ t: "ready", v: true }));
  await cs[4].waitFor((c) => c.last); await cs[4].waitFor((c) => c.room.last, 100000); const sec = (Date.now() - t0) / 1000;
  console.log('tỉ số', cs[4].room.last.score.join('-'), sec.toFixed(0) + 's', 'gói/giây', (cs[4].snaps / sec).toFixed(1), 'KB/giây', (cs[4].bytes / sec / 1024).toFixed(1), 'nhịp/giây', (cs[4].last.s.tick / sec).toFixed(1));
  await cs[4].waitFor((c) => !c.room.playing); assert.ok(cs[0].room.members.every((m) => !m.ready)); await s.close();
});
