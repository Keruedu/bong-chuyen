// Hòn đảo cát, biển, núi đá vôi, dừa, lưới
import * as T from '/lib/three.module.js';
import { LEN, WID, NET_H, NET_W } from '/shared/sim.js';
import { part, solid, merge, toon, outline, INK, TEAM } from './models.js';

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const sph = new T.SphereGeometry(1, 10, 7), cyl = new T.CylinderGeometry(1, 1, 1, 10), box = new T.BoxGeometry(1, 1, 1), cone = new T.ConeGeometry(1, 1, 12);
const flat = (color, opts) => new T.MeshBasicMaterial({ color, ...opts });
const SUN = [5, 17, 7], SHORE = 23.6, STRETCH = 1.18; // hướng nắng, bán kính mép nước, đảo hơi dài theo x
const time = { value: 0 }, NIGHT = new T.Color('#5866a6'), DAY_FOG = new T.Color('#c9efe9');

function canvasTex(w, h, draw, repeat, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
  const t = new T.CanvasTexture(cv); if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...repeat); }
  t.anisotropy = 8; if (srgb) t.colorSpace = T.SRGBColorSpace; return t;
}
// Vẽ tràn mép để ghép ô không thấy đường nối
const tiled = (n, fn) => { for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) fn(dx, dy); };

