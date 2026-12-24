// Hình dáng cơ thể, tính theo mét, người cao khoảng 1,84 m
import { len, clamp, mix, smooth, smin, smax, ball, egg, rod, build, cut } from './sdf.js';

export const ARM_A = 0.62, LEG_A = 0.1; // tư thế gốc: tay dang, chân hé
export const SHO = [0.17, 1.487, -0.012], HIPJ = [0.092, 0.93, 0], HEAD = [0, 1.722, 0.012], EYE = [0.0315, 0.0, 0.0665];
export const UP = 0.295, FORE = 0.265, THIGH = 0.43, SHIN = 0.42;

// ----- đầu, tính từ tâm đầu -----
function head(X, y, z) {
  const x = Math.abs(X); let d = egg(x, y, z, 0, 0.037, -0.014, 0.0755, 0.083, 0.098);
  d = smin(d, egg(x, y, z, 0, -0.035, 0.026, 0.057, 0.078, 0.058), 0.035);
  d = smin(d, rod(x, y, z, 0.05, -0.058, 0.0, 0.016, -0.1, 0.066, 0.0145, 0.0135), 0.03);
  d = smin(d, egg(x, y, z, 0, -0.1, 0.071, 0.019, 0.014, 0.0145), 0.018);
  d = smin(d, egg(x, y, z, 0.043, -0.024, 0.049, 0.02, 0.017, 0.026), 0.026); d = smin(d, egg(x, y, z, 0.031, -0.055, 0.037, 0.025, 0.032, 0.03), 0.03); // gò má, má
  d = smin(d, rod(x, y, z, 0.013, 0.0205, 0.0785, 0.046, 0.0195, 0.058, 0.0085, 0.008), 0.016); // gờ mày
  d = smax(d, -egg(x, y, z, 0.0325, -0.001, 0.093, 0.0205, 0.0125, 0.0185), 0.015); // hốc mắt
  d = smin(d, egg(x, y, z, 0, -0.06, 0.07, 0.028, 0.024, 0.0195), 0.02);
  d = smin(d, rod(x, y, z, 0, 0.012, 0.0815, 0, -0.026, 0.1025, 0.0058, 0.0078), 0.013); // sống mũi
  d = smin(d, ball(x, y, z, 0, -0.0305, 0.1025, 0.0092), 0.008);
  d = smin(d, egg(x, y, z, 0.0118, -0.0345, 0.0915, 0.0068, 0.0062, 0.0095), 0.006); // cánh mũi
  d = smax(d, -egg(x, y, z, 0.0062, -0.0415, 0.0975, 0.0033, 0.004, 0.0052), 0.003);
  d = smax(d, -rod(x, y, z, 0, -0.0455, 0.0935, 0, -0.0535, 0.0935, 0.002), 0.005); // nhân trung
  d = smin(d, rod(x, y, z, 0.004, -0.0565, 0.0885, 0.0215, -0.0592, 0.0765, 0.0043, 0.0022), 0.006); // môi trên
  d = smin(d, rod(x, y, z, 0, -0.0665, 0.0868, 0.018, -0.0615, 0.078, 0.0055, 0.0028), 0.006); // môi dưới
  d = smax(d, -rod(x, y, z, 0, -0.0612, 0.0955, 0.0235, -0.0588, 0.0795, 0.0011), 0.004);
  d = smax(d, -egg(x, y, z, 0, -0.0795, 0.0935, 0.016, 0.0055, 0.0065), 0.012);
  { // tai
    const c = 0.97, s = 0.24, q = z + 0.014, u = c * (x - 0.0785) + s * q, w = -s * (x - 0.0785) + c * q, v = y + 0.006, tz = w + v * 0.22;
    let e = egg(u, v, tz, 0, 0, 0, 0.0085, 0.031, 0.0185); e = smax(e, -egg(u, v, tz, 0.0085, 0.001, 0.002, 0.0075, 0.02, 0.0105), 0.004); e = smin(e, rod(u, v, tz, 0.002, -0.004, 0.012, 0.002, -0.012, 0.0125, 0.0035), 0.004); d = smin(d, e, 0.007);
  }
  return d;
}
function neck(X, y, z) { // tọa độ người
  const x = Math.abs(X); let d = rod(x, y, z, 0, 1.655, -0.022, 0, 1.47, -0.035, 0.0545, 0.061);
  d = smin(d, rod(x, y, z, 0.05, 1.66, -0.018, 0.014, 1.512, 0.03, 0.0115, 0.0105), 0.022); // cơ cổ
  d = smin(d, ball(x, y, z, 0, 1.585, 0.032, 0.0085), 0.016);
  d = smin(d, rod(x, y, z, 0, 1.55, -0.043, 0.14, 1.485, -0.03, 0.042, 0.034), 0.05);
  d = smin(d, egg(x, y, z, 0, 1.35, -0.005, 0.145, 0.17, 0.094), 0.05);
  d = smin(d, rod(x, y, z, 0.015, 1.497, 0.042, 0.13, 1.5, 0.018, 0.008), 0.02); // xương đòn
  return d;
}
const headNeck = (x, y, z) => smin(head(x, y - HEAD[1], z - HEAD[2]), neck(x, y, z), 0.022);

