import { step, IN, DT } from '/shared/sim.js';
import { SKINS, HAIRS, HAIR_COLORS, FACES, HATS, EMOJIS, cleanLook, randomLook } from '/shared/look.js';
import { unpackState } from '/shared/pack.js';
import { Renderer, TEAM } from './render.js';
import { portrait } from './models.js';
import { setupTouch } from './touch.js';
import * as audio from './audio.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
let R;
try { R = new Renderer($('game'), $('hud')); } catch (e) { $('nogl').hidden = false; throw e; }
const touch = setupTouch($('touch'));
const touchOn = () => { R.touch = touch.active; document.body.classList.toggle('touch', touch.active); };
touch.onactive = touchOn; touchOn();
const store = (s, k, v) => { try { if (v === undefined) return JSON.parse(s.getItem(k)); v === null ? s.removeItem(k) : s.setItem(k, JSON.stringify(v)); } catch { return null; } };

let ws, wanted = null, me = null, room = null, lan = null, retry = 0;
let profile = store(localStorage, 'profile') ?? { name: '', look: randomLook() };
profile.look = cleanLook(profile.look);

// ---------- Trạng thái trận ----------
let cur = null, prev = null, hold = null, pending = [], seq = 0, acc = 0, off = {}, outbox = [], buf = [], recent = [], rtt = 0;
const playing = () => cur !== null;
const seated = () => !!cur?.players.some((p) => p.id === me);
function clearMatch() { cur = prev = hold = null; pending = []; buf = []; off = {}; recent = []; outbox = []; acc = 0; R.reset(); }

function fire(evs, fromServer) {
  for (const e of evs) {
    // Client tự đoán sự kiện trước, server xác nhận sau: chỉ phát một lần
    if (!fromServer && (e.k === 'point' || e.k === 'over')) continue;
    if (recent.some((r) => r.k === e.k && r.pid === e.pid && r.src !== fromServer && Math.abs(r.tick - e.tick) < 14)) continue;
    recent.push({ k: e.k, pid: e.pid, tick: e.tick, src: fromServer });
    if (recent.length > 60) recent.shift();
    R.fx(e, names()); audio.play(e);
  }
}
const names = () => Object.fromEntries((room?.members ?? []).map((m) => [m.id, m.name]));
const looks = () => Object.fromEntries((room?.members ?? []).map((m) => [m.id, m.look]));

function onSnapshot(m) {
  m.s = unpackState(m.s); m.e ??= []; m.h ??= null;
  if (m.h?.r === 'start' && m.h.left !== hold?.left) audio.play({ k: 'beep' });
  if (hold && !m.h) audio.play({ k: 'beep', last: true });
  hold = m.h;
  if (!m.s.players.some((p) => p.id === me)) { // khán giả: xem trễ 0,14 giây cho mượt
    cur = m.s; buf.push({ at: performance.now(), s: m.s, e: m.e }); if (buf.length > 40) buf.shift();
    return;
  }
  const s = m.s;
  if (hold) outbox = [];
  pending = hold ? [] : pending.filter((i) => i.s > m.a[me]);
  for (const i of pending) step(s, inputsFor(s, i.b));
  if (cur) for (const [k, n, o, p] of pairs(s, cur, prev)) { // sai lệch thì trượt dần về, không giật
    const f = off[k] ??= { x: 0, y: 0, z: 0 };
    for (const a of AXES) { const d = n[a] - o[a]; if (p) p[a] += d; f[a] -= d; }
    if (Math.hypot(f.x, f.y, f.z) > 3.5) f.x = f.y = f.z = 0;
  }
  else prev = structuredClone(s);
  cur = s; fire(m.e, true);
}
const AXES = ['x', 'y', 'z'];
function* pairs(n, o, p) {
  yield ['ball', n.ball, o.ball, p?.ball];
  for (const a of n.players) { const b = o.players.find((q) => q.id === a.id); if (b) yield [a.id, a, b, p?.players.find((q) => q.id === a.id)]; }
}
const inputsFor = (s, bits) => Object.fromEntries(s.players.map((p) => [p.id, p.id === me ? bits : p.prev]));