function karst(x, z, w, h, green, rock) { // vách đá sáng, cây xanh phủ trên đỉnh
  const g = new T.SphereGeometry(1, 18, 16), p = g.attributes.position, a = rnd() * 9;
  for (let i = 0; i < p.count; i++) {
    const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), k = 1 + 0.16 * Math.sin(X * 4 + a) * Math.cos(Z * 5 + a) + 0.1 * Math.sin(Y * 7 + a + X * 3);
    p.setXYZ(i, X * k, Math.sign(Y) * Math.abs(Y) ** 0.8 * k, Z * k);
  }
  g.computeVertexNormals(); const o = part(g, green, [x, 0, z], [w, h, w * 0.8]), n = g.attributes.normal, c = o.attributes.color, G = new T.Color(green), D = G.clone().multiplyScalar(0.8), K = new T.Color(rock), C = new T.Color();
  for (let i = 0; i < p.count; i++) {
    const up = n.getY(i) + 0.25 * Math.sin(p.getX(i) * 9 + a) * Math.sin(p.getZ(i) * 8 + p.getY(i) * 5), leaf = Math.min(1, Math.max(0, (up - 0.02) / 0.16));
    C.copy(K).lerp(Math.sin(i * 2.3 + a) > 0 ? G : D, leaf); c.setXYZ(i, C.r, C.g, C.b);
  }
  return o;
}
function palm(x, z, h, lean, turn) {
  const P = [], curve = (t) => [x + Math.cos(turn) * lean * t * t, h * t, z + Math.sin(turn) * lean * t * t];
  for (let i = 0; i < 8; i++) { const a = curve(i / 8), b = curve((i + 1) / 8); P.push(part(cyl, i % 2 ? '#a8713f' : '#97632f', [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [0.2 - i * 0.012, h / 8 + 0.06, 0.2 - i * 0.012], [Math.sin(turn) * lean * i * 0.03, 0, -Math.cos(turn) * lean * i * 0.03])); }
  const [tx, ty, tz] = curve(1);
  for (let i = 0; i < 9; i++) { // lá: dải cong rũ xuống
    const g = new T.SphereGeometry(1, 8, 5), p = g.attributes.position, len = 2.1 + rnd() * 0.5;
    for (let j = 0; j < p.count; j++) { const u = (p.getX(j) + 1) / 2; p.setXYZ(j, u * len, p.getY(j) * 0.07 + Math.sin(u * 2.3) * 0.65 - u * u * 1.15, p.getZ(j) * 0.36 * Math.sin(Math.min(1, u * 1.1 + 0.12) * Math.PI)); }
    g.computeVertexNormals(); P.push(part(g, ['#1f7a56', '#2f9d66', '#3bb277'][i % 3], [tx, ty, tz], [1, 1, 1], [0, (i / 9) * Math.PI * 2 + rnd() * 0.3, 0]));
  }
  for (let i = 0; i < 3; i++) P.push(part(sph, '#7a4a2a', [tx + Math.cos(i * 2.1) * 0.25, ty - 0.18, tz + Math.sin(i * 2.1) * 0.25], 0.17));
  return P;
}
// Cây và dù đung đưa theo gió, càng cao càng mạnh
function windy(mat) {
  const m = mat.clone(), old = mat.onBeforeCompile, key = mat.customProgramCacheKey?.() ?? '';
  m.onBeforeCompile = (s, r) => { old?.call(mat, s, r); s.uniforms.wind = time; s.vertexShader = 'uniform float wind;\n' + s.vertexShader.replace('#include <project_vertex>', 'float gust = pow(max(0., transformed.y - 2.4), 1.35) * .022; transformed.x += sin(wind * 1.5 + transformed.x * .35) * gust; transformed.z += cos(wind * 1.1 + transformed.z * .4) * gust;\n#include <project_vertex>'); };
  m.customProgramCacheKey = () => 'wind' + key; return m;
}

const SEA_VERT = `varying vec2 vP;
#include <fog_pars_vertex>
void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`;
const SEA_FRAG = `uniform float t, night; uniform sampler2D map; uniform vec3 c0, c1, c2; varying vec2 vP;
#include <fog_pars_fragment>
void main() {
  vec2 q = vP / vec2(${STRETCH}, 1.); float a = atan(q.y, q.x);
  float d = length(q) - ${SHORE.toFixed(1)} + sin(a * 7. + t * .25) * .3 + sin(a * 17. - t * .3) * .14;
  vec3 c = mix(mix(c0, c1, smoothstep(0., 8., d)), c2, smoothstep(9., 75., d));
  vec4 m1 = texture2D(map, vP * .05 + vec2(t * .011, t * .007)), m2 = texture2D(map, vP * .037 - vec2(t * .009, t * .012));
  c = mix(c, vec3(1.), max(m1.r, m2.r) * .5 * smoothstep(3., 9., d));                         // gợn sóng
  c = mix(c, vec3(1.), min(m1.g, m2.g) * 1.5 * (1. - smoothstep(4., 24., d)));                // nắng lấp lánh dưới nước nông
  float swash = .35 + .45 * sin(t * .85 + sin(a * 3.) * 1.5), foam = 1. - smoothstep(swash, swash + .12, d);
  for (int i = 0; i < 2; i++) { float p = fract(t * .085 + float(i) * .5), at = mix(7.5, .6, p); foam = max(foam, smoothstep(.3, .2, abs(d - at + sin(a * 23. + float(i) * 2.) * .22)) * smoothstep(0., .35, p) * step(.18, m1.b + p * .55)); } // lớp sóng chạy vào bờ
  gl_FragColor = vec4(mix(c, vec3(1.), foam) * mix(vec3(1.), vec3(${NIGHT.toArray().map((v) => v.toFixed(3))}), night), 1.);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;
function seaTexture() { // đỏ: gợn sóng, lục: vân nắng, lam: loang lổ
  return canvasTex(256, 256, (c, n) => {
    const im = c.createImageData(n, n), pts = Array.from({ length: 34 }, () => [rnd() * n, rnd() * n]);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let a = 1e9, b = 1e9; for (const [px, py] of pts) { let dx = Math.abs(px - x), dy = Math.abs(py - y); dx = Math.min(dx, n - dx); dy = Math.min(dy, n - dy); const d = Math.sqrt(dx * dx + dy * dy); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
      const i = (y * n + x) * 4; im.data[i + 1] = Math.max(0, 255 - (b - a) * 42); im.data[i + 2] = 128 + 90 * Math.sin(x / n * 6.283 * 3 + Math.sin(y / n * 6.283 * 2) * 2) * Math.cos(y / n * 6.283 * 4); im.data[i + 3] = 255;
    }
    c.putImageData(im, 0, 0); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; c.strokeStyle = '#f00';
    for (let i = 0; i < 17; i++) { const x = rnd() * n, y = rnd() * n, w = 10 + rnd() * 20; c.lineWidth = 1.6 + rnd() * 1.8; tiled(n, (dx, dy) => { c.beginPath(); c.moveTo(x + dx, y + dy); c.quadraticCurveTo(x + dx + w / 2, y + dy - 5, x + dx + w, y + dy); c.stroke(); }); }
  }, [1, 1], false);
}
function sandTexture() {
  return canvasTex(512, 512, (c, n) => {
    c.fillStyle = '#f3d9a6'; c.fillRect(0, 0, n, n); c.lineCap = 'round';
    for (let i = 0; i < 46; i++) { const x = rnd() * n, y = rnd() * n, w = 40 + rnd() * 90, b = 5 + rnd() * 9; tiled(n, (dx, dy) => { for (const [o, col] of [[0, '#e8c78c'], [3, '#fae6bd']]) { c.strokeStyle = col; c.globalAlpha = 0.5; c.lineWidth = 3; c.beginPath(); c.moveTo(x + dx, y + dy + o); c.quadraticCurveTo(x + dx + w / 2, y + dy - b + o, x + dx + w, y + dy + o); c.stroke(); } }); }
    for (let i = 0; i < 900; i++) { c.globalAlpha = 0.35 + rnd() * 0.4; c.fillStyle = i % 3 ? '#dfb878' : '#fff1d0'; c.fillRect(rnd() * n, rnd() * n, 2, 2); }
    c.globalAlpha = 1;
  }, [6, 6]);
}
const banner = (text, bg, fg, w = 1024, h = 150, size = 92) => canvasTex(w, h, (c) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.strokeStyle = fg; c.lineWidth = 8; c.strokeRect(12, 12, w - 24, h - 24); c.fillStyle = fg; c.font = `900 ${size}px "Segoe UI Black","Segoe UI",Roboto,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2 + 4, w - 60); });

