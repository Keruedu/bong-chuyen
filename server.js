import http from 'node:http';
import os from 'node:os';
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { randomBytes, randomInt, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { createMatch, step, removePlayer, DT, IN_MASK } from './shared/sim.js';
import { cleanLook, EMOJIS } from './shared/look.js';
import { packState, packEvents } from './shared/pack.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const LIMITS = { rooms: 50, members: 30, sockets: 300, name: 14 };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const FILES = new Map([
  ['/', 'public/index.html'], ['/style.css', 'public/style.css'],
  ['/js/main.js', 'public/js/main.js'], ['/js/render.js', 'public/js/render.js'], ['/js/audio.js', 'public/js/audio.js'],
  ['/js/models.js', 'public/js/models.js'], ['/js/world.js', 'public/js/world.js'], ['/js/touch.js', 'public/js/touch.js'],
  ['/shared/sim.js', 'shared/sim.js'], ['/shared/look.js', 'shared/look.js'], ['/shared/pack.js', 'shared/pack.js'],
  ['/lib/three.module.js', 'node_modules/three/build/three.module.js'], ['/lib/three.core.js', 'node_modules/three/build/three.core.js'],
]);

// Đọc một lần, nén sẵn; file đổi thì tự đọc lại
const cache = new Map();
function loadFile(file) {
  const full = path.join(ROOT, file), mtime = statSync(full).mtimeMs, hit = cache.get(file);
  if (hit?.mtime === mtime) return hit;
  const raw = readFileSync(full), f = { mtime, raw, gz: gzipSync(raw), etag: '"' + createHash('sha1').update(raw).digest('hex').slice(0, 16) + '"' };
  cache.set(file, f); return f;
}

// IP trong mạng nội bộ, bỏ qua card mạng ảo (WSL, Docker, VPN...)
export function lanIPs() {
  const out = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      const virtual = /vethernet|wsl|docker|virtualbox|vmware|hyper-v|tailscale|zerotier|vpn|tap|tun/i.test(name);
      out.push({ ip: a.address, rank: (virtual ? 10 : 0) + (a.address.startsWith('192.168.') ? 0 : a.address.startsWith('10.') ? 1 : 2) });
    }
  }
  return out.sort((x, y) => x.rank - y.rank).map((x) => x.ip);
}

