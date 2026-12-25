import http from 'node:http';
import os from 'node:os';
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { randomBytes, randomInt, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { createMatch, step, removePlayer, DT, IN_MASK } from './shared/sim.js';
import { cleanLook, randomLook, EMOJIS } from './shared/look.js';
import { think, LEVELS } from './shared/think.js';
import { packState, packEvents } from './shared/pack.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const LIMITS = { rooms: 50, members: 30, sockets: 300, name: 14 };
const BOT_NAMES = ['Máy Tèo', 'Máy Tí', 'Máy Mít', 'Máy Bưởi'];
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

const URGENT = new Set(['swing', 'smash', 'pass', 'bump', 'dig', 'block', 'serve']);

export function startServer({ port = 3000, host = '0.0.0.0', offlineGrace = 20000, countdown = 3000, overTime = 9000, targets = [7, 11, 15, 21] } = {}) {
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
      this.size = 2; this.level = 1; // số người mỗi đội, sức của máy
      this.match = null; this.hold = null; this.overAt = 0; this.evs = []; this.emptySince = 0; this.last = null; this.nextId = 1;
    }
    all(msg) { const str = JSON.stringify(msg); for (const m of this.members.values()) send(m, str); }
    seated(t) { return [...this.members.values()].filter((m) => m.team === t); }
    humans() { return [...this.members.values()].filter((m) => !m.bot); }
    addBot(team) {
      if (this.seated(team).length >= this.size) return;
      const used = [...this.members.values()].map((m) => m.name), id = 'p' + this.nextId++;
      this.members.set(id, { id, bot: true, name: BOT_NAMES.find((n) => !used.includes(n)), look: randomLook(), team, ready: true, online: true, ws: null, queue: [], bits: 0, ack: 0, mem: {} });
    }
    // Còn chỗ thì vào, hết chỗ thì người thật thay chỗ máy
    makeRoom(team) {
      if (this.seated(team).length < this.size) return true;
      const bot = this.seated(team).find((m) => m.bot);
      return !!bot && this.members.delete(bot.id);
    }
    resize(n) {
      this.size = n;
      for (const t of [0, 1]) {
        const extra = this.seated(t).sort((a, b) => !!a.bot - !!b.bot).slice(n); // máy ra trước, rồi tới người vào sau
        for (const m of extra) if (m.bot) this.members.delete(m.id); else { m.team = -1; m.ready = false; }
      }
    }
    sync() {
      this.all({
        t: 'room', code: this.code, host: this.hostId, target: this.target, size: this.size, level: this.level, playing: !!this.match, last: this.last,
        members: [...this.members.values()].map((m) => ({ id: m.id, name: m.name, look: m.look, team: m.team, ready: m.ready, online: m.online, bot: m.bot })),
      });
    }
    add(ws, name, look) {
      const m = { id: 'p' + this.nextId++, token: randomBytes(12).toString('hex'), name, look, team: -1, ready: false, online: true, ws, queue: [], bits: 0, ack: 0, emoAt: 0 };
      if (!this.match) {
        const people = (t) => this.seated(t).filter((x) => !x.bot).length;
        const free = [0, 1].sort((a, b) => this.seated(a).length - this.seated(b).length).find((t) => this.seated(t).length < this.size);
        m.team = free ?? [0, 1].sort((a, b) => people(a) - people(b)).find((t) => this.makeRoom(t)) ?? -1;
      }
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
      if (this.hostId === m.id) this.hostId = (this.humans().find((x) => x.online) ?? this.humans()[0])?.id ?? null;
      if (this.match && m.team >= 0) {
        removePlayer(this.match, m.id);
        if (this.match.phase !== 'over' && (this.match.players.every((p) => p.team !== m.team) || this.match.players.every((p) => this.members.get(p.id)?.bot))) {
          this.endMatch(); this.all({ t: 'toast', msg: `${m.name} đã rời, trận đấu dừng lại` });
        }
      }
      if (this.hold?.id === m.id) this.hold = this.match && { r: 'start', until: Date.now() + countdown };
      this.sync();
    }
    offline(m) {
      m.online = false; m.offAt = Date.now(); m.ws = null; m.queue = []; m.bits = 0; m.ready = false;
      if (this.hostId === m.id) this.hostId = this.humans().find((x) => x.online)?.id ?? m.id;
      this.sync();
    }
    maybeStart() {
      const ps = [...this.members.values()].filter((m) => m.team >= 0);
      if (this.match || !this.seated(0).length || !this.seated(1).length || !ps.every((m) => m.ready && m.online) || ps.every((m) => m.bot)) return;
      ps.sort((a, b) => a.team - b.team);
      for (const m of ps) { m.queue = []; m.bits = 0; m.mem = {}; }
      this.match = createMatch(ps, this.target, randomInt(2));
      this.evs = []; this.last = null; this.overAt = 0;
      this.hold = { r: 'start', until: Date.now() + countdown };
      this.sync();
    }
    endMatch() {
      this.match = null; this.hold = null; this.overAt = 0;
      for (const m of this.members.values()) m.ready = !!m.bot;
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
        if (m.bot) { if (!this.hold) inputs[p.id] = think(this.match, p.id, m.mem, this.level); continue; }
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
          if (room.humans().length >= LIMITS.members) { room = null; return err('Phòng đã đủ người'); }
        } else return;
        me = room.add(ws, cleanName(d.name), cleanLook(d.look));
        if (d.t === 'create' && d.solo === true) { room.size = 1; room.addBot(1); }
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
          if (d.team >= 0 && !room.makeRoom(d.team)) break;
          me.team = d.team; me.ready = false; room.sync(); room.maybeStart();
          break;
        case 'ready':
          if (room.match || me.team < 0) break;
          me.ready = !!d.v; room.sync(); room.maybeStart();
          break;
        case 'target':
          if (!room.match && me.id === room.hostId && targets.includes(d.v)) { room.target = d.v; room.sync(); }
          break;
        case 'size':
          if (!room.match && me.id === room.hostId && [1, 2].includes(d.v)) { room.resize(d.v); room.sync(); room.maybeStart(); }
          break;
        case 'level':
          if (!room.match && me.id === room.hostId && Number.isInteger(d.v) && LEVELS[d.v]) { room.level = d.v; room.sync(); }
          break;
        case 'addbot':
          if (!room.match && me.id === room.hostId && [0, 1].includes(d.team)) { room.addBot(d.team); room.sync(); room.maybeStart(); }
          break;
        case 'delbot':
          if (!room.match && me.id === room.hostId && room.members.get(d.id)?.bot) { room.members.delete(d.id); room.sync(); }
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
      for (const r of rooms.values()) { r.tick(); if (r.evs.some((e) => URGENT.has(e.k))) r.broadcast(); } // vung tay, chạm bóng thì báo liền, khỏi chờ gói kế
      if (++n % 3 === 0) due = true; // 20 gói/giây
    }
    if (due) for (const r of rooms.values()) r.broadcast();
    timer = setTimeout(loop, 4);
  })();

  const beat = setInterval(() => {
    for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } }
    for (const [code, r] of rooms) {
      if (r.humans().some((m) => m.online)) r.emptySince = 0;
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