export function buildWorld(scene, gl) {
  scene.fog = new T.Fog('#c9efe9', 50, 210);
  // trời
  const dim = []; const night = { value: 0 }, dimmed = (m) => { dim.push([m, m.color.clone()]); return m; }; // dimmed: vật tối đi lúc điểm quyết định
  const dome = new T.SphereGeometry(240, 24, 20), dp = dome.attributes.position, dc = new Float32Array(dp.count * 3), sky = ['#fbf3d8', '#cdf1ea', '#7fd4ea', '#3fb0de'].map((c) => new T.Color(c));
  for (let i = 0; i < dp.count; i++) { const h = Math.max(0, dp.getY(i)), k = h < 18 ? h / 18 : h < 70 ? 1 + (h - 18) / 52 : Math.min(3, 2 + (h - 70) / 110), n = Math.min(2, Math.floor(k)), c = sky[n].clone().lerp(sky[n + 1], k - n); dc.set([c.r, c.g, c.b], i * 3); }
  dome.setAttribute('color', new T.BufferAttribute(dc, 3));
  scene.add(new T.Mesh(dome, dimmed(new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false }))));
  const sun = new T.DirectionalLight('#fff1d2', 1.9); sun.position.set(...SUN); sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 11, bottom: -10, near: 1, far: 34 }); scene.add(sun, new T.HemisphereLight('#f3fdff', '#eccf9c', 1.45));

  // biển: một mặt duy nhất, màu và bọt sóng tính theo khoảng cách tới bờ
  const sea = new T.Mesh(new T.RingGeometry(21.5, 235, 64, 1), new T.ShaderMaterial({ vertexShader: SEA_VERT, fragmentShader: SEA_FRAG, fog: true, uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), t: time, night, map: { value: seaTexture() }, c0: { value: new T.Color('#8fe6d6') }, c1: { value: new T.Color('#35bfc4') }, c2: { value: new T.Color('#1790b4') } } }));
  sea.rotation.x = -Math.PI / 2; sea.position.y = -0.2; scene.add(sea);

  // ---------- đồ vật đứng yên ----------
  const prop = [];
  for (const [x, z, h, l, t] of [[-14.5, -10.5, 5.6, 1.6, 0.6], [14.5, -10.5, 6.2, 1.8, 2.5], [-5.5, -15.5, 5.2, 1.2, 1.7], [8.5, -15, 6.4, 1.3, 1.1], [-20, 9.5, 5.8, 1.6, -0.4], [20, 9.5, 5.4, 1.5, 3.6], [-22, -7, 5, 1, 0.2], [22.5, -7.5, 5.8, 1.2, 3]]) prop.push(...palm(x, z, h, l, t));
  prop.push(part(cyl, '#a8713f', [0, 0.16, -8.6], [0.22, 17, 0.22], [0, 0, Math.PI / 2]));
  for (const [x, z, c] of [[-11.5, -8.6, '#ef5b4c'], [11.8, -8.4, '#ffc83d'], [-18.6, 6.4, '#29a39a'], [18.8, 6.2, '#ef5b4c']]) { // dù, thùng đá
    prop.push(part(cyl, '#fffaf0', [x, 1.2, z], [0.05, 2.4, 0.05]));
    for (let i = 0; i < 8; i++) prop.push(part(new T.SphereGeometry(1.5, 3, 4, (i / 8) * 6.283, 6.283 / 8, 0, 1.15), i % 2 ? '#ffffff' : c, [x, 1.15, z], [1, 0.92, 1]));
    prop.push(part(box, '#29a39a', [x + 1.3, 0.25, z + 0.4], [0.8, 0.5, 0.5]), part(box, '#ffffff', [x + 1.3, 0.55, z + 0.4], [0.86, 0.12, 0.56]));
  }
  for (const [x, z, c, r] of [[-17.6, 7.8, '#ffc83d', 0.5], [-19.8, 5, '#ff8fab', 0.9], [17.8, 7.6, '#9bb8ff', 2.7], [20.2, 4.8, '#7bdcb5', 2.2]]) { // ghế nằm
    const at = (dx, dy) => [x + Math.cos(r) * dx, dy, z - Math.sin(r) * dx];
    prop.push(part(box, c, at(0, 0.36), [1.3, 0.1, 0.62], [0, r, 0]), part(box, c, at(-0.9, 0.62), [0.75, 0.1, 0.62], [0, r, -0.75]), part(box, '#a8713f', at(0.45, 0.17), [0.08, 0.34, 0.58], [0, r, 0]), part(box, '#a8713f', at(-0.5, 0.17), [0.08, 0.34, 0.58], [0, r, 0]));
  }
  [['#ef5b4c', -1.1], ['#ffc83d', 0], ['#29a39a', 1.1]].forEach(([c, d]) => prop.push(part(sph, c, [-19.4, 1.15, -5.2 + d], [0.09, 1.25, 0.32], [0, 0, 0.12]), part(sph, '#ffffff', [-19.31, 1.15, -5.2 + d], [0.05, 1.05, 0.07], [0, 0, 0.12]))); // ván lướt
  prop.push(part(box, '#a8713f', [-19.75, 0.8, -5.2], [0.1, 0.1, 3.6]), part(box, '#a8713f', [-19.75, 0.4, -6.9], [0.1, 0.8, 0.1]), part(box, '#a8713f', [-19.75, 0.4, -3.5], [0.1, 0.8, 0.1]));
  { // quầy nước dừa, quay mặt vào sân
    const x = 19, z = -4.6; prop.push(part(box, '#c98a4b', [x, 0.5, z], [0.7, 1, 2.8]), part(box, '#e9b877', [x, 1.04, z], [0.95, 0.1, 3.1]));
    for (const [dx, dz] of [[-0.1, -1.5], [-0.1, 1.5], [1.7, -1.5], [1.7, 1.5]]) prop.push(part(cyl, '#97632f', [x + dx, 1.3, z + dz], [0.07, 2.6, 0.07]));
    prop.push(part(new T.ConeGeometry(1, 1, 4, 1), '#e3bd6b', [x + 0.8, 3.15, z], [2.2, 1.2, 2.75], [0, Math.PI / 4, 0]), part(new T.ConeGeometry(1, 1, 4, 1), '#cfa250', [x + 0.8, 2.72, z], [2.4, 0.5, 3], [0, Math.PI / 4, 0]));
    for (let i = 0; i < 4; i++) prop.push(part(sph, '#4fae5c', [x - 0.12, 1.26, z - 1 + i * 0.62], [0.17, 0.19, 0.17]), part(cyl, '#ff8fab', [x - 0.12, 1.5, z - 1 + i * 0.62], [0.016, 0.22, 0.016], [0.3, 0, 0]));
  }
  for (const [x, z, s] of [[7, 9.2, 1], [-15.5, 1.5, 0.75], [15.6, -1.8, 0.85]]) for (const [dx, dz, h, r] of [[0, 0, 0.55, 0.42], [0.55, 0.1, 0.36, 0.27], [-0.5, 0.2, 0.36, 0.27], [0.05, 0.5, 0.3, 0.25]]) prop.push(part(cyl, '#e2ba78', [x + dx * s, h * s / 2, z + dz * s], [r * s, h * s, r * s]), part(cone, '#d3a55f', [x + dx * s, (h + 0.13) * s, z + dz * s], [r * s * 0.85, 0.26 * s, r * s * 0.85])); // lâu đài cát
  for (let i = 0; i < 16; i++) { const a = rnd() * 6.283, r = 16.5 + rnd() * 5; prop.push(part(sph, i % 3 ? '#b9b3a4' : '#9d9788', [Math.cos(a) * r * STRETCH, 0.05, Math.sin(a) * r], [0.3 + rnd() * 0.4, 0.2 + rnd() * 0.2, 0.25 + rnd() * 0.25], [0, rnd() * 3, 0])); }
  // băng rôn và dây cờ sau hàng khán giả
  for (const x of [-10.2, -4.9, 4.9, 10.2]) prop.push(part(cyl, '#fffaf0', [x, 1.95, -11.6], [0.07, 3.9, 0.07]), part(sph, '#ffc83d', [x, 3.95, -11.6], 0.13));
  for (const x0 of [-10.2, 4.9]) for (let i = 0; i < 9; i++) { const u = (i + 0.5) / 9, y = 3.75 - Math.sin(u * Math.PI) * 0.55; prop.push(part(new T.ConeGeometry(0.24, 0.42, 3), ['#ef5b4c', '#ffc83d', '#29a39a', '#ffffff'][i % 4], [x0 + u * 5.3, y - 0.2, -11.6], [1, 1, 0.12], [Math.PI, 0, 0]), part(box, '#fffaf0', [x0 + u * 5.3, y + 0.02, -11.6], [0.6, 0.025, 0.025], [0, 0, -Math.cos(u * Math.PI) * 0.33])); }
  // cột lưới
  const N = [part(box, '#ffffff', [0, NET_H, 0], [0.05, 0.11, NET_W * 2]), part(box, '#ffffff', [0, 0.95, 0], [0.04, 0.06, NET_W * 2])];
  for (const s of [-1, 1]) {
    N.push(part(cyl, '#fffaf0', [0, (NET_H + 0.2) / 2, s * 4.55], [0.08, NET_H + 0.2, 0.08]), part(cyl, '#ef5b4c', [0, 0.85, s * 4.55], [0.17, 1.5, 0.17]), part(cyl, '#ffffff', [0, 0.85, s * 4.55], [0.176, 0.22, 0.176]), part(sph, '#ffc83d', [0, NET_H + 0.25, s * 4.55], 0.13));
    for (let i = 0; i < 5; i++) N.push(part(cyl, i % 2 ? '#ffffff' : '#ef5b4c', [0, NET_H + 0.12 + i * 0.16, s * 4.1], [0.022, 0.16, 0.022]));
  }
  for (const [t, x, z] of [[0, -14, 7], [0, -14, -7], [1, 14, 7], [1, 14, -7]]) prop.push(part(cyl, '#fffaf0', [x, 1.7, z], [0.06, 3.4, 0.06]), part(sph, TEAM[t].main, [x, 3.45, z], 0.12)); // cột cờ hai đội
  const still = merge([...prop, ...N]);

  // Bóng của đồ vật đứng yên: chiếu xuống cát rồi vẽ MỘT lần vào ảnh, khỏi tính lại mỗi khung hình
  const bake = new T.WebGLRenderTarget(1024, 1024, { samples: 4, depthBuffer: false }), bakeScene = new T.Scene();
  const shade = new T.Mesh(still, new T.ShaderMaterial({ side: T.DoubleSide, depthTest: false, depthWrite: false,
    vertexShader: `void main() { vec2 g = position.xz - position.y * vec2(${(SUN[0] / SUN[1]).toFixed(4)}, ${(SUN[2] / SUN[1]).toFixed(4)}); gl_Position = vec4(g.x / ${(25 * STRETCH).toFixed(3)}, -g.y / 25., 0., 1.); }`, fragmentShader: 'void main() { gl_FragColor = vec4(1.); }' }));
  shade.frustumCulled = false; bakeScene.add(shade);
  { const c = gl.getClearColor(new T.Color()), a = gl.getClearAlpha(); gl.setRenderTarget(bake); gl.setClearColor(0, 1); gl.clear(); gl.render(bakeScene, new T.Camera()); gl.setRenderTarget(null); gl.setClearColor(c, a); }

  // cát: dốc xuống nước, càng gần nước càng sẫm
  const sg = new T.RingGeometry(0.001, 24.9, 72, 10), sp = sg.attributes.position, sc = new Float32Array(sp.count * 3), wet = new T.Color('#b9925c'), dry = new T.Color('#ffffff');
  for (let i = 0; i < sp.count; i++) { const r = Math.hypot(sp.getX(i), sp.getY(i)); sp.setZ(i, r > 24 ? -0.42 : 0); const c = dry.clone().lerp(wet, r > 24 ? 0.85 : r > 22 ? 0.4 : 0); sc.set([c.r, c.g, c.b], i * 3); }
  sg.setAttribute('color', new T.BufferAttribute(sc, 3)); sg.computeVertexNormals();
  const sandMat = new T.MeshLambertMaterial({ map: sandTexture(), vertexColors: true });
  sandMat.onBeforeCompile = (s) => {
    s.uniforms.baked = { value: bake.texture }; s.uniforms.night = night;
    s.vertexShader = 'varying vec2 vB;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = position.xy / 50. + .5;');
    s.fragmentShader = 'varying vec2 vB; uniform sampler2D baked; uniform float night;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(1.), vec3(.47, .5, .56), texture2D(baked, vB).r);\nvec2 away = max(abs((vB - .5) * vec2(59., 50.)) - vec2(8.3, 4.2), 0.);\ndiffuseColor.rgb *= mix(vec3(1.), mix(vec3(1.1, 1.05, .95), vec3(' + NIGHT.toArray().map((v) => v.toFixed(3)) + '), smoothstep(.2, 4.2, length(away))), night);');
  };
  const sand = new T.Mesh(sg, sandMat); sand.rotation.x = -Math.PI / 2; sand.scale.x = STRETCH; sand.receiveShadow = true; scene.add(sand);
  const dots = []; for (let i = 0; i < 150; i++) { const a = rnd() * 6.283, r = 9 + rnd() * 12.5; dots.push(part(new T.CircleGeometry(1, 7), i % 5 ? '#e0b673' : '#fff3df', [Math.cos(a) * r * STRETCH, 0.006, Math.sin(a) * r], [0.06 + rnd() * 0.12, 0.05 + rnd() * 0.05, 1], [-Math.PI / 2, 0, rnd() * 3])); }
  scene.add(new T.Mesh(merge(dots.splice(0)), dimmed(flat('#ffffff', { vertexColors: true }))));
  // vạch sân: mỗi nửa sân một màu đội
  const w = 0.11;
  for (const t of [0, 1]) {
    const s = t ? 1 : -1, col = TEAM[t].main;
    dots.push(part(box, col, [s * LEN / 2, 0.016, WID], [LEN, 0.02, w]), part(box, col, [s * LEN / 2, 0.016, -WID], [LEN, 0.02, w]), part(box, col, [s * LEN, 0.016, 0], [w, 0.02, WID * 2 + w]));
  }
  scene.add(new T.Mesh(merge(dots), flat('#ffffff', { vertexColors: true })));

  // lưới: rung khi bóng chạm
  const hit = { z: { value: 0 }, p: { value: 0 } };
  const netMat = new T.MeshBasicMaterial({ map: canvasTex(64, 64, (c) => { c.strokeStyle = '#ffffff'; c.lineWidth = 7; c.strokeRect(0, 0, 64, 64); }, [36, 5.5]), transparent: true, alphaTest: 0.35, side: T.DoubleSide });
  netMat.onBeforeCompile = (s) => { Object.assign(s.uniforms, { wind: time, hz: hit.z, hp: hit.p }); s.vertexShader = 'uniform float wind, hz, hp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat sag = sin(uv.y * 3.1416), far = (position.x - hz) / 1.3; transformed.z += sag * (sin(position.x * 1.7 + wind * 1.6) * .025 + hp * exp(-far * far) * cos(wind * 24.));'); };
  const mesh = new T.Mesh(new T.PlaneGeometry(NET_W * 2, NET_H - 0.95, 32, 5), netMat); mesh.rotation.y = Math.PI / 2; mesh.position.y = (NET_H + 0.95) / 2; scene.add(mesh);
  const post = solid(N, undefined, false); scene.add(post);
  const line = windy(outline(0.035)), props = new T.Mesh(merge(prop), dimmed(windy(toon))), ink = new T.Mesh(props.geometry, line); props.add(ink); scene.add(props);

  // cờ bay, băng rôn, biển hiệu
  const cloth = (tex, color, amp) => { const m = new T.MeshBasicMaterial({ map: tex, color, side: T.DoubleSide }); m.onBeforeCompile = (s) => { s.uniforms.wind = time; s.vertexShader = 'uniform float wind;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed.z += sin(position.x * ${amp > 0.1 ? '4.5' : '1.2'} - wind * ${amp > 0.1 ? '6.' : '1.8'}) * ${amp.toFixed(3)} * ${amp > 0.1 ? 'uv.x' : 'sin(uv.x * 3.1416)'};`); }; m.customProgramCacheKey = () => 'cloth' + amp; return m; };
  const flagG = new T.PlaneGeometry(1.5, 0.9, 10, 1).translate(0.79, 0, 0), flagT = canvasTex(150, 90, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 150, 90); c.fillStyle = '#0002'; c.fillRect(0, 60, 150, 30); c.beginPath(); c.arc(75, 45, 24, 0, 7); c.fill(); });
  for (const [t, x, z] of [[0, -14, 7], [0, -14, -7], [1, 14, 7], [1, 14, -7]]) { const f = new T.Mesh(flagG, dimmed(cloth(flagT, TEAM[t].main, 0.16))); f.position.set(x, 2.9, z); f.rotation.y = 0.85; scene.add(f); }
  const big = new T.Mesh(new T.PlaneGeometry(9.6, 1.4, 24, 1), dimmed(cloth(banner('GIẢI BÓNG CHUYỀN BIỂN', '#ef5b4c', '#fffaf0'), '#ffffff', 0.09))); big.position.set(0, 3.05, -11.55); scene.add(big);
  const sign = new T.Mesh(new T.PlaneGeometry(2.7, 0.62), dimmed(flat('#ffffff', { map: banner('NƯỚC DỪA', '#fffaf0', '#1f7a56', 512, 118, 84) }))); sign.position.set(18.58, 0.52, -4.6); sign.rotation.y = -Math.PI / 2; scene.add(sign);

  // núi, mây
  const farToon = dimmed(toon.clone()), far = [], near = [];
  for (let i = 0; i < 15; i++) { const a = (i / 15) * 6.283 + rnd() * 0.25, r = 128 + rnd() * 30; far.push(karst(Math.cos(a) * r, Math.sin(a) * r, 11 + rnd() * 11, 20 + rnd() * 20, '#6fb3a0', '#a9c9bd')); }
  for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283 + 0.3 + rnd() * 0.3, r = 74 + rnd() * 22; near.push(karst(Math.cos(a) * r, Math.sin(a) * r, 5 + rnd() * 7, 12 + rnd() * 15, i % 2 ? '#3f9a68' : '#55ab70', '#c4c0a6')); }
  scene.add(new T.Mesh(merge([...far, ...near]), farToon));
  const cl = [], white = new T.Color('#ffffff'), low = new T.Color('#c4e2f0'), puff = new T.SphereGeometry(1, 12, 9);
  for (let i = 0; i < 13; i++) { const a = (i / 13) * 6.283 + rnd() * 0.3, r = 150, y = 46 + rnd() * 34, k = 5 + rnd() * 4; for (const [d, h, s] of [[-1.7, -0.1, 0.7], [-0.6, 0.35, 1.1], [0.55, 0.2, 0.95], [1.6, -0.1, 0.75], [2.5, -0.25, 0.45]]) cl.push(part(puff, '#ffffff', [Math.cos(a) * r - Math.sin(a) * d * k, y + h * k, Math.sin(a) * r + Math.cos(a) * d * k], [k * s, k * s * 0.72, k * s])); }
  for (const g of cl) { const n = g.attributes.normal, c = g.attributes.color, C = new T.Color(); for (let i = 0; i < n.count; i++) { C.copy(low).lerp(white, Math.min(1, Math.max(0, n.getY(i) * 1.6 + 0.75))); c.setXYZ(i, C.r, C.g, C.b); } }
  const clouds = new T.Mesh(merge(cl), dimmed(flat('#ffffff', { fog: false, vertexColors: true }))); scene.add(clouds);

  // thuyền thúng
  const boats = [[-14, -40, '#7b5bd6'], [30, -36, '#ef5b4c'], [40, 22, '#ffc83d'], [-42, 14, '#29a39a']].map(([x, z, c], i) => {
    const b = solid([part(new T.SphereGeometry(1.7, 16, 8, 0, 6.283, Math.PI / 2, Math.PI / 2), '#b87b3c', [0, 0.55, 0], [1, 0.75, 1]), part(new T.TorusGeometry(1.68, 0.12, 6, 20), '#d8a964', [0, 0.58, 0], 1, [Math.PI / 2, 0, 0]), part(sph, c, [0, 0.85, 0], [0.42, 0.55, 0.38]), part(sph, '#c98a5b', [0, 1.55, 0], 0.33), part(new T.ConeGeometry(0.62, 0.4, 14), '#f0d79a', [0, 1.9, 0])], outline(0.05), false);
    b.traverse((o) => { if (o.material === toon) o.material = farToon; }); b.position.set(x, -0.3, z); b.rotation.y = i * 2; scene.add(b); return b;
  });
  // hải âu: mỗi con 2 cánh, vỗ cánh bằng cách dời đỉnh
  const gulls = Array.from({ length: 7 }, (_, i) => ({ r: 26 + rnd() * 30, y: 11 + rnd() * 9, a: rnd() * 6.283, v: (0.05 + rnd() * 0.05) * (i % 2 ? 1 : -1), f: rnd() * 6 })), gp = new Float32Array(gulls.length * 12 * 3), gg = new T.BufferGeometry();
  gg.setAttribute('position', new T.BufferAttribute(gp, 3)); const birds = new T.Mesh(gg, dimmed(flat('#ffffff', { side: T.DoubleSide, fog: false }))); birds.frustumCulled = false; scene.add(birds);

  // đèn rọi lúc điểm quyết định: 4 luồng sáng giả, cộng màu vào hình chứ không phải đèn thật
  const beams = [[-7, -10, -3.6, -0.8], [7, -10, 3.6, -0.8], [-7, 10, -3.6, 0.8], [7, 10, 3.6, 0.8]].map(([x, z, tx, tz]) => {
    const a = new T.Vector3(x, 12, z), d = new T.Vector3(tx, 0, tz).sub(a), n = d.length(), g = part(new T.CylinderGeometry(0.25, 3.4, n, 24, 6, true), '#ffffff'), p = g.attributes.position, c = g.attributes.color;
    for (let i = 0; i < p.count; i++) { const k = Math.max(0, p.getY(i) / n + 0.5) ** 1.5; // số âm bé xíu mà lũy thừa lẻ thì ra NaN, máy Mac vẽ thành mảng trắng
      c.setXYZ(i, k, k * 0.92, k * 0.7); }
    return g.applyMatrix4(new T.Matrix4().compose(a.addScaledVector(d, 0.5), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, -1, 0), d.normalize()), new T.Vector3(1, 1, 1)));
  });
  const beam = new T.Mesh(merge(beams), new T.ShaderMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, uniforms: { k: { value: 0 } },
    vertexShader: 'attribute vec3 color; varying vec3 vC, vN, vV; void main() { vC = color; vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform float k; varying vec3 vC, vN, vV; void main() { float e = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(vC * e * e * k, 1.); }' })); beam.visible = false; scene.add(beam); // luồng sáng mờ dần ra mép
  const tint = new T.Color(); let lite = false;

  return {
    sun,
    drama(k) { // 0: ban ngày, 1: tối lại, chỉ sân sáng
      if (night.value === k) return;
      night.value = k; tint.set('#ffffff').lerp(NIGHT, k); for (const [m, c] of dim) m.color.copy(c).multiply(tint);
      scene.fog.color.copy(DAY_FOG).multiply(tint); beam.visible = k > 0.01 && !lite; beam.material.uniforms.k.value = k * 0.5;
    },
    lite(on) { lite = on; beam.visible = night.value > 0.01 && !on; ink.visible = !on; birds.visible = !on; }, // máy yếu: bớt viền đồ vật xa
    netHit(z, power) { hit.z.value = -z; hit.p.value = Math.min(0.32, power); },
    update(t, dt) {
      time.value = t; clouds.rotation.y = t * 0.002; hit.p.value *= Math.exp(-dt * 4.5);
      boats.forEach((b, i) => { b.position.y = -0.2 + Math.sin(t * 1.1 + i * 2) * 0.12; b.rotation.z = Math.sin(t * 0.9 + i) * 0.06; });
      if (!birds.visible) return;
      let o = 0; const put = (x, y, z) => { gp[o++] = x; gp[o++] = y; gp[o++] = z; };
      for (const g of gulls) {
        const a = g.a + t * g.v, s = Math.sign(g.v), cx = Math.cos(a) * g.r, cz = Math.sin(a) * g.r, fx = -Math.sin(a) * s, fz = Math.cos(a) * s, sx = -fz, sz = fx, y = g.y + Math.sin(t * 0.5 + g.f), glide = Math.max(0, Math.sin(t * 0.35 + g.f)), up = Math.sin(t * 8 + g.f) * 0.5 * glide + 0.18;
        const at = (f, side, h) => put(cx + fx * f + sx * side, y + h, cz + fz * f + sz * side);
        for (const k of [-1, 1]) { at(0.35, 0, 0); at(-0.3, 0, 0); at(0.05, k * 0.75, up); at(0.3, k * 0.6, up * 0.85); at(-0.12, k * 0.75, up); at(-0.25, k * 1.55, up * 0.7); }
      }
      gg.attributes.position.needsUpdate = true;
    },
  };
}