export function startServer({ port = 3000, host = '0.0.0.0', offlineGrace = 20000, countdown = 3000, overTime = 9000, targets = [7, 11, 15] } = {}) {
  const rooms = new Map();

  const server = http.createServer((req, res) => {
    const url = req.url.split('?')[0], file = FILES.get(url);
    if (url === '/healthz') { res.writeHead(200).end('ok'); return; }
    if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) { res.writeHead(404).end('Not found'); return; }
    let f;
    try { f = loadFile(file); } catch { res.writeHead(500).end('Error'); return; }
    const head = { 'content-type': TYPES[path.extname(file)], 'cache-control': 'no-cache', etag: f.etag, vary: 'accept-encoding', 'x-content-type-options': 'nosniff', 'x-frame-options': 'SAMEORIGIN' };
    if (req.headers['if-none-match'] === f.etag) { res.writeHead(304, head).end(); return; }
    const gz = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
    if (gz) head['content-encoding'] = 'gzip';
    res.writeHead(200, head).end(req.method === 'HEAD' ? undefined : gz ? f.gz : f.raw);
  });

  const wss = new WebSocketServer({ server, maxPayload: 2048 });
  const send = (m, msg) => { if (m.ws && m.ws.readyState === 1) m.ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); };
  const cleanName = (n) => String(n ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, LIMITS.name) || 'Vô danh';

  class Room {
    constructor(code) {
      this.code = code; this.members = new Map(); this.hostId = null; this.target = 11;
      this.match = null; this.hold = null; this.overAt = 0; this.evs = []; this.emptySince = 0; this.last = null; this.nextId = 1;
    }
    all(msg) { const str = JSON.stringify(msg); for (const m of this.members.values()) send(m, str); }
    seated(t) { return [...this.members.values()].filter((m) => m.team === t); }
    sync() {
      this.all({
        t: 'room', code: this.code, host: this.hostId, target: this.target, playing: !!this.match, last: this.last,
        members: [...this.members.values()].map((m) => ({ id: m.id, name: m.name, look: m.look, team: m.team, ready: m.ready, online: m.online })),
      });
    }
    add(ws, name, look) {
      const m = { id: 'p' + this.nextId++, token: randomBytes(12).toString('hex'), name, look, team: -1, ready: false, online: true, ws, queue: [], bits: 0, ack: 0, emoAt: 0 };
      if (!this.match) m.team = [0, 1].sort((a, b) => this.seated(a).length - this.seated(b).length).find((t) => this.seated(t).length < 2) ?? -1;
      this.members.set(m.id, m);
      this.hostId ??= m.id;
      return m;
    }
    welcome(m) {
      send(m, { t: 'joined', you: m.id, token: m.token, code: this.code, lan: host === '0.0.0.0' ? lanIPs()[0] : undefined });
      this.sync();
      if (this.match) send(m, this.snapshot([]));
    }
    drop(m) { // rời hẳn
      this.members.delete(m.id);
      if (this.hostId === m.id) this.hostId = ([...this.members.values()].find((x) => x.online) ?? [...this.members.values()][0])?.id ?? null;
      if (this.match && m.team >= 0) {
        removePlayer(this.match, m.id);
        if (this.match.phase !== 'over' && this.match.players.every((p) => p.team !== m.team)) {
          this.endMatch(); this.all({ t: 'toast', msg: `${m.name} đã rời, trận đấu dừng lại` });
        }
      }
      if (this.hold?.id === m.id) this.hold = this.match && { r: 'start', until: Date.now() + countdown };
      this.sync();
    }
    offline(m) {
      m.online = false; m.offAt = Date.now(); m.ws = null; m.queue = []; m.bits = 0; m.ready = false;
      if (this.hostId === m.id) this.hostId = [...this.members.values()].find((x) => x.online)?.id ?? m.id;
      this.sync();
    }
    maybeStart() {
      const ps = [...this.members.values()].filter((m) => m.team >= 0);
      if (this.match || !this.seated(0).length || !this.seated(1).length || !ps.every((m) => m.ready && m.online)) return;
      ps.sort((a, b) => a.team - b.team);
      for (const m of ps) { m.queue = []; m.bits = 0; }
      this.match = createMatch(ps, this.target, randomInt(2));
      this.evs = []; this.last = null; this.overAt = 0;
      this.hold = { r: 'start', until: Date.now() + countdown };
      this.sync();
    }
    endMatch() {
      this.match = null; this.hold = null; this.overAt = 0;
      for (const m of this.members.values()) m.ready = false;
    }
    snapshot(evs) {
      const a = {};
      for (const p of this.match.players) a[p.id] = this.members.get(p.id)?.ack ?? 0;
      const h = this.hold && { r: this.hold.r, name: this.hold.name, left: Math.max(0, Math.ceil((this.hold.until - Date.now()) / 1000)) };
      return { t: 's', s: packState(this.match), a, ...(evs.length && { e: packEvents(evs) }), ...(h && { h }) };
    }
    tick() {
      const now = Date.now();
      for (const m of [...this.members.values()]) if (!m.online && now - m.offAt > offlineGrace) this.drop(m);
      if (!this.match) return;
      const off = this.match.phase !== 'over' && this.match.players.map((p) => this.members.get(p.id)).find((m) => m && !m.online);
      if (off) { if (this.hold?.id !== off.id) this.hold = { r: 'offline', id: off.id, name: off.name, until: off.offAt + offlineGrace }; }
      else if (this.hold?.r === 'offline') this.hold = { r: 'start', until: now + countdown }; // vào lại thì đếm ngược rồi chơi tiếp
      else if (this.hold && now >= this.hold.until) this.hold = null;

      const inputs = {};
      for (const p of this.match.players) {
        const m = this.members.get(p.id);
        if (!m) continue;
        if (this.hold) { if (m.queue.length) m.ack = m.queue.at(-1).s; m.queue = []; m.bits = 0; continue; }
        while (m.queue.length > 6) m.ack = m.queue.shift().s; // máy client chạy nhanh hơn thì bỏ bớt
        const q = m.queue.shift();
        if (q) { m.bits = q.b; m.ack = q.s; m.starve = 0; }
        else if (++m.starve > 20) m.bits = 0; // mất input 1/3 giây thì coi như thả phím
        inputs[p.id] = m.bits;
      }
      if (!this.hold) step(this.match, inputs, this.evs);
      if (this.match.phase === 'over' && !this.overAt) {
        this.overAt = now + overTime;
        this.last = {
          score: this.match.score, winner: this.match.winner,
          players: this.match.players.map((p) => ({ name: this.members.get(p.id)?.name, team: p.team, points: p.points, smashes: p.smashes, saves: p.saves })),
        };
        this.sync();
      }
      if (this.overAt && now > this.overAt) { this.endMatch(); this.sync(); }
    }
    broadcast() {
      if (!this.match) return;
      const str = JSON.stringify(this.snapshot(this.evs));
      this.evs = [];
      // client nghẽn mạng thì bỏ qua gói này, gói sau có đủ trạng thái mới
      for (const m of this.members.values()) if (m.ws && m.ws.bufferedAmount < 65536) send(m, str);
    }
  }

  function newCode() {
    const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    for (;;) {
      const c = Array.from({ length: 4 }, () => abc[randomInt(abc.length)]).join('');
      if (!rooms.has(c)) return c;
    }
  }

  wss.on('connection', (ws) => {
    if (wss.clients.size > LIMITS.sockets) { ws.close(); return; }
    let room = null, me = null, budget = 200;
    const refill = setInterval(() => { budget = 200; }, 1000); // tối đa 200 tin/giây
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('close', () => { clearInterval(refill); if (room && me && me.ws === ws) room.offline(me); });
    const err = (msg, code) => ws.send(JSON.stringify({ t: 'err', msg, code }));

    ws.on('message', (raw) => {
      if (--budget < 0) return;
      let d;
      try { d = JSON.parse(raw); } catch { return; }
      if (!d || typeof d !== 'object') return;
      if (d.t === 'ping') { ws.send(JSON.stringify({ t: 'pong', n: d.n })); return; }

      if (!room) {
        if (d.t === 'create') {
          if (rooms.size >= LIMITS.rooms) return err('Server đang đầy phòng, thử lại sau nhé');
          room = new Room(newCode()); rooms.set(room.code, room);
        } else if (d.t === 'join') {
          room = rooms.get(String(d.code ?? '').toUpperCase());
          if (!room) return err('Không tìm thấy phòng này. Phòng tự xóa khi mọi người đã rời.', 'noroom');
          const back = typeof d.token === 'string' && [...room.members.values()].find((m) => m.token === d.token);
          if (back) {
            const old = back.ws;
            back.ws = ws; back.online = true; back.queue = []; back.ack = 0; me = back;
            if (old) old.close(4001);
            return room.welcome(me);
          }
          if (room.members.size >= LIMITS.members) { room = null; return err('Phòng đã đủ người'); }
        } else return;
        me = room.add(ws, cleanName(d.name), cleanLook(d.look));
        return room.welcome(me);
      }
      if (me.ws !== ws) return;

      switch (d.t) {
        case 'i':
          if (!room.match || me.team < 0 || !Number.isInteger(d.s) || !Array.isArray(d.b) || d.b.length > 8) break;
          d.b.forEach((b, i) => { if (Number.isInteger(b) && me.queue.length < 30) me.queue.push({ s: d.s + i, b: b & IN_MASK }); });
          break;
        case 'seat':
          if (room.match || ![-1, 0, 1].includes(d.team) || d.team === me.team) break;
          if (d.team >= 0 && room.seated(d.team).length >= 2) break;
          me.team = d.team; me.ready = false; room.sync(); room.maybeStart();
          break;
        case 'ready':
          if (room.match || me.team < 0) break;
          me.ready = !!d.v; room.sync(); room.maybeStart();
          break;
        case 'target':
          if (!room.match && me.id === room.hostId && targets.includes(d.v)) { room.target = d.v; room.sync(); }
          break;
        case 'stop':
          if (room.match && me.id === room.hostId) { room.endMatch(); room.sync(); room.all({ t: 'toast', msg: 'Chủ phòng đã dừng trận' }); }
          break;
        case 'emo':
          if (EMOJIS.includes(d.e) && Date.now() - me.emoAt > 350) { me.emoAt = Date.now(); room.all({ t: 'emo', id: me.id, e: d.e }); }
          break;
        case 'leave': {
          const r = room, m = me; room = null; me = null; m.ws = null;
          r.drop(m); r.maybeStart();
        }
      }
    });
  });

  let last = performance.now(), acc = 0, n = 0, timer;
  (function loop() {
    const now = performance.now();
    acc = Math.min(acc + (now - last) / 1000, 0.25); last = now;
    let due = false;
    while (acc >= DT) {
      acc -= DT;
      for (const r of rooms.values()) r.tick();
      if (++n % 3 === 0) due = true; // 20 gói/giây
    }
    if (due) for (const r of rooms.values()) r.broadcast();
    timer = setTimeout(loop, 4);
  })();

  const beat = setInterval(() => {
    for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } }
    for (const [code, r] of rooms) {
      if ([...r.members.values()].some((m) => m.online)) r.emptySince = 0;
      else if (!r.emptySince) r.emptySince = Date.now();
      else if (Date.now() - r.emptySince > 60000) rooms.delete(code);
    }
  }, 5000);

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve({
      port: server.address().port, rooms,
      close: () => { clearTimeout(timer); clearInterval(beat); for (const c of wss.clients) c.terminate(); return new Promise((r) => server.close(r)); },
    }));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const local = process.argv.includes('--local');
  const port = Number(process.env.PORT) || 3000;
  try {
    await startServer({ port, host: local ? '127.0.0.1' : '0.0.0.0' });
    console.log(`\n  Bóng chuyền biển 3D đang chạy\n\n  Trên máy này:  http://localhost:${port}`);
    if (!local) for (const ip of lanIPs()) console.log(`  Cho cả team:   http://${ip}:${port}`);
    console.log('\n  Nhấn Ctrl+C để tắt.\n');
  } catch (e) {
    console.error(e.code === 'EADDRINUSE' ? `Cổng ${port} đang có chương trình khác dùng. Đặt biến PORT sang số khác rồi chạy lại.` : e);
    process.exit(1);
  }
}