// ---------- Phím ----------
const KEYS = {
  ArrowLeft: IN.L, ArrowRight: IN.R, ArrowUp: IN.F, ArrowDown: IN.B, KeyA: IN.L, KeyD: IN.R, KeyW: IN.F, KeyS: IN.B,
  Space: IN.JUMP, KeyC: IN.HIT, KeyJ: IN.HIT, KeyV: IN.DIVE, KeyK: IN.DIVE, KeyX: IN.SET, KeyL: IN.SET,
};
const down = new Set();
let taps = 0; // phím nhấp nhanh hơn một nhịp vẫn được tính
addEventListener('keydown', (e) => {
  audio.unlock();
  if (!playing() || !(e.code in KEYS) || e.ctrlKey || e.metaKey) return;
  e.preventDefault(); if (!e.repeat) { down.add(e.code); taps |= KEYS[e.code]; }
});
addEventListener('keyup', (e) => { down.delete(e.code); if (playing() && e.code in KEYS) e.preventDefault(); });
addEventListener('blur', () => { down.clear(); touch.clear(); taps = 0; });
// Chuột: trái = đánh, phải = lao
const MOUSE = { 0: ['m0', IN.HIT], 2: ['m2', IN.DIVE] };
$('game').addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || !seated() || !MOUSE[e.button]) return; const [k, b] = MOUSE[e.button]; down.add(k); taps |= b; });
addEventListener('pointerup', (e) => { if (MOUSE[e.button]) down.delete(MOUSE[e.button][0]); });
$('game').addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('pointerdown', audio.unlock);
function readBits() { let b = taps; taps = 0; for (const c of down) b |= KEYS[c] ?? (c === 'm0' ? IN.HIT : IN.DIVE); return b | (touch.active ? touch.bits() : 0); }

// ---------- Vòng lặp ----------
const lerp = (a, b, k) => a + (b - a) * k;
const blend = (p, q, k) => ({ x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), z: lerp(p.z, q.z, k) });
const gap = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
function mix(a, b, k) { // nhảy cóc xa (về vị trí giao bóng) thì không nội suy
  return {
    ball: gap(a.ball, b.ball) > 3 ? { ...b.ball } : blend(a.ball, b.ball, k),
    players: b.players.map((p) => { const q = a.players.find((z) => z.id === p.id); return !q || gap(q, p) > 1.5 ? { ...p } : { ...p, ...blend(q, p, k) }; }),
  };
}
let lastT = performance.now();
function loop(now) {
  const raw = (now - lastT) / 1000, dt = Math.min(0.1, raw); lastT = now;
  let view = null, state = cur;
  if (cur && seated()) {
    if (!hold) {
      acc = Math.min(acc + dt, 0.1);
      while (acc >= DT) {
        acc -= DT;
        const b = readBits(); pending.push({ s: ++seq, b }); outbox.push(b);
        if (outbox.length >= 2) { send({ t: 'i', s: seq - outbox.length + 1, b: outbox }); outbox = []; }
        if (pending.length > 90) pending.shift();
        prev = structuredClone(cur); fire(step(cur, inputsFor(cur, b)), false);
      }
    } else taps = 0;
    view = mix(prev, cur, hold ? 1 : acc / DT);
    const decay = Math.exp(-dt * 14);
    for (const [k, f] of Object.entries(off)) {
      f.x *= decay; f.y *= decay; f.z *= decay;
      const t = k === 'ball' ? (view.ball = { ...view.ball }) : view.players.find((p) => p.id === k);
      if (t) { t.x += f.x; t.y += f.y; t.z += f.z; }
    }
  } else if (cur && buf.length) {
    const at = now - 140;
    while (buf.length > 2 && buf[1].at <= at) buf.shift();
    const [a, b = a] = buf;
    for (const x of buf) if (x.at <= at && x.e) { fire(x.e, true); x.e = null; }
    state = a.s; view = mix(a.s, b.s, b === a ? 1 : Math.max(0, Math.min(1, (at - a.at) / (b.at - a.at))));
  }
  const crowd = (room?.members ?? []).filter((m) => m.online && !(cur && cur.players.some((p) => p.id === m.id)) && (cur || m.team < 0));
  R.frame({ s: view && state, ...view, me, hold, names: names(), looks: looks(), crowd: room ? crowd : [], side: !seated() }, dt, now, raw);
  requestAnimationFrame(loop);
}