// ----- tay trái, thả dọc trục y, x dương là phía ngoài -----
const arm = (x, y, z) => {
  let d = rod(x, y, z, 0, 0, 0, 0, -UP, 0, 0.043, 0.034);
  d = smin(d, egg(x, y, z, 0.01, -0.05, 0, 0.048, 0.085, 0.054), 0.03);
  d = smin(d, egg(x, y, z, 0.002, -0.17, 0.017, 0.034, 0.095, 0.037), 0.02); d = smin(d, egg(x, y, z, 0.002, -0.15, -0.017, 0.035, 0.11, 0.036), 0.02);
  d = smin(d, ball(x, y, z, 0, -UP, -0.008, 0.033), 0.03);
  d = smin(d, rod(x, y, z, 0, -UP, 0, 0, -UP - FORE, 0, 0.035, 0.0225), 0.02);
  d = smin(d, egg(x, y, z, 0.012, -UP - 0.07, 0.01, 0.029, 0.085, 0.033), 0.02); d = smin(d, egg(x, y, z, -0.012, -UP - 0.075, -0.004, 0.028, 0.085, 0.032), 0.02);
  return smin(d, egg(x, y, z, 0, -UP - FORE, 0, 0.0195, 0.05, 0.0285), 0.02);
};
const FING = [[0.0275, 0.074, 0.0086, 0.05], [0.0095, 0.082, 0.0089, 0.01], [-0.0085, 0.076, 0.0085, -0.03], [-0.0255, 0.06, 0.0074, -0.08]].map(([z, L, r, sp]) => {
  const p = [[-0.001, -0.088, z]]; let a = 0.14;
  for (const k of [0.46, 0.31, 0.23]) { const [x, y, w] = p[p.length - 1]; p.push([x - Math.sin(a) * L * k, y - Math.cos(a) * L * k, w + sp * L * k]); a += 0.2; }
  return { p, r };
});
const hand = (x, y, z) => { // gốc ở cổ tay
  let d = rod(x, y, z, 0, 0.06, 0, 0, -0.01, 0, 0.0225, 0.021); d = smin(d, egg(x, y, z, 0, 0, 0, 0.0195, 0.05, 0.0285), 0.015);
  d = smin(d, egg(x, y, z, 0.0, -0.052, 0.001, 0.0145, 0.048, 0.041), 0.016);
  d = smin(d, egg(x, y, z, -0.008, -0.034, 0.024, 0.0135, 0.031, 0.018), 0.014);
  let f = 1; for (const { p, r } of FING) for (let i = 0; i < 3; i++) f = Math.min(f, smin(rod(x, y, z, p[i][0], p[i][1], p[i][2], p[i + 1][0], p[i + 1][1], p[i + 1][2], r * (1 - i * 0.07), r * (0.95 - i * 0.07)), ball(x, y, z, p[i][0], p[i][1], p[i][2], r * 1.05), 0.004));
  d = smin(d, f, 0.009);
  return smin(d, smin(rod(x, y, z, -0.006, -0.026, 0.031, -0.012, -0.062, 0.05, 0.0115, 0.0098), rod(x, y, z, -0.012, -0.062, 0.05, -0.016, -0.09, 0.054, 0.0098, 0.0082), 0.005), 0.012);
};
// ----- chân trái -----
const TOE = [[-0.024, 0.178, 0.0122], [-0.0035, 0.176, 0.0088], [0.0115, 0.167, 0.0083], [0.0255, 0.155, 0.0079], [0.038, 0.14, 0.0076]];
const leg = (x, y, z) => {
  let d = rod(x, y, z, 0, 0, 0, 0, -THIGH, 0, 0.083, 0.05); d = smin(d, egg(x, y, z, 0.006, -0.21, 0.024, 0.058, 0.17, 0.052), 0.03);
  d = smin(d, egg(x, y, z, -0.016, -0.375, 0.022, 0.03, 0.05, 0.033), 0.02); d = smin(d, egg(x, y, z, 0.02, -0.36, 0.02, 0.03, 0.06, 0.035), 0.02);
  d = smin(d, egg(x, y, z, 0, -THIGH - 0.002, 0.006, 0.047, 0.05, 0.048), 0.03); d = smin(d, egg(x, y, z, 0, -0.425, 0.043, 0.022, 0.028, 0.0125), 0.012);
  d = smin(d, rod(x, y, z, 0, -0.45, 0.004, 0, -0.83, -0.008, 0.038, 0.0265), 0.02); d = smin(d, rod(x, y, z, -0.002, -0.475, 0.032, 0, -0.8, 0.013, 0.012, 0.012), 0.018);
  d = smin(d, egg(x, y, z, 0.013, -0.56, -0.021, 0.034, 0.105, 0.04), 0.02); d = smin(d, egg(x, y, z, -0.015, -0.572, -0.021, 0.034, 0.11, 0.04), 0.02);
  d = smin(d, rod(x, y, z, 0, -0.7, -0.034, 0, -0.875, -0.043, 0.011, 0.0125), 0.02);
  d = smin(d, egg(x, y, z, -0.027, -0.843, 0, 0.0095, 0.013, 0.012), 0.012); d = smin(d, egg(x, y, z, 0.027, -0.853, -0.01, 0.0095, 0.013, 0.012), 0.012);
  let f = egg(x, y, z, 0, -0.892, -0.034, 0.033, 0.037, 0.038); f = smin(f, rod(x, y, z, 0, -0.862, 0.005, 0.002, -0.904, 0.095, 0.033, 0.021), 0.025); f = smin(f, egg(x, y, z, 0.004, -0.912, 0.1, 0.049, 0.018, 0.05), 0.02);
  let t = 1; for (const [tx, tz, r] of TOE) t = Math.min(t, smin(rod(x, y, z, tx * 1.1, -0.913, 0.125, tx * 1.14, -0.918, tz - 0.012, r, r * 0.95), ball(x, y, z, tx * 1.14, -0.918, tz - 0.004, r * 1.1), 0.004));
  f = smin(f, t, 0.01); d = smin(d, f, 0.03); return smax(d, -0.93 - y, 0.006);
};

