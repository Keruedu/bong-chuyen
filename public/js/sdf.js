// Nặn khối bằng hàm khoảng cách rồi dựng thành lưới (surface nets)
export const len = Math.hypot, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
export const ball = (x, y, z, cx, cy, cz, r) => len(x - cx, y - cy, z - cz) - r;
export function egg(x, y, z, cx, cy, cz, a, b, c) { x -= cx; y -= cy; z -= cz; const k0 = len(x / a, y / b, z / c), k1 = len(x / (a * a), y / (b * b), z / (c * c)); return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; }
export function rod(x, y, z, ax, ay, az, bx, by, bz, r1, r2 = r1) { const ux = bx - ax, uy = by - ay, uz = bz - az, px = x - ax, py = y - ay, pz = z - az, h = clamp((px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz)); return len(px - ux * h, py - uy * h, pz - uz * h) - mix(r1, r2, h); }

export function build(f, lo, hi, h) {
  const n = lo.map((a, i) => Math.ceil((hi[i] - a) / h / 4) * 4 + 1), [nx, ny, nz] = n, at = (i, j, k) => i + nx * (j + ny * k), V = new Float32Array(nx * ny * nz), B = 4, far = B * h * 0.87 * 2;
  for (let K = 0; K < nz; K += B) for (let J = 0; J < ny; J += B) for (let I = 0; I < nx; I += B) { // xét từng khối, khối nào xa bề mặt thì bỏ qua
    const d = f(lo[0] + (I + 1.5) * h, lo[1] + (J + 1.5) * h, lo[2] + (K + 1.5) * h), skip = Math.abs(d) > far;
    for (let k = K; k < Math.min(K + B, nz); k++) for (let j = J; j < Math.min(J + B, ny); j++) for (let i = I; i < Math.min(I + B, nx); i++) V[at(i, j, k)] = skip ? d : f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  }
  const id = new Int32Array(nx * ny * nz).fill(-1), P = [], idx = [], E = [], v = new Float64Array(8);
  for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) E.push([a, a | b]);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0; for (let c = 0; c < 8; c++) { v[c] = V[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; if (v[c] < 0) m++; }
    if (!m || m === 8) continue; let x = 0, y = 0, z = 0, q = 0;
    for (const [a, b] of E) if (v[a] < 0 !== v[b] < 0) { const t = v[a] / (v[a] - v[b]); x += mix(a & 1, b & 1, t); y += mix((a >> 1) & 1, (b >> 1) & 1, t); z += mix(a >> 2, b >> 2, t); q++; }
    id[at(i, j, k)] = P.length / 3; P.push(lo[0] + (i + x / q) * h, lo[1] + (j + y / q) * h, lo[2] + (k + z / q) * h);
  }
  const S = [1, nx, nx * ny];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const p = at(i, j, k), a0 = V[p] < 0;
    for (let a = 0; a < 3; a++) { if (a0 === V[p + S[a]] < 0) continue; const b = S[(a + 1) % 3], c = S[(a + 2) % 3], q = [id[p - b - c], id[p - c], id[p], id[p - b]]; if (q.includes(-1)) continue; if (!a0) q.reverse(); idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); }
  }
  const N = new Float32Array(P.length), e = h * 0.35;
  for (let i = 0; i < P.length; i += 3) for (let r = 0; r < 2; r++) { // kéo đỉnh về đúng bề mặt, lấy hướng mặt
    const x = P[i], y = P[i + 1], z = P[i + 2]; let a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e); const l = len(a, b, c) || 1; a /= l; b /= l; c /= l;
    if (r === 0) { const d = clamp(f(x, y, z), -h * 0.5, h * 0.5); P[i] -= a * d; P[i + 1] -= b * d; P[i + 2] -= c * d; } else { N[i] = a; N[i + 1] = b; N[i + 2] = c; }
  }
  return { p: P, n: Array.from(N), idx };
}
// Cắt lưới theo g(x,y,z) >= 0, mép cắt thẳng; trả về cả khoảng cách tới mép
export function cut(m, g) {
  const P = m.p.slice(), N = m.n.slice(), G = [], out = [], memo = new Map(); for (let i = 0; i < P.length; i += 3) G.push(g(P[i], P[i + 1], P[i + 2]));
  const edge = (a, b) => { const key = a < b ? a * 1e6 + b : b * 1e6 + a; let v = memo.get(key); if (v === undefined) { const t = G[a] / (G[a] - G[b]); v = P.length / 3; for (let q = 0; q < 3; q++) { P.push(mix(P[a * 3 + q], P[b * 3 + q], t)); N.push(mix(N[a * 3 + q], N[b * 3 + q], t)); } G.push(0); memo.set(key, v); } return v; };
  for (let i = 0; i < m.idx.length; i += 3) { const t = [m.idx[i], m.idx[i + 1], m.idx[i + 2]], poly = []; for (let q = 0; q < 3; q++) { const a = t[q], b = t[(q + 1) % 3]; if (G[a] >= 0) poly.push(a); if (G[a] >= 0 !== G[b] >= 0) poly.push(edge(a, b)); } for (let q = 2; q < poly.length; q++) out.push(poly[0], poly[q - 1], poly[q]); }
  const map = new Map(), p = [], n = [], e = [], idx = out.map((v) => { let w = map.get(v); if (w === undefined) { w = map.size; map.set(v, w); p.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); n.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); e.push(G[v]); } return w; });
  return { p, n, idx, e };
}