// ---------- Kết nối ----------
const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
function connect(first) {
  wanted = first;
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  const sock = ws;
  ws.onopen = () => { retry = 0; send(first); };
  ws.onmessage = (e) => { if (sock === ws) handle(JSON.parse(e.data)); };
  ws.onclose = (e) => {
    if (sock !== ws || !wanted) return;
    if (e.code === 4001) { wanted = null; goHome(); return toast('Bạn đã mở phòng này ở tab khác'); }
    if (++retry > 12) { wanted = null; goHome(); return toast('Không kết nối được server. Kiểm tra máy chủ còn chạy không.'); }
    toast('Mất kết nối, đang thử lại...'); setTimeout(() => wanted && connect(wanted), 1200);
  };
}
setInterval(() => send({ t: 'ping', n: performance.now() }), 2000);

function handle(m) {
  if (m.t === 's') { const was = seated(); onSnapshot(m); if (!$('room').hidden || was !== seated()) show(); } else if (m.t === 'pong') { rtt = Math.round(performance.now() - m.n); info(); }
  else if (m.t === 'joined') {
    if (me !== m.you) seq = 0;
    me = m.you; lan = m.lan; clearMatch();
    store(sessionStorage, 'seat', { code: m.code, token: m.token });
    wanted = { t: 'join', code: m.code, token: m.token, ...profile };
    history.replaceState(null, '', '#' + m.code);
  } else if (m.t === 'room') { room = m; if (!m.playing) clearMatch(); show(); }
  else if (m.t === 'emo') R.emoji(m.id, m.e);
  else if (m.t === 'toast') toast(m.msg);
  else if (m.t === 'err') { wanted = null; ws.close(); if (m.code === 'noroom') history.replaceState(null, '', location.pathname); goHome(); toast(m.msg); }
}
function goHome() { room = null; me = null; clearMatch(); store(sessionStorage, 'seat', null); show(); }
let toastT;
function toast(msg) { $('toast').textContent = msg; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 3200); }

// ---------- Giao diện ----------
function charCanvas(look, team, pose) { const c = el('canvas', { width: 216, height: 236 }); c.getContext('2d').drawImage(portrait(look, team, pose), 0, 0); return c; }
function info() { $('info').textContent = !room ? '' : `Phòng ${room.code} · ${rtt} ms` + (playing() && !seated() ? ' · Bạn đang xem' : ''); }

