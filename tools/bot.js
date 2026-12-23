// Người chơi giả để test. Chạy tay: node tools/bot.js MÃPHÒNG [số bot] [cổng]
import { WebSocket } from 'ws';
import { fileURLToPath } from 'node:url';
import { realpathSync } from 'node:fs';
import { think } from '../shared/think.js';
import { unpackState } from '../shared/pack.js';
import { randomLook } from '../shared/look.js';

export function botClient({ port = 3000, code, name, delay = 0, auto = true, create = false, solo }) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`), c = { ws, snaps: 0, room: null, id: null, errs: [], toasts: [], maxQueue: 0, evs: [] };
  let seq = 0; const mem = {};
  c.send = (m) => (delay ? setTimeout(() => ws.readyState === 1 && ws.send(JSON.stringify(m)), delay) : ws.send(JSON.stringify(m)));
  c.waitFor = async (fn, ms = 5000) => { const t = Date.now(); while (!fn(c)) { if (Date.now() - t > ms) throw new Error('Hết giờ chờ: ' + fn); await new Promise((r) => setTimeout(r, 10)); } return c; };
  ws.on('open', () => c.send(create ? { t: 'create', solo, name, look: randomLook() } : { t: 'join', code, name, look: randomLook() }));
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.t === 'joined') { c.id = m.you; c.token = m.token; c.code = m.code; }
    if (m.t === 'err') c.errs.push(m); if (m.t === 'toast') c.toasts.push(m.msg);
    if (m.t === 'room') { c.room = m; const me = m.members.find((x) => x.id === c.id); if (auto && !m.playing && me && me.team >= 0 && !me.ready) c.send({ t: 'ready', v: true }); }
    if (m.t === 's') { m.s = unpackState(m.s); c.snaps++; c.bytes = (c.bytes ?? 0) + raw.length; c.last = m; c.evs.push(...(m.e ?? [])); }
  });
  ws.on('error', () => {});
  const timer = setInterval(() => { if (c.last && !c.last.h && c.room?.playing && ws.readyState === 1) { const b = think(c.last.s, c.id, mem); c.send({ t: 'i', s: seq + 1, b: [b, b] }); seq += 2; } }, 33);
  ws.on('close', () => { clearInterval(timer); c.closed = true; });
  return c;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , code, n = 1, port = 3000] = process.argv;
  if (!code) { console.log('Cách dùng: node tools/bot.js MÃPHÒNG [số bot] [cổng]'); process.exit(1); }
  for (let i = 0; i < +n; i++) setTimeout(() => botClient({ code, port: +port, name: `Bot ${i + 1}` }), i * 150);
}
