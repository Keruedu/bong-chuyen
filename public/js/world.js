// Hòn đảo cát, biển, núi đá vôi, dừa, lưới
import * as T from '/lib/three.module.js';
import { LEN, WID, NET_H, NET_W } from '/shared/sim.js';
import { part, solid, merge, toon, outline, INK, TEAM } from './models.js';

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const sph = new T.SphereGeometry(1, 12, 9), cyl = new T.CylinderGeometry(1, 1, 1, 12), box = new T.BoxGeometry(1, 1, 1);
const flat = (color, opts) => new T.MeshBasicMaterial({ color, ...opts });

function karst(x, z, w, h, color) {
  const g = new T.SphereGeometry(1, 14, 12), p = g.attributes.position, a = rnd() * 9;
  for (let i = 0; i < p.count; i++) {
    const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), k = 1 + 0.16 * Math.sin(X * 4 + a) * Math.cos(Z * 5 + a) + 0.1 * Math.sin(Y * 7 + a + X * 3);
    const up = Math.sign(Y) * Math.abs(Y) ** 0.8;
    p.setXYZ(i, X * k, up * k, Z * k);
  }
  g.computeVertexNormals(); return part(g, color, [x, 0, z], [w, h, w * 0.8]);
}
function palm(x, z, h, lean, turn) {
  const P = [], curve = (t) => [x + Math.cos(turn) * lean * t * t, h * t, z + Math.sin(turn) * lean * t * t];
  for (let i = 0; i < 8; i++) { const a = curve(i / 8), b = curve((i + 1) / 8); P.push(part(cyl, i % 2 ? '#a8713f' : '#97632f', [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [0.2 - i * 0.012, h / 8 + 0.06, 0.2 - i * 0.012], [Math.sin(turn) * lean * i * 0.03 / 1, 0, -Math.cos(turn) * lean * i * 0.03])); }
  const [tx, ty, tz] = curve(1);
  for (let i = 0; i < 9; i++) { // lá: dải cong rũ xuống
    const g = new T.SphereGeometry(1, 8, 6), p = g.attributes.position, len = 2.1 + rnd() * 0.5;
    for (let j = 0; j < p.count; j++) { const u = (p.getX(j) + 1) / 2; p.setXYZ(j, u * len, p.getY(j) * 0.07 + Math.sin(u * 2.3) * 0.65 - u * u * 1.15, p.getZ(j) * 0.36 * Math.sin(Math.min(1, u * 1.1 + 0.12) * Math.PI)); }
    g.computeVertexNormals(); P.push(part(g, ['#1f7a56', '#2f9d66', '#3bb277'][i % 3], [tx, ty, tz], [1, 1, 1], [0, (i / 9) * Math.PI * 2 + rnd() * 0.3, 0]));
  }
  for (let i = 0; i < 3; i++) P.push(part(sph, '#7a4a2a', [tx + Math.cos(i * 2.1) * 0.25, ty - 0.18, tz + Math.sin(i * 2.1) * 0.25], 0.17));
  return P;
}
function netTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d');
  c.strokeStyle = '#ffffff'; c.lineWidth = 7; c.strokeRect(0, 0, 64, 64);
  const t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(36, 5.5); t.anisotropy = 8; t.colorSpace = T.SRGBColorSpace; return t;
}
function waveTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512; const c = cv.getContext('2d');
  c.fillStyle = '#2fb6ba'; c.fillRect(0, 0, 512, 512); c.lineCap = 'round';
  for (let i = 0; i < 26; i++) { const x = rnd() * 470, y = rnd() * 500, w = 14 + rnd() * 26; c.strokeStyle = i % 3 ? '#58cdcb' : '#dff8f3'; c.lineWidth = i % 3 ? 6 : 4; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + w / 2, y - 7, x + w, y); c.stroke(); }
  const t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(22, 22); t.colorSpace = T.SRGBColorSpace; return t;
}