function show() {
  const live = room?.playing, invited = location.hash.slice(1).toUpperCase();
  $('home').hidden = !!room; $('room').hidden = !room || live;
  $('emojis').hidden = !room; $('touch').hidden = !(live && seated() && !room.last); document.body.classList.toggle('live', !!live); $('quit').hidden = !live; $('stop').hidden = !(live && room.host === me && !room.last); info();
  $('invited').hidden = !invited; $('start').hidden = !!invited; $('invCode').textContent = invited;
  if (!room) return;
  const mine = room.members.find((m) => m.id === me), host = room.host === me;
  $('result').hidden = !(live && room.last);
  if (live && room.last) {
    const l = room.last;
    $('resTitle').textContent = `${TEAM[l.winner].name} thắng!`; $('resScore').textContent = l.score.join(' - ');
    $('resBody').replaceChildren(...[...l.players].sort((a, b) => b.points - a.points).map((p) => el('tr', {}, el('td', {}, el('span', { className: `dot t${p.team}` }), p.name ?? ''), ...[p.points, p.smashes, p.saves].map((n) => el('td', { textContent: n })))));
    $('resNext').textContent = 'Đang về phòng chờ...';
  }
  if (live) { document.activeElement?.blur(); return; }

  $('roomCode').textContent = room.code;
  const base = lan && ['localhost', '127.0.0.1'].includes(location.hostname) ? `http://${lan}:${location.port || 80}` : location.origin;
  $('link').value = `${base}/#${room.code}`;
  $('lastResult').hidden = !room.last;
  if (room.last) $('lastResult').textContent = `Trận vừa rồi: ${TEAM[room.last.winner].name} thắng ${Math.max(...room.last.score)} - ${Math.min(...room.last.score)}`;
  for (const box of document.querySelectorAll('.seats')) {
    const t = +box.dataset.team, ms = room.members.filter((m) => m.team === t), full = ms.length >= room.size;
    const small = (textContent, msg) => el('button', { className: 'small', textContent, onclick: () => send(msg) });
    box.classList.toggle('one', room.size === 1);
    box.replaceChildren(...Array.from({ length: room.size }, (_, i) => {
      const m = ms[i];
      if (!m) return el('div', { className: 'seat free' }, ...(mine?.team === t ? [] : [small('Vào ghế này', { t: 'seat', team: t })]), ...(host ? [small('Thêm máy', { t: 'addbot', team: t })] : mine?.team === t ? ['Ghế trống'] : []));
      if (m.bot) return el('div', { className: 'seat ok' }, charCanvas(m.look, t, { turn: t ? -0.35 : 0.35 }), el('div', { className: 'nm', textContent: m.name }),
        ...(host ? [small('Bỏ máy', { t: 'delbot', id: m.id })] : full && mine?.team !== t ? [small('Vào thay', { t: 'seat', team: t })] : [el('div', { className: 'st', textContent: 'Sẵn sàng' })]));
      return el('div', { className: 'seat' + (m.ready ? ' ok' : '') }, charCanvas(m.look, t, { turn: t ? -0.35 : 0.35, cheer: m.ready }),
        el('div', { className: 'nm', textContent: m.name + (m.id === me ? ' (bạn)' : '') }), el('div', { className: 'st', textContent: !m.online ? 'Mất kết nối' : m.ready ? 'Sẵn sàng' : 'Chưa sẵn sàng' }));
    }));
  }
  const sp = room.members.filter((m) => m.team < 0);
  $('specCount').textContent = sp.length ? `(${sp.length})` : '';
  $('specs').replaceChildren(...sp.map((m) => el('span', { textContent: m.name + (m.id === me ? ' (bạn)' : '') })));
  if (mine?.team >= 0) $('specs').append(el('button', { className: 'small', textContent: 'Xuống xem', onclick: () => send({ t: 'seat', team: -1 }) }));
  const pick = (id, t, now, opts) => $(id).replaceChildren(...opts.map(([v, textContent]) => { const b = el('button', { textContent, disabled: !host, onclick: () => send({ t, v }) }); b.setAttribute('aria-pressed', now === v); return b; }));
  pick('sizes', 'size', room.size, [[1, '1 đấu 1'], [2, '2 đấu 2']]);
  pick('targets', 'target', room.target, [[7, 7], [11, 11], [15, 15], [21, 21]]);
  pick('levels', 'level', room.level, [[0, 'Dễ'], [1, 'Vừa'], [2, 'Khó']]);
  $('levelBox').hidden = !room.members.some((m) => m.bot);
  const ps = room.members.filter((m) => m.team >= 0), both = [0, 1].every((t) => ps.some((m) => m.team === t)), wait = ps.filter((m) => !m.ready);
  $('ready').hidden = !(mine?.team >= 0);
  $('ready').textContent = mine?.ready ? 'Khoan đã' : 'Sẵn sàng'; $('ready').onclick = () => send({ t: 'ready', v: !mine.ready });
  $('status').textContent = !both ? (host ? 'Đội kia chưa có ai: rủ bạn, hoặc bấm Thêm máy' : 'Mỗi đội cần ít nhất 1 người') : wait.length ? `Đang chờ ${wait.map((m) => m.name).join(', ')}` : '';
}