// ----- quần áo -----
const fold = (x, y, z) => Math.sin(x * 21 + Math.sin(y * 13 + z * 9) * 1.7 + y * 9) * Math.sin(y * 24 + Math.sin(x * 17 - z * 14) * 1.5);
const armT = (x, y, z) => { const a = x - SHO[0], b = y - SHO[1], s = Math.sin(ARM_A), c = Math.cos(ARM_A); return [a * s - b * c, len(a * c + b * s, z - SHO[2])]; };
const legT = (x, y) => { const a = x - HIPJ[0], b = y - HIPJ[1]; return a * Math.sin(LEG_A) - b * Math.cos(LEG_A); };
const shirt = (X, y, z) => {
  const x = Math.abs(X); let d = egg(x, y, z, 0, 1.31, -0.008, 0.158, 0.21, 0.112); d = smin(d, egg(x, y, z, 0.07, 1.365, 0.052, 0.082, 0.065, 0.05), 0.04);
  d = smin(d, rod(x, y, z, 0, 1.555, -0.045, 0.15, 1.488, -0.02, 0.05, 0.05), 0.05); d = smin(d, egg(x, y, z, 0.1, 1.33, -0.05, 0.065, 0.14, 0.062), 0.04);
  { const q = clamp((1.36 - y) / 0.5), k = len(x / mix(0.154, 0.176, q), (z + mix(0.004, 0.014, q)) / mix(0.11, 0.141, q)); d = smin(d, Math.max((k - 1) * 0.125, y - 1.36, 0.86 - y), 0.05); }
  const s = Math.sin(ARM_A), c = Math.cos(ARM_A); d = smin(d, rod(x, y, z, SHO[0], SHO[1], SHO[2], SHO[0] + s * 0.24, SHO[1] - c * 0.24, SHO[2], 0.05, 0.063), 0.035) - 0.013;
  const w = smooth(1.42, 1.0, y) * 0.0095 + smooth(0.2, 0.3, x) * 0.005 + 0.0018, pit = Math.exp(-((x - 0.17) ** 2 + (y - 1.33) ** 2) * 130);
  return d - fold(X * 0.8, y * 0.75, z) * w - Math.sin((x * 0.75 + y) * 78 + z * 25) * 0.0035 * pit;
};
const shirtCut = (X, y, z) => { const x = Math.abs(X), [t] = armT(x, y, z), sleeve = x > 0.2 ? 0.2 - t : 1; return Math.min(y - 0.915 - Math.sin(X * 14 + z * 20) * 0.004, sleeve, Math.max((len(x / 0.072, (z + 0.02) / (z < -0.02 ? 0.056 : 0.076)) - 1) * 0.074, (1.47 - y) * 0.9)); };
const shorts = (X, y, z) => {
  const x = Math.abs(X); let d = egg(x, y, z, 0, 0.985, -0.005, 0.158, 0.14, 0.11); d = smin(d, egg(x, y, z, 0.075, 0.925, -0.05, 0.082, 0.085, 0.072), 0.04);
  const s = Math.sin(LEG_A), c = Math.cos(LEG_A); d = smin(d, rod(x, y, z, HIPJ[0], HIPJ[1], 0, HIPJ[0] + s * 0.42, HIPJ[1] - c * 0.42, 0.004, 0.083, 0.082), 0.035) - 0.011;
  return d + 0.016 * smooth(0.86, 0.93, y) - fold(X * 0.9 + 3, y * 0.7, z) * 0.0055 * smooth(0.98, 0.8, y) - Math.sin(y * 85 + x * 45) * 0.003 * Math.exp(-((x - 0.03) ** 2 + (y - 0.87) ** 2 + (z - 0.08) ** 2) * 160);
};
const shortsCut = (X, y, z) => Math.min(0.95 - y, 0.345 - legT(Math.abs(X), y) + Math.sin(X * 20 + z * 25) * 0.003);