export function buildWorld(scene) {
  scene.fog = new T.Fog('#c9efe9', 50, 210);
  // trời
  const dome = new T.SphereGeometry(240, 24, 16), dp = dome.attributes.position, dc = new Float32Array(dp.count * 3), lo = new T.Color('#d3f4ea'), hi = new T.Color('#5cc3e2');
  for (let i = 0; i < dp.count; i++) { const c = lo.clone().lerp(hi, Math.min(1, Math.max(0, dp.getY(i) / 130))); dc.set([c.r, c.g, c.b], i * 3); }
  dome.setAttribute('color', new T.BufferAttribute(dc, 3));
  scene.add(new T.Mesh(dome, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false })));
  const sun = new T.DirectionalLight('#fff1d2', 1.9); sun.position.set(5, 17, 7); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 16, bottom: -16, near: 1, far: 45 }); scene.add(sun, new T.HemisphereLight('#f3fdff', '#eccf9c', 1.45));
  // biển và cát
  const waves = waveTexture(), sea = new T.Mesh(new T.CircleGeometry(235, 48), flat('#ffffff', { map: waves })); sea.rotation.x = -Math.PI / 2; sea.position.y = -0.35; scene.add(sea);
  const disc = (r, y, mat) => { const m = new T.Mesh(new T.CircleGeometry(r, 72), mat); m.rotation.x = -Math.PI / 2; m.scale.x = 1.18; m.position.y = y; scene.add(m); return m; };
  const shallow = disc(29.5, -0.3, flat('#6fd8d0')), foam = disc(25.6, -0.25, flat('#ffffff')); disc(24.9, -0.2, flat('#dcb878'));
  const sand = disc(24, 0, new T.MeshLambertMaterial({ color: '#f2d7a2' })); sand.receiveShadow = true;
  const dots = []; for (let i = 0; i < 260; i++) { const a = rnd() * 6.283, r = 3 + rnd() * 20; dots.push(part(sph, '#e6be7c', [Math.cos(a) * r * 1.15, 0.004, Math.sin(a) * r], [0.07 + rnd() * 0.12, 0.004, 0.05 + rnd() * 0.05], [0, rnd() * 3, 0])); }
  scene.add(new T.Mesh(merge(dots), flat('#ffffff', { vertexColors: true })));
  // vạch sân: mỗi nửa sân một màu đội
  const lines = [], w = 0.11;
  for (const t of [0, 1]) {
    const s = t ? 1 : -1, col = TEAM[t].main;
    lines.push(part(box, col, [s * LEN / 2, 0.012, WID], [LEN, 0.02, w]), part(box, col, [s * LEN / 2, 0.012, -WID], [LEN, 0.02, w]), part(box, col, [s * LEN, 0.012, 0], [w, 0.02, WID * 2 + w]));
  }
  scene.add(new T.Mesh(merge(lines), flat('#ffffff', { vertexColors: true })));
  // lưới
  const mesh = new T.Mesh(new T.PlaneGeometry(NET_W * 2, NET_H - 0.95), new T.MeshBasicMaterial({ map: netTexture(), transparent: true, alphaTest: 0.35, side: T.DoubleSide })); mesh.rotation.y = Math.PI / 2; mesh.position.y = (NET_H + 0.95) / 2; scene.add(mesh);
  const N = [part(box, '#ffffff', [0, NET_H, 0], [0.05, 0.11, NET_W * 2]), part(box, '#ffffff', [0, 0.95, 0], [0.04, 0.06, NET_W * 2])];
  for (const s of [-1, 1]) {
    N.push(part(cyl, '#fffaf0', [0, 1.2, s * 4.55], [0.08, 2.4, 0.08]), part(cyl, '#ef5b4c', [0, 0.85, s * 4.55], [0.17, 1.5, 0.17]), part(sph, '#ffc83d', [0, 2.45, s * 4.55], 0.13));
    for (let i = 0; i < 5; i++) N.push(part(cyl, i % 2 ? '#ffffff' : '#ef5b4c', [0, NET_H + 0.12 + i * 0.16, s * 4.1], [0.022, 0.16, 0.022]));
  }
  scene.add(solid(N));
  // cây cối, dù, khúc gỗ cho khán giả
  const prop = [];
  for (const [x, z, h, l, t] of [[-14.5, -10.5, 5.6, 1.6, 0.6], [14.5, -10.5, 6.2, 1.8, 2.5], [-3, -14.5, 5.2, 1.2, 1.7], [7.5, -14, 6.4, 1.3, 1.1], [-20, 9.5, 5.8, 1.6, -0.4], [20, 9.5, 5.4, 1.5, 3.6], [-22, -7, 5, 1, 0.2], [22.5, -6.5, 5.8, 1.2, 3]]) prop.push(...palm(x, z, h, l, t));
  prop.push(part(cyl, '#a8713f', [0, 0.16, -8.5], [0.22, 17, 0.22], [0, 0, Math.PI / 2]));
  for (const [x, z, c] of [[-11.5, -8.2, '#ef5b4c'], [11.8, -8, '#ffc83d']]) {
    prop.push(part(cyl, '#fffaf0', [x, 1.2, z], [0.05, 2.4, 0.05]));
    for (let i = 0; i < 8; i++) prop.push(part(new T.SphereGeometry(1.5, 4, 5, (i / 8) * 6.283, 6.283 / 8, 0, 1.15), i % 2 ? '#ffffff' : c, [x, 1.15, z], [1, 0.92, 1]));
    prop.push(part(box, '#29a39a', [x + 1.3, 0.25, z + 0.4], [0.8, 0.5, 0.5]), part(box, '#ffffff', [x + 1.3, 0.55, z + 0.4], [0.86, 0.12, 0.56]));
  }
  scene.add(solid(prop, outline(0.035)));
  // núi
  const far = [], near = [];
  for (let i = 0; i < 15; i++) { const a = (i / 15) * 6.283 + rnd() * 0.25, r = 128 + rnd() * 30; far.push(karst(Math.cos(a) * r, Math.sin(a) * r, 11 + rnd() * 11, 20 + rnd() * 20, '#6fb3a0')); }
  for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283 + 0.3 + rnd() * 0.3, r = 74 + rnd() * 22; near.push(karst(Math.cos(a) * r, Math.sin(a) * r, 5 + rnd() * 7, 12 + rnd() * 15, i % 2 ? '#3f8f72' : '#4d9f7f')); }
  scene.add(new T.Mesh(merge([...far, ...near]), toon));
  // mây
  const cl = []; for (let i = 0; i < 13; i++) { const a = (i / 13) * 6.283 + rnd() * 0.3, r = 150, y = 48 + rnd() * 34, k = 5 + rnd() * 4; for (const [d, h, s] of [[-1.5, -0.1, 0.75], [-0.4, 0.35, 1.1], [0.8, 0.15, 0.95], [1.8, -0.15, 0.6]]) cl.push(part(sph, '#ffffff', [Math.cos(a) * r - Math.sin(a) * d * k, y + h * k, Math.sin(a) * r + Math.cos(a) * d * k], [k * s, k * s * 0.75, k * s])); }
  const clouds = new T.Mesh(merge(cl), flat('#ffffff', { fog: false })); scene.add(clouds);
  // thuyền thúng
  const boats = [[-14, -40, '#7b5bd6'], [30, -36, '#ef5b4c'], [40, 22, '#ffc83d'], [-42, 14, '#29a39a']].map(([x, z, c], i) => {
    const b = solid([part(new T.SphereGeometry(1.7, 16, 8, 0, 6.283, Math.PI / 2, Math.PI / 2), '#b87b3c', [0, 0.55, 0], [1, 0.75, 1]), part(new T.TorusGeometry(1.68, 0.12, 6, 20), '#d8a964', [0, 0.58, 0], 1, [Math.PI / 2, 0, 0]), part(sph, c, [0, 0.85, 0], [0.42, 0.55, 0.38]), part(sph, '#c98a5b', [0, 1.55, 0], 0.33), part(new T.ConeGeometry(0.62, 0.4, 14), '#f0d79a', [0, 1.9, 0])], outline(0.05), false);
    b.position.set(x, -0.3, z); b.rotation.y = i * 2; scene.add(b); return b;
  });
  return {
    sun,
    update(t) {
      waves.offset.set(t * 0.006, t * 0.004); clouds.rotation.y = t * 0.002;
      const k = 1 + Math.sin(t * 0.9) * 0.012; foam.scale.set(1.18 * k, k, 1); shallow.scale.set(1.18 / k, 1 / k, 1);
      boats.forEach((b, i) => { b.position.y = -0.3 + Math.sin(t * 1.1 + i * 2) * 0.12; b.rotation.z = Math.sin(t * 0.9 + i) * 0.06; });
    },
  };
}