function buildLooks() {
  const L = profile.look;
  const rows = [['Da', 'skin', SKINS, 1], ['Tóc', 'hair', HAIRS], ['Màu tóc', 'hairColor', HAIR_COLORS, 1], ['Mặt', 'face', FACES], ['Mũ', 'hat', HATS]];
  $('looks').replaceChildren(...rows.map(([label, key, opts, sw]) => el('div', { className: 'row' }, el('span', { textContent: label }), el('div', { className: 'opts' }, ...opts.map((o, i) => {
    const b = el('button', { type: 'button', className: sw ? 'sw' : '', textContent: sw ? '' : o, onclick: () => { L[key] = i; save(); buildLooks(); $('looks').querySelectorAll('.opts')[rows.findIndex((r) => r[1] === key)].children[i].focus(); } });
    if (sw) { b.style.background = o; b.setAttribute('aria-label', `${label} ${i + 1}`); }
    b.setAttribute('aria-pressed', L[key] === i); return b;
  })))));
  const x = $('preview').getContext('2d'); x.clearRect(0, 0, 360, 400); x.drawImage(portrait(L, 0, {}, 360, 400), 0, 0);
}
function save() { store(localStorage, 'profile', profile); }
function enter(msg) {
  profile.name = $('name').value.trim();
  if (!profile.name) { $('name').focus(); return toast('Nhập tên trước đã'); }
  save(); audio.unlock(); connect({ ...msg, ...profile });
}
$('name').value = profile.name;
$('homeForm').onsubmit = (e) => { e.preventDefault(); const c = location.hash.slice(1); enter(c ? { t: 'join', code: c } : { t: 'create' }); };
const joinCode = () => { const c = $('code').value.trim(); c.length === 4 ? enter({ t: 'join', code: c }) : toast('Mã phòng có 4 ký tự'); };
$('solo').onclick = () => enter({ t: 'create', solo: true });
$('join').onclick = joinCode; $('code').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); joinCode(); } };
$('notInvited').onclick = () => { history.replaceState(null, '', location.pathname); show(); };
$('dice').onclick = () => { profile.look = randomLook(); save(); buildLooks(); };
$('copy').onclick = async () => {
  const i = $('link'); let ok = false;
  try { await navigator.clipboard.writeText(i.value); ok = true; } catch { i.select(); ok = document.execCommand('copy'); } // http nội bộ không có clipboard API
  toast(ok ? 'Đã chép link, gửi cho team thôi' : 'Bấm Ctrl+C để chép link');
};
$('link').onfocus = (e) => e.target.select();
const leave = () => { wanted = null; send({ t: 'leave' }); ws.close(); history.replaceState(null, '', location.pathname); goHome(); $('result').hidden = true; };
$('leave').onclick = $('quit').onclick = leave;
$('stop').onclick = () => send({ t: 'stop' });
$('full').onclick = () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); $('full').blur(); };
$('menu').onclick = () => { $('corner').classList.toggle('open'); $('menu').blur(); };
const gfx = (lite) => { R.setLite(lite); store(localStorage, 'lite', lite); $('gfx').textContent = lite ? 'Đồ họa: Nhẹ' : 'Đồ họa: Đẹp'; };
$('gfx').onclick = () => { gfx(!R.lite); $('gfx').blur(); }; gfx(store(localStorage, 'lite') === true);
const muteLabel = () => { $('mute').textContent = audio.isMuted() ? 'Bật tiếng' : 'Tắt tiếng'; };
$('mute').onclick = () => { audio.toggleMute(); muteLabel(); $('mute').blur(); }; muteLabel();
$('emojis').append(...EMOJIS.map((e) => el('button', { textContent: e, ariaLabel: `Thả ${e}`, onclick: (ev) => { send({ t: 'emo', e }); ev.currentTarget.blur(); } })));
addEventListener('hashchange', () => { if (!room) show(); });

buildLooks(); show();
const seat = store(sessionStorage, 'seat');
if (seat && location.hash.slice(1).toUpperCase() === seat.code) connect({ t: 'join', ...seat, ...profile });
requestAnimationFrame(loop);