// ----- khớp xương ăn vào da -----
export const NAMES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'jaw', 'tail', ...[0, 1].flatMap((i) => ['shH', 'arm', 'elH', 'fore', 'hand', 'hipH', 'thigh', 'knH', 'shin', 'foot'].map((n) => n + i))];
export const B = Object.fromEntries(NAMES.map((n, i) => [n, i]));
const chain = (v, list) => { let i = 0; while (i < list.length - 1 && v > list[i][1] + list[i][2]) i++; if (i === list.length - 1) return [[list[i][0], 1]]; const [n, at, r] = list[i], k = smooth(at - r, at + r, v); return [[n, 1 - k], [list[i + 1][0], k]]; };
const spineW = (y) => chain(y, [['pelvis', 1.06, 0.07], ['spine', 1.21, 0.07], ['chest', 1.535, 0.035], ['neck', 1.615, 0.03], ['head', 9, 0]]);
const armW = (t, i, tight = 1) => chain(t, [['chest', -0.035, 0.03 * tight], ['shH' + i, 0.05 * tight, 0.04 * tight], ['arm' + i, UP - 0.028, 0.026], ['elH' + i, UP + 0.028, 0.026], ['fore' + i, UP + FORE, 0.014], ['hand' + i, 9, 0]]);
const legW = (t, i) => chain(t, [['pelvis', -0.04, 0.04], ['hipH' + i, 0.06, 0.055], ['thigh' + i, THIGH - 0.035, 0.033], ['knH' + i, THIGH + 0.035, 0.033], ['shin' + i, THIGH + SHIN - 0.005, 0.03], ['foot' + i, 9, 0]]);
const blend = (a, b, k) => [...a.map(([n, w]) => [n, w * (1 - k)]), ...b.map(([n, w]) => [n, w * k])];
export function weights(list) {
  const m = new Map(); for (const [n, w] of list) if (w > 0.001) m.set(n, (m.get(n) ?? 0) + w);
  const a = [...m].sort((p, q) => q[1] - p[1]).slice(0, 4), s = a.reduce((q, p) => q + p[1], 0) || 1; while (a.length < 4) a.push(['pelvis', 0]);
  return [a.map((q) => B[q[0]]), a.map((q) => q[1] / s)];
}
const clothTop = (X, y, z) => { if (y < 1.02) return clothLow(X, y); const [t, r] = armT(Math.abs(X), y, z); return blend(spineW(Math.min(y, 1.5)), armW(t, X > 0 ? 1 : 0, 1.3), smooth(0.155, 0.085, r) * smooth(-0.1, -0.03, t)); };
const clothLow = (X, y) => { const t = legT(Math.abs(X), y); return blend(spineW(y), blend(legW(t, 0), legW(t, 1), smooth(-0.028, 0.028, X)), smooth(1.0, 0.9, y)); };
const headW = (x, y, z) => {
  const hy = y - HEAD[1], hz = z - HEAD[2], w = spineW(y - Math.max(0, z) * 0.55), j = smooth(-0.0605, -0.0622, hy) * smooth(0.0, 0.05, hz) * smooth(0.06, 0.035, Math.abs(x)) * smooth(-0.135, -0.105, hy);
  return j > 0 ? blend(w, [['jaw', 1]], j) : w;
};

