// Gói trạng thái thành mảng ngắn để tốn ít băng thông (server cloud miễn phí có hạn mức).
const P = ['id', 'team', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'fx', 'fz', 'prev', 'charge', 'swing', 'pow', 'swingCd', 'dive', 'recover', 'touchCd', 'jb', 'points', 'smashes', 'saves', 'arm', 'foot', 'run', 'lead'];
const B = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'lastTeam', 'lastPid', 'lastTick', 'touches', 'ghost', 'side'];
const S = ['tick', 'phase', 'timer', 'freeze', 'score', 'target', 'serveTeam', 'serveIdx', 'servePid', 'winner', 'rally', 'streak', 'streakTeam', 'seed', 'aimX', 'aimZ', 'aimT'];
const r = (v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v);
const get = (o, keys) => keys.map((k) => r(o[k]));
const put = (a, keys) => Object.fromEntries(keys.map((k, i) => [k, a[i]]));
const evRound = (e) => Object.fromEntries(Object.entries(e).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 100) / 100 : v]));

export const packState = (s) => [get(s, S), get(s.ball, B), s.players.map((p) => get(p, P))];
export const unpackState = ([s, b, ps]) => ({ ...put(s, S), ball: put(b, B), players: ps.map((p) => put(p, P)) });
export const packEvents = (evs) => evs.map(evRound);