// Viền chân tóc: góc quanh đầu -> độ cao thấp nhất còn mọc tóc
const LINE = [[0, 0.079], [0.45, 0.081], [0.8, 0.066], [1.1, 0.036], [1.3, 0.004], [1.42, -0.012], [1.52, 0.022], [1.85, 0.018], [2.15, -0.016], [2.55, -0.055], [3.2, -0.066]];
export const hairline = (x, z) => { const a = Math.abs(Math.atan2(x, z + 0.014)); let i = 0; while (i < LINE.length - 2 && a > LINE[i + 1][0]) i++; return mix(LINE[i][1], LINE[i + 1][1], clamp((a - LINE[i][0]) / (LINE[i + 1][0] - LINE[i][0]))); };

const pack = () => ({ p: [], n: [], r: [], zone: [], edge: [], si: [], sw: [], idx: [] });
function add(o, m, W, R, zone) {
  const base = o.p.length / 3;
  for (let i = 0; i < m.p.length / 3; i++) {
    const x = m.p[i * 3], y = m.p[i * 3 + 1], z = m.p[i * 3 + 2], [a, b] = weights(W(x, y, z, i));
    o.si.push(...a); o.sw.push(...b); o.r.push(...R(x, y, z, i)); o.zone.push(zone); o.edge.push(m.e ? m.e[i] : 1); o.p.push(x, y, z); o.n.push(m.n[i * 3], m.n[i * 3 + 1], m.n[i * 3 + 2]);
  }
  for (const i of m.idx) o.idx.push(i + base);
}
function limb(o, m, S, A, W, side) { // đặt tay chân vào tư thế gốc, bên phải thì soi gương
  const s = Math.sin(A), c = Math.cos(A), k = side ? 1 : -1, q = { p: [], n: [], idx: m.idx.slice(), e: m.e };
  for (let i = 0; i < m.p.length; i += 3) { q.p.push(k * (S[0] + m.p[i] * c - m.p[i + 1] * s), S[1] + m.p[i] * s + m.p[i + 1] * c, S[2] + m.p[i + 2]); q.n.push(k * (m.n[i] * c - m.n[i + 1] * s), m.n[i] * s + m.n[i + 1] * c, m.n[i + 2]); }
  if (!side) for (let i = 0; i < q.idx.length; i += 3) [q.idx[i], q.idx[i + 1]] = [q.idx[i + 1], q.idx[i]];
  add(o, q, (x, y, z, i) => W(-m.p[i * 3 + 1], side), (x, y, z, i) => [m.p[i * 3] + side * 3, m.p[i * 3 + 1], m.p[i * 3 + 2]], S === SHO ? 2 : 3);
}
const cache = new Map();
export function bodyMesh(lod) { // da: đầu, tay, chân; vải: áo, quần
  if (cache.has(lod)) return cache.get(lod);
  const q = [1, 1.65, 2.3][lod], skin = pack(), cloth = pack(), W = UP + FORE;
  add(skin, cut(build(headNeck, [-0.2, 1.4, -0.16], [0.2, 1.85, 0.145], 0.004 * q), (x, y) => Math.min(y - 1.44, 0.17 - Math.abs(x))), headW, (x, y, z) => [x, y - HEAD[1], z - HEAD[2]], 1);
  const A = cut(build(arm, [-0.09, -W - 0.03, -0.09], [0.09, 0.02, 0.09], 0.0088 * q), (x, y) => Math.min(-0.09 - y, y + W - 0.012));
  const D = cut(build(hand, [-0.06, -0.2, -0.055], [0.045, 0.06, 0.085], 0.0041 * q), (x, y) => 0.03 - y); for (let i = 1; i < D.p.length; i += 3) D.p[i] -= W;
  const L = cut(build(leg, [-0.09, -0.945, -0.1], [0.09, -0.2, 0.2], 0.0082 * q), (x, y) => -0.24 - y);
  for (const side of [0, 1]) { limb(skin, A, SHO, ARM_A, armW, side); limb(skin, D, SHO, ARM_A, armW, side); limb(skin, L, HIPJ, LEG_A, legW, side); }
  add(cloth, cut(build(shirt, [-0.42, 0.85, -0.19], [0.42, 1.65, 0.19], 0.0105 * q), shirtCut), clothTop, (x, y, z) => [x, y, z], 0);
  add(cloth, cut(build(shorts, [-0.26, 0.48, -0.19], [0.26, 1.12, 0.17], 0.0105 * q), shortsCut), clothLow, (x, y, z) => [x, y, z], 1);
  const r = { skin, cloth }; cache.set(lod, r); return r;
}
