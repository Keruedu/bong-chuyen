// Nhân vật dáng người thật. Cách gọi giống hệt CartoonCharacter trong models.js nên đổi qua lại được.
import * as T from '/lib/three.module.js';
import { TEAM } from './models.js';
import { len, clamp, mix, smooth } from './sdf.js';
import { ARM_A, LEG_A, SHO, HIPJ, HEAD, EYE, UP, FORE, THIGH, SHIN, NAMES, B, bodyMesh, hairline } from './body.js';

const SKIN = ['#eec0a0', '#d99f77', '#a96d48', '#6e452d'], HAIR = ['#17120f', '#3d2517', '#b58a4c', '#8e3b1c', '#5b468c', '#b9b2a8'], IRIS = ['#4a2f1c', '#3a2416', '#33201a', '#2a1a12'];
const TOPS = ['#d9798d', '#d9ab4e', '#5fae93', '#7a94cf', '#cf8757', '#9a80c4'];
const rand = (s) => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
const canvas = (w, h, draw, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
let envT; const env = () => envT ??= (() => { const t = canvas(128, 64, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); for (const [k, v] of [[0, '#5fa9d8'], [0.4, '#bfe0ee'], [0.5, '#fff6e0'], [0.54, '#e8cf9d'], [1, '#c29c62']]) g.addColorStop(k, v); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.beginPath(); c.arc(w * 0.68, h * 0.2, 6, 0, 7); c.fill(); }); t.mapping = T.EquirectangularReflectionMapping; return t; })();
const std = (o) => new T.MeshStandardMaterial({ envMap: env(), envMapIntensity: 0.4, ...o });

// ---------- da ----------
const NOISE = `float hs(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ns(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(hs(i), hs(i + vec3(1,0,0)), f.x), mix(hs(i + vec3(0,1,0)), hs(i + vec3(1,1,0)), f.x), f.y), mix(mix(hs(i + vec3(0,0,1)), hs(i + vec3(1,0,1)), f.x), mix(hs(i + vec3(0,1,1)), hs(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
const VARY = 'varying vec3 vR, vN0; varying vec2 vZ;\n';
const vert = (s) => { s.vertexShader = 'attribute vec3 rest; attribute vec2 zone;\n' + VARY + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = rest; vN0 = normal; vZ = zone;'); };
// Ánh sáng thấm qua da: vùng rìa bóng ngả đỏ thay vì tối đen
const SOFT = T.ShaderChunk.lights_physical_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;', 'float rawNL = dot( geometryNormal, directLight.direction ); vec3 irradiance = mix( vec3( dotNL ), clamp( ( rawNL + vec3( .42, .16, .1 ) ) / ( 1. + vec3( .42, .16, .1 ) ), 0., 1. ), .85 ) * directLight.color;');
function skinMat(look, face, hair) {
  const m = std({ color: SKIN[look.skin], roughness: 0.5 }), u = m.userData.u = { face: { value: face }, hairC: { value: new T.Color(hair).multiplyScalar(0.55) }, bald: { value: look.hair === 5 ? 0.16 : 0.92 }, open: { value: 0 } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uFace: u.face, uHair: u.hairC, uBald: u.bald, uOpen: u.open }); vert(s);
    s.fragmentShader = `${VARY}uniform sampler2D uFace; uniform vec3 uHair; uniform float uBald, uOpen;\n${NOISE}\n` + s.fragmentShader.replace('#include <lights_physical_pars_fragment>', SOFT)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float mott = ns(vR * 55.) * .6 + ns(vR * 240.) * .4 - .5; diffuseColor.rgb *= 1. + mott * vec3(.09, .15, .15);
  float gloss = 0., crease = 0.;
  if (vZ.x < 1.5) {
    float front = smoothstep(.12, .5, vN0.z);
    vec4 fc = texture2D(uFace, vec2(vR.x / .2 + .5, (vR.y + .14) / .2)); diffuseColor.rgb = mix(diffuseColor.rgb, fc.rgb, fc.a * front);
    diffuseColor.rgb *= mix(vec3(1.), vec3(1.03, .92, .9), smoothstep(.022, .0, length((vR.xy - vec2(0., -.032)) * vec2(1., .9))) * front * .7);
    diffuseColor.rgb = mix(diffuseColor.rgb, uHair, vZ.y * uBald);
    float lip = smoothstep(.0245, .02, abs(vR.x)) * step(.06, vR.z), dy = vR.y + .0612 - vR.x * vR.x * 4.4;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12, .03, .03), lip * smoothstep(.0014, .0004, abs(dy)) * .85 * (1. - uOpen));
    crease = lip * smoothstep(.003, .0012, abs(dy)); float gap = lip * uOpen * smoothstep(-.0024, -.0019, dy) * smoothstep(.0012, .0008, dy); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.09, .015, .02), vec3(.85, .82, .76), smoothstep(-.0002, .0002, dy)), gap);
    gloss = front * smoothstep(.05, .0, abs(vR.x)) * .1; diffuseColor.rgb *= mix(1., .72, smoothstep(-.105, -.16, vR.y));
  } else if (vZ.x < 2.5) {
    float elbow = exp(-pow((vR.y + .295) * 26., 2.)) * smoothstep(.2, -.6, vN0.z), hand = smoothstep(-.6, -.68, vR.y); diffuseColor.rgb *= mix(vec3(1.), vec3(.95, .8, .78), max(elbow, hand * .55));
  } else {
    float knee = exp(-pow((vR.y + .43) * 22., 2.)) * smoothstep(0., .7, vN0.z), foot = smoothstep(-.88, -.92, vR.y); diffuseColor.rgb *= mix(vec3(1.), vec3(.94, .8, .77), max(knee * .8, foot * .6));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.76, .6, .4), smoothstep(-.9, -.93, vR.y) * (.35 + .4 * ns(vR * 160.)));
  }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor - gloss + mott * .16, 1., crease);');
  };
  m.customProgramCacheKey = () => 'nguoi-da'; return m;
}
function faceTex(look, hair) { // lông mày, môi, má: vẽ lên ảnh rồi chiếu từ trước mặt
  const N = 1024, r = rand(77 + look.skin * 13), brow = new T.Color(hair).lerp(new T.Color('#1a120d'), 0.45), skin = new T.Color(SKIN[look.skin]);
  return canvas(N, N, (c) => {
    const X = (x) => (x / 0.2 + 0.5) * N, Y = (y) => (1 - (y + 0.14) / 0.2) * N, S = N / 0.2, css = (k, a) => `rgba(${k.clone().convertLinearToSRGB().toArray().map((v) => Math.round(clamp(v) * 255)).join()},${a})`;
    c.clearRect(0, 0, N, N); const blob = (x, y, rx, ry, col, a) => { c.save(); c.translate(X(x), Y(y)); c.scale(rx * S, ry * S); const g = c.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, css(col, a)); g.addColorStop(1, css(col, 0)); c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore(); };
    const red = skin.clone().multiply(new T.Color(1.02, 0.6, 0.56)), dark = skin.clone().multiply(new T.Color(0.62, 0.5, 0.46));
    for (const k of [-1, 1]) { blob(k * 0.043, -0.028, 0.026, 0.02, red, look.face === 3 ? 0.75 : 0.17); blob(k * 0.0315, 0.0, 0.026, 0.014, dark, 0.42); blob(k * 0.03, -0.012, 0.016, 0.006, dark, 0.25); }
    // môi
    const lip = skin.clone().multiply(new T.Color(0.93, 0.5, 0.5)); c.filter = 'blur(3px)';
    c.fillStyle = css(lip, 0.78); c.beginPath(); c.moveTo(X(-0.0235), Y(-0.0605)); c.quadraticCurveTo(X(-0.011), Y(-0.0535), X(-0.0045), Y(-0.0528)); c.quadraticCurveTo(X(0), Y(-0.0545), X(0.0045), Y(-0.0528)); c.quadraticCurveTo(X(0.011), Y(-0.0535), X(0.0235), Y(-0.0605)); c.quadraticCurveTo(X(0.011), Y(-0.0725), X(0), Y(-0.073)); c.quadraticCurveTo(X(-0.011), Y(-0.0725), X(-0.0235), Y(-0.0605)); c.fill(); c.filter = 'none';
    // lông mày từng sợi
    for (const k of [-1, 1]) for (let i = 0; i < 300; i++) { const u = r(), x = mix(0.0115, 0.0465, u), y = 0.0165 + Math.sin(Math.min(1, u * 1.25) * 1.9) * 0.0062 - Math.max(0, u - 0.7) * 0.012, th = 0.0033 * (1 - u * 0.62), q = (r() - 0.5) * 2 * th, a = mix(1.25, 0.12, Math.min(1, u * 1.5)) + (r() - 0.5) * 0.35 - q * 60, L = 0.0052; c.strokeStyle = css(brow, 0.5 + r() * 0.4); c.lineWidth = 1.5 + r() * 1.4; c.beginPath(); c.moveTo(X(k * x), Y(y + q)); c.lineTo(X(k * (x + Math.cos(a) * L)), Y(y + q + Math.sin(a) * L * 0.8)); c.stroke(); }
    for (let i = 0; i < 26; i++) { c.fillStyle = css(dark, 0.12 + r() * 0.16); c.beginPath(); c.arc(X((r() - 0.5) * 0.12), Y(-0.1 + r() * 0.11), 1.2 + r() * 1.8, 0, 7); c.fill(); }
  });
}

// ---------- vải ----------
const numTex = new Map();
const numberTex = (n) => { if (!numTex.has(n)) numTex.set(n, canvas(256, 256, (c) => { c.clearRect(0, 0, 256, 256); if (!n) return; c.font = '900 210px "Arial Narrow","Segoe UI Black",Arial,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 14; c.lineJoin = 'round'; c.strokeStyle = '#000'; c.fillStyle = '#fff'; c.fillText(n, 128, 140, 230); }, false)); return numTex.get(n); };
function clothMat(top, low, trim, num) {
  const m = std({ color: '#ffffff', roughness: 0.86, side: T.DoubleSide, envMapIntensity: 0.3 });
  const u = { cA: { value: new T.Color(top) }, cB: { value: new T.Color(low) }, cC: { value: new T.Color(trim) }, uNum: { value: numberTex(num) } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u); vert(s);
    s.fragmentShader = `${VARY}uniform vec3 cA, cB, cC; uniform sampler2D uNum;\n${NOISE}\n` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  float ax = abs(vR.x), low = step(.5, vZ.x); vec3 base = mix(cA, cB, low);
  if (low < .5) {
    float side = smoothstep(.006, .003, abs(abs(vR.z + .005) - .026)) * smoothstep(.12, .14, ax) * step(vR.y, 1.33); base = mix(base, cC, side);
    vec2 q = vN0.z < 0. ? vec2(-vR.x, vR.y - 1.27) / .27 : vec2(vR.x, vR.y - 1.31) / .17; if (abs(q.x) < .5 && abs(q.y) < .5) base = mix(base, vec3(.93), texture2D(uNum, q + .5).a * smoothstep(.1, .35, abs(vN0.z)));
    base = mix(base, cC, smoothstep(.0135, .0125, vZ.y) * step(1.2, vR.y));
  } else base = mix(base, cC, smoothstep(.007, .004, abs(ax - .165)) * step(vR.y, .95) * smoothstep(.05, .03, abs(vR.z)));
  base *= 1. - .22 * smoothstep(.0022, .0008, abs(vZ.y - .017)); // đường may
  float weave = sin(vR.x * 2600.) * sin(vR.y * 2600.), far = clamp(1. - fwidth(vR.x * 2600.) * .4, 0., 1.); base *= 1. + weave * .05 * far + (ns(vR * 40.) - .5) * .08;
  if (!gl_FrontFacing) base *= .38; diffuseColor.rgb *= base;`);
  };
  m.customProgramCacheKey = () => 'nguoi-vai'; return m;
}

const geos = new Map(), once = (k, f) => { if (!geos.has(k)) geos.set(k, f()); return geos.get(k); };
function toGeo(m, fix) {
  const g = new T.BufferGeometry(), f = (k, a, n) => g.setAttribute(k, new T.BufferAttribute(new Float32Array(a), n)), z = []; for (let i = 0; i < m.zone.length; i++) z.push(m.zone[i], fix ? fix(m, i) : m.edge[i]);
  f('position', m.p, 3); f('normal', m.n, 3); f('rest', m.r, 3); f('zone', z, 2); f('skinWeight', m.sw, 4); g.setAttribute('skinIndex', new T.BufferAttribute(new Uint16Array(m.si), 4)); g.setIndex(m.idx); return g;
}
const scalp = (m, i) => { if (m.zone[i] !== 1) return 0; const [x, y, z] = [m.r[i * 3], m.r[i * 3 + 1], m.r[i * 3 + 2]]; return smooth(-0.004, 0.007, y - hairline(x, z)) * (Math.abs(x) > 0.081 ? 0 : 1); };

// ---------- tóc: hàng trăm lọn nhỏ mọc theo da đầu ----------
const HC = [0, 0.037, -0.014], HR = [0.0765, 0.084, 0.099];
function hairGeo(style, covered, lod) {
  const r = rand(4242 + style * 7), P = [], N = [], C = [], SI = [], SW = [], I = [], n = lod === 2 ? 380 : lod ? 850 : style === 3 ? 1300 : 1700, sg = lod === 2 ? 4 : style === 3 ? 12 - lod * 3 : style === 1 ? 12 - lod * 4 : 6 - lod, crown = [0.012, 0.105, -0.055], bun = [0, 0.062, -0.125], wide = [1, 1.4, 1.9][lod];
  const strand = (pts, w, shade, up) => { // dải thon dần, hai mép nghiêng để nhìn như lọn tóc tròn
    const base = P.length / 3, L = pts.length - 1;
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(L, i + 1)], t = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), o = up(p, i), side = new T.Vector3().crossVectors(t, o).normalize(), k = w * (i === L ? 0.12 : 1 - 0.55 * (i / L) ** 2) * 0.5, dn = style === 1 || style === 2 ? smooth(-0.075, -0.14, p[1]) : 0;
      for (const s of [-1, 0, 1]) { const nn = o.clone().addScaledVector(side, s * 0.75).normalize(), h = s ? 0 : w * 0.16; P.push(p[0] + side.x * k * s + o.x * h + HEAD[0], p[1] + side.y * k * s + o.y * h + HEAD[1], p[2] + side.z * k * s + o.z * h + HEAD[2]); N.push(nn.x, nn.y, nn.z); const v = shade * mix(0.5, 1.12, Math.min(1, i / L * 1.7)) * (s ? 0.8 : 1.08); C.push(v, v, v); SI.push(B.head, B.tail, 0, 0); SW.push(1 - dn, dn, 0, 0); }
      if (i < L) for (const q of [0, 1]) { const e = base + i * 3 + q; I.push(e, e + 1, e + 3, e + 1, e + 4, e + 3); }
    });
  };
  const out = (p) => new T.Vector3((p[0] - HC[0]) / HR[0] ** 2, (p[1] - HC[1]) / HR[1] ** 2, (p[2] - HC[2]) / HR[2] ** 2).normalize();
  const keep = (p, lift) => { const q = len((p[0] - HC[0]) / (HR[0] + lift), (p[1] - HC[1]) / (HR[1] + lift), (p[2] - HC[2]) / (HR[2] + lift)); if (q < 1 && p[1] > -0.03) for (let a = 0; a < 3; a++) p[a] = HC[a] + (p[a] - HC[a]) / q; else if (p[1] <= -0.03) { const d = len(p[0], p[2] + 0.034), R = 0.066 + lift + smooth(-0.13, -0.24, p[1]) * 0.05; if (d < R) { p[0] *= R / d; p[2] = -0.034 + (p[2] + 0.034) * R / d; } } return p; };
  if (style !== 5) for (let i = 0; i < n * 2.2; i++) {
    const y0 = 1 - (i + 0.5) / (n * 1.1), th = i * 2.39996, rr = Math.sqrt(Math.max(0, 1 - y0 * y0)), p = [HC[0] + HR[0] * rr * Math.cos(th), HC[1] + HR[1] * y0, HC[2] + HR[2] * rr * Math.sin(th)], line = hairline(p[0], p[2]) + (r() - 0.5) * 0.007;
    if (y0 < -0.95 || p[1] < line || (covered && p[1] > 0.052 && style !== 1)) continue;
    const top = smooth(0.035, 0.095, p[1]), sgn = Math.sign(p[0] + 0.012) || 1, front = smooth(0.0, 0.06, p[2]) * top, o = out(p), pts = [], rnd = [r() - 0.5, r() - 0.5, r() - 0.5], shade = 0.72 + r() * 0.5;
    let L = 0.04, w = 0.0062 * wide, lift = 0.002 + r() * 0.004, dir;
    const rad = new T.Vector3(p[0] - crown[0], p[1] - crown[1], p[2] - crown[2]); rad.addScaledVector(o, -rad.dot(o)).normalize();
    if (style === 0) { L = mix(0.02, 0.056, top) * (0.8 + r() * 0.4); dir = rad.clone().add(new T.Vector3(0.75 * front, 0.42 * front, 0.1 * front)).addScaledVector(o, 0.1 + front * 0.28); lift += top * 0.007; }
    else if (style === 1) { L = 0.27 + r() * 0.07; dir = new T.Vector3(sgn * 0.75 * top, -0.25, -0.55 - front * 0.5); lift += 0.003; w *= 1.2; }
    else if (style === 2) { L = len(p[0] - bun[0], p[1] - bun[1], p[2] - bun[2]) * 1.12; dir = null; lift = 0.001 + r() * 0.0025; }
    else if (style === 3) { L = mix(0.05, 0.085, top); dir = o.clone().multiplyScalar(0.55).add(new T.Vector3(rnd[0] * 1.6, rnd[1] * 1.3 - 0.25, rnd[2] * 1.6)); w *= 0.95; lift += 0.003; }
    else { L = mix(0.007, 0.036, smooth(0.045, 0.1, p[1])) * (0.8 + r() * 0.4); dir = o.clone().multiplyScalar(0.55).add(rad.multiplyScalar(0.45)).add(new T.Vector3(0, 0.25 * top, 0.35 * front)); w *= 0.8; lift = 0; }
    if (covered) { L = Math.min(L, style === 1 ? 1 : 0.032); lift = Math.min(lift, 0.003); if (style === 3) L = 0.045; }
    let q = p.map((v, a) => v - o.getComponent(a) * 0.002); pts.push(q.slice()); const d = new T.Vector3(), hug = style === 1;
    for (let k = 1; k <= sg; k++) {
      const s = k / sg; if (dir) d.copy(dir); else d.set(bun[0] - q[0], bun[1] - q[1], bun[2] - q[2]);
      if (style === 1) d.set(mix(dir.x, 0, smooth(0.03, -0.05, q[1])), mix(dir.y, -1, smooth(0.07, 0.0, q[1])), mix(dir.z, -0.12, smooth(0.04, -0.06, q[1])));
      d.normalize(); if (style === 0 || style === 4) d.y -= s * 0.3;
      d.x += rnd[0] * 0.22; d.y += rnd[1] * 0.12; d.z += rnd[2] * 0.22; d.normalize().multiplyScalar(L / sg); q = [q[0] + d.x, q[1] + d.y, q[2] + d.z];
      if (style === 1 && q[2] > 0.035 && q[1] < 0.03) q[2] = 0.035; if (hug && q[1] > -0.02) { const R = len((q[0] - HC[0]) / (HR[0] + lift), (q[1] - HC[1]) / (HR[1] + lift), (q[2] - HC[2]) / (HR[2] + lift)); for (let a = 0; a < 3; a++) q[a] = HC[a] + (q[a] - HC[a]) / R; } keep(q, lift * Math.min(1, s * 2.5) + (style === 0 || style === 3 ? s * 0.004 : 0));
      if (style === 3) { const a = s * 15 + rnd[0] * 9, R = 0.0075 * Math.min(1, s * 3), u = new T.Vector3(-d.z, d.x, d.y).normalize(), v = new T.Vector3().crossVectors(d, u).normalize(); pts.push([q[0] + (u.x * Math.cos(a) + v.x * Math.sin(a)) * R, q[1] + (u.y * Math.cos(a) + v.y * Math.sin(a)) * R, q[2] + (u.z * Math.cos(a) + v.z * Math.sin(a)) * R]); } else pts.push(q.slice());
    }
    strand(pts, w, shade, style === 1 ? (z) => z[1] > -0.02 ? out(z) : new T.Vector3(z[0], 0.1 * Math.abs(z[0]), z[2] + 0.034).normalize() : out);
  }
  if (style === 2 && !covered) { const c = [0, 0.07, -0.145], R = 0.036; for (let i = 0; i < (lod ? 70 : 240); i++) { const a0 = r() * 6.283, tilt = (r() - 0.5) * 1.9, pts = []; for (let k = 0; k <= 7; k++) { const a = a0 + k * 0.24, q = R * (1 + (r() - 0.5) * 0.05); pts.push([c[0] + Math.cos(a) * Math.cos(tilt) * q, c[1] + Math.sin(a) * Math.cos(tilt) * q * 0.95, c[2] + Math.sin(tilt) * q * 0.85]); } strand(pts, 0.007 * wide, 0.7 + r() * 0.55, (p) => new T.Vector3(p[0] - c[0], p[1] - c[1], p[2] - c[2]).normalize()); } }
  const g = new T.BufferGeometry(); for (const [k, a, s] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['skinWeight', SW, 4]]) g.setAttribute(k, new T.BufferAttribute(new Float32Array(a), s)); g.setAttribute('skinIndex', new T.BufferAttribute(new Uint16Array(SI), 4)); g.setIndex(I); return g;
}

// ---------- mũ, kính ----------
const grid = (nu, nv, f) => { const P = [], I = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(...f(i / nu, j / nv)); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; I.push(a, b, a + 1, b, b + 1, a + 1); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); g.computeVertexNormals(); return g; };
let leafT; const leaf = () => leafT ??= canvas(512, 256, (c) => { const r = rand(9); c.fillStyle = '#d9c08a'; c.fillRect(0, 0, 512, 256); for (let i = 0; i < 900; i++) { c.strokeStyle = r() < 0.5 ? `rgba(255,240,200,${r() * 0.35})` : `rgba(120,85,40,${r() * 0.3})`; c.lineWidth = 0.6 + r() * 1.6; const x = r() * 512; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + (r() - 0.5) * 8, 256); c.stroke(); } for (let i = 1; i < 15; i++) { c.fillStyle = 'rgba(95,62,25,.5)'; c.fillRect(0, i * 17, 512, 2); c.fillStyle = 'rgba(255,245,215,.4)'; c.fillRect(0, i * 17 + 2, 512, 1.5); } });
function gear(look, tm) {
  const g = new T.Group(), put = (geo, mat, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) => { const m = new T.Mesh(geo, mat); m.position.set(...p); m.rotation.set(...r); m.scale.set(...s); m.castShadow = true; g.add(m); return m; };
  if (look.hat === 1) { const m = std({ map: leaf(), roughness: 0.8, side: T.DoubleSide }); put(once('non', () => grid(48, 10, (u, v) => { const a = u * 6.2832, R = v * 0.215; return [Math.sin(a) * R, 0.158 * (1 - v) - 0.012 * v * v, Math.cos(a) * R]; })), m, [0, 0.055, -0.01], [-0.06, 0, 0]); const gg = geos.get('non'); if (!gg.attributes.uv) { const uv = []; for (let j = 0; j <= 10; j++) for (let i = 0; i <= 48; i++) uv.push(i / 48 * 3, 1 - j / 10); gg.setAttribute('uv', new T.BufferAttribute(new Float32Array(uv), 2)); m.map.wrapS = T.RepeatWrapping; } put(once('quai', () => new T.TorusGeometry(0.083, 0.0022, 6, 30, 3.1416)), std({ color: '#7a2f3a', roughness: 0.9 }), [0, 0.02, 0.012], [0.12, 0, Math.PI], [1, 1.52, 1]); }
  if (look.hat === 2) {
    const m = std({ color: tm.main, roughness: 0.88, side: T.DoubleSide }), d = std({ color: tm.dark, roughness: 0.88, side: T.DoubleSide });
    put(once('mu', () => grid(48, 14, (u, v) => { const a = u * 6.2832, t = v * 1.66, seam = 1 - 0.012 * Math.exp(-(((u * 6) % 1 - 0.5) ** 2) * 900), y = Math.cos(t); return [Math.sin(a) * Math.sin(t) * 0.0855 * seam, y * 0.083 + (y > 0 ? 0.006 : 0), Math.cos(a) * Math.sin(t) * 0.1085 * seam]; })), m, [0, 0.05, -0.013], [-0.05, 0, 0]);
    put(once('vanh', () => grid(24, 8, (u, v) => { const a = (u - 0.5) * 2.3, e = Math.cos((u - 0.5) * Math.PI) ** 0.55 * 0.074 * v, x = Math.sin(a) * 0.0855; return [x * (1 + v * 0.03), -0.0075 - x * x * 3.4 * (0.4 + v * 0.6) - v * v * 0.012, Math.cos(a) * 0.1085 + e]; })), d, [0, 0.055, -0.013], [0.03, 0, 0]);
    put(once('nut', () => new T.SphereGeometry(0.0065, 10, 6)), d, [0, 0.139, -0.017], [0, 0, 0], [1, 0.55, 1]);
  }
  if (look.hat === 3) { const m = std({ color: '#f1efe9', roughness: 0.95, side: T.DoubleSide }); put(once('bang', () => grid(56, 8, (u, v) => { const a = u * 6.2832, k = (v - 0.5) * 2, b = 0.0035 * (1 - k * k); return [Math.sin(a) * (0.0795 + b), k * 0.0155, Math.cos(a) * (0.1015 + b)]; })), m, [0, 0.0635, -0.014], [-0.13, 0, 0]); }
  if (look.face === 1 || look.face === 2) {
    const sun = look.face === 2, f = std({ color: sun ? '#121215' : '#20202a', roughness: 0.25, metalness: 0.1 }), lens = sun ? std({ color: '#0b0d12', roughness: 0.06, metalness: 0.65, envMapIntensity: 1.1 }) : std({ color: '#ffffff', roughness: 0.03, transparent: true, opacity: 0.13, envMapIntensity: 1.6 });
    for (const k of [-1, 1]) {
      const shape = (a, s) => { const c = Math.cos(a), q = Math.sin(a), n = 0.72; return [Math.sign(c) * Math.abs(c) ** n * 0.0235 * s, Math.sign(q) * Math.abs(q) ** n * 0.0178 * s - 0.002]; }, bend = (x) => 0.0925 - (k * x + 0.032) ** 2 * 3.6 * 1.4;
      put(once('gong' + k, () => { const pts = []; for (let i = 0; i < 40; i++) { const [x, y] = shape(i / 40 * 6.2832, 1); pts.push(new T.Vector3(x, y, bend(x))); } return new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 60, 0.0013, 6, true); }), f, [k * 0.0325, 0.001, 0]);
      const l = put(once('trong' + k, () => grid(28, 5, (u, v) => { const [x, y] = shape(u * 6.2832, v + 0.0001); return [x, y, bend(x)]; })), lens, [k * 0.0325, 0.001, 0]); l.material.side = T.DoubleSide; l.castShadow = false;
      put(once('cang' + k, () => new T.TubeGeometry(new T.CatmullRomCurve3([[0.0555, 0.004, 0.0715], [0.076, 0.006, 0.055], [0.0815, 0.008, 0.01], [0.0825, 0.004, -0.018], [0.081, -0.012, -0.034]].map(([x, y, z]) => new T.Vector3(k * x, y, z))), 24, 0.0015, 5)), f);
    }
    put(once('cau', () => new T.TubeGeometry(new T.CatmullRomCurve3([[-0.0105, 0.004, 0.0905], [0, 0.0072, 0.0945], [0.0105, 0.004, 0.0905]].map((p) => new T.Vector3(...p))), 10, 0.0015, 5)), f);
  }
  return g;
}

// ---------- mắt ----------
const eyeT = new Map(), eyeTex = (col) => { if (!eyeT.has(col)) eyeT.set(col, canvas(256, 256, (c, w, h) => { const r = rand(5), I = 0.163 * h; c.fillStyle = '#eee7e0'; c.fillRect(0, 0, w, h); const g = c.createLinearGradient(0, I, 0, h * 0.45); g.addColorStop(0, 'rgba(225,170,155,0)'); g.addColorStop(1, 'rgba(215,140,125,.75)'); c.fillStyle = g; c.fillRect(0, I, w, h); c.fillStyle = col; c.fillRect(0, 0, w, I); for (let i = 0; i < 260; i++) { c.strokeStyle = r() < 0.6 ? `rgba(190,135,85,${r() * 0.4})` : `rgba(10,5,2,${r() * 0.45})`; const x = r() * w; c.beginPath(); c.moveTo(x, I * 0.4); c.lineTo(x + (r() - 0.5) * 5, I * (0.6 + r() * 0.4)); c.stroke(); } c.fillStyle = 'rgba(12,7,5,.8)'; c.fillRect(0, I - 5, w, 6); c.fillStyle = '#050303'; c.fillRect(0, 0, w, I * 0.42); })); return eyeT.get(col); };
const lidGeo = (up) => once('mi' + up, () => { const g = new T.SphereGeometry(0.0133, 28, 12, 0, 6.2832, 0, Math.PI / 2); if (!up) g.rotateX(Math.PI); const n = g.attributes.position.count, z = new Float32Array(n * 2), r = new Float32Array(n * 3); for (let i = 0; i < n; i++) { z[i * 2] = 1; r.set([0.031 + g.attributes.position.getX(i) * 0.4, 0.004, 0.02], i * 3); } g.setAttribute('zone', new T.BufferAttribute(z, 2)); g.setAttribute('rest', new T.BufferAttribute(r, 3)); return g; });

// ---------- xương ----------
const PIV = [0, 1.632, -0.012], RIG = [['pelvis', null, [0, 0.96, 0]], ['spine', 'pelvis', [0, 1.09, -0.01]], ['chest', 'spine', [0, 1.24, -0.012]], ['neck', 'chest', [0, 1.53, -0.03]], ['head', 'neck', PIV], ['jaw', 'head', [0, HEAD[1] - 0.012, 0.0]], ['tail', 'head', [0, HEAD[1] - 0.07, -0.07]]];
for (const i of [0, 1]) { const k = i ? 1 : -1, s = [k * SHO[0], SHO[1], SHO[2]], h = [k * HIPJ[0], HIPJ[1], 0]; RIG.push(['shH' + i, 'chest', s], ['arm' + i, 'chest', s], ['elH' + i, 'arm' + i, UP], ['fore' + i, 'arm' + i, UP], ['hand' + i, 'fore' + i, FORE], ['hipH' + i, 'pelvis', h], ['thigh' + i, 'pelvis', h], ['knH' + i, 'thigh' + i, THIGH], ['shin' + i, 'thigh' + i, THIGH], ['foot' + i, 'shin' + i, SHIN]); }
const AT = Object.fromEntries(RIG.filter((r) => Array.isArray(r[2])).map((r) => [r[0], r[2]]));
const lim = (v, a, b) => Math.max(a, Math.min(b, v)), SIZE = 0.99;

export class Character {
  constructor(look, team, num = 0, variant = 0) {
    const lod = team < 0 ? 2 : Character.fine ? 0 : 1, tm = TEAM[team] ?? { main: TOPS[variant % TOPS.length], dark: '#3a4050', light: '#ffffff' }, hair = HAIR[look.hairColor], covered = look.hat === 2 ? 2 : look.hat === 3 ? 0 : look.hat, style = look.hair;
    const deep = (c, s, l) => { const q = new T.Color(c), h = {}; q.getHSL(h); return q.setHSL(h.h, h.s * s, h.l * l); };
    this.key = JSON.stringify([look, team, num]); this.look = look; this.variant = variant; this.stepped = 0; this.line = { visible: true };
    this.bones = {}; for (const [n, p, at] of RIG) { const b = this.bones[n] = new T.Bone(); if (typeof at === 'number') b.position.set(0, -at, 0); else { const o = AT[p] ?? [0, 0, 0]; b.position.set(at[0] - o[0], at[1] - o[1], at[2] - o[2]); } this.bones[p]?.add(b); }
    for (const i of [0, 1]) { const k = i ? 1 : -1; this.bones['arm' + i].rotation.z = k * ARM_A; this.bones['thigh' + i].rotation.z = k * LEG_A; }
    this.root = new T.Group(); this.in = new T.Group(); this.root.add(this.in); this.in.add(this.bones.pelvis); this.root.updateMatrixWorld(true);
    this.skeleton = new T.Skeleton(NAMES.map((n) => this.bones[n])); this.in.scale.setScalar(SIZE); this.bones.head.scale.setScalar(1.07);
    this.mats = [skinMat(look, this.face = faceTex(look, hair), hair), clothMat(team < 0 ? tm.main : deep(tm.main, 1, 0.94), deep(tm.dark, 0.85, team < 0 ? 1 : 0.8), '#f2efe8', num), std({ color: new T.Color(hair).multiplyScalar(1.15), vertexColors: true, roughness: 0.46, side: T.DoubleSide, envMapIntensity: 0.35 })];
    const skin = (geo, mat) => { const m = new T.SkinnedMesh(geo, mat); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.bind(this.skeleton, new T.Matrix4()); this.in.add(m); return m; };
    skin(once('da' + lod, () => toGeo(bodyMesh(lod).skin, scalp)), this.mats[0]); skin(once('vai' + lod, () => toGeo(bodyMesh(lod).cloth)), this.mats[1]);
    if (style !== 5) skin(once(['toc', style, covered ? 1 : 0, lod].join(), () => hairGeo(style, covered > 0, lod)), this.mats[2]);
    const face = new T.Group(); face.position.set(HEAD[0] - PIV[0], HEAD[1] - PIV[1], HEAD[2] - PIV[2]); this.bones.head.add(face); face.add(gear(look, { main: deep(tm.main, 0.85, 0.86), dark: deep(tm.dark, 0.8, 0.8) }));
    this.eyes = [-1, 1].map((k) => {
      const e = new T.Group(); e.position.set(k * EYE[0], EYE[1], EYE[2]); e.rotation.z = k * 0.07; face.add(e);
      const b = new T.Mesh(once('mat', () => new T.SphereGeometry(0.0122, 26, 20).rotateX(Math.PI / 2)), std({ map: eyeTex(IRIS[look.skin]), roughness: 0.12, envMapIntensity: 0.55 })), up = new T.Mesh(lidGeo(1), this.mats[0]), lo = new T.Mesh(lidGeo(0), this.mats[0]);
      const lash = new T.Mesh(once('long-mi', () => new T.TorusGeometry(0.0135, 0.0007, 5, 24, Math.PI).rotateX(Math.PI / 2).scale(1, 1.3, 1.03)), std({ color: '#0d0908', roughness: 0.8 })); up.add(lash); e.add(b, up, lo); return { b, up, lo };
    });
    for (const i of [0, 1]) { const w = new T.Mesh(once('bang-tay', () => new T.CylinderGeometry(0.0355, 0.0335, 0.058, 20, 1, true).scale(0.82, 1, 1.04)), once('vai-trang', () => std({ color: '#f0eee8', roughness: 0.95, side: T.DoubleSide }))); w.position.y = -FORE + 0.02; w.castShadow = true; this.bones['fore' + i].add(w); }
    this.st = { yaw: null, ph: variant, sy: 1, crouch: 0, over: 0, tx: 0, tv: 0, tz: 0, tzv: 0, j: null, open: 0, wide: 1, foot: [0, 0] };
  }
  // a: giống hệt nhân vật cũ
  pose(a, dt) {
    const s = this.st, v = a.speed ?? 0, run = Math.min(1, v / 4), t = (a.t ?? 0) + this.variant * 0.7, vy = a.vy ?? 0, c = a.charge ?? 0, who = this.variant % 3, bo = this.bones;
    const ph = s.ph; s.ph += v * dt * mix(2.7, 1.95, run); const beat = Math.floor(s.ph / Math.PI); this.stepped = beat !== Math.floor(ph / Math.PI) && run > 0.35 && !a.air ? (beat % 2 ? 1 : -1) : 0;
    const br = Math.sin(t * 1.9) * 0.02, sway = Math.sin(t * 0.8) * 0.03;
    const stand = a.ready ? { arm: [-0.55, 0.2, -0.95], leg: [-0.62, 1.05], lean: 0.42 } : { arm: [0.04, 0.12, -0.2], leg: [-0.03, 0.06], lean: 0.02 };
    const arm = [], leg = []; let lean = mix(stand.lean + br, 0.26, run), twist = Math.sin(s.ph) * 0.22 * run, pitch = 0, roll = sway * (1 - run) * 0.4, head = 0, lift = Math.abs(Math.sin(s.ph)) * 0.05 * run, fast = 14, open = 0, wide = 1, spread = a.ready ? 0.17 : 0.06;
    for (const i of [0, 1]) {
      const p = s.ph + i * Math.PI, sn = Math.sin(p), sw = Math.max(0, Math.cos(p));
      arm[i] = [mix(stand.arm[0] + br, sn * 0.8 - 0.05, run), mix(stand.arm[1], 0.14, run), mix(stand.arm[2], -1.5, run)];
      leg[i] = [mix(stand.leg[0], -sn * 0.8 - 0.2, run), mix(stand.leg[1], 0.3 + sw * 1.35, run)];
    }
    const both = (x, z, e) => { arm[0] = [x, z, e]; arm[1] = [x, z, e]; }, legs = (r, l) => { leg[0] = r; leg[1] = l; };
    if (a.kneel) { legs([-1.35, 2.05], [0.2, 1.7]); both(-0.5, 0.3, -0.7); lean = 0.45; }
    if (a.air) { const up = lim(vy / 5, -1, 1); both(-1.9 - up * 0.7, 0.35 - up * 0.1, -0.5); legs([0.3 - up * 0.1, 0.8 + up * 0.35], [-0.2, 0.55 + up * 0.2]); lean = 0.02 - up * 0.1; spread = 0.08; }
    if (a.serve) { arm[1] = [-2.35, -0.22, -0.25]; lean = -0.04; head = -0.22; legs([0.2, 0.12], [-0.28, 0.25]); }
    if (c > 0 && (a.air || a.serve)) { // giương cung
      arm[0] = [-2.75 - c * 0.3, 0.55, -1.35 - c * 0.45]; if (!a.serve) { arm[1] = [-2.55, 0.1, -0.2]; legs([0.55, 1.55], [0.25, 1.25]); } lean = -0.16 - c * 0.18; twist = -0.35 - c * 0.3; head = -0.12; open = 0.25; wide = 1.1; fast = 20;
    } else if (c > 0) { both(-0.95 + c * 0.2, -0.29, -0.04); legs([-0.85 - c * 0.25, 1.45 + c * 0.35], [-0.85 - c * 0.25, 1.45 + c * 0.35]); lean = 0.42; twist = 0; open = 0.1; }
    if (a.set && !a.swing) { both(-2.55, 0.14, -1.0); head = -0.35; if (!a.air && run < 0.4) legs([-0.45, 0.85], [-0.45, 0.85]); lean *= 0.3; s.over = 0.35; }
    if (a.swing) {
      fast = 42; open = 0.55;
      if (a.air || a.serve) { arm[0] = [-0.95, -0.12, -0.12]; arm[1] = [0.35, 0.3, -0.9]; lean = 0.5; twist = 0.55; legs([-0.45, 0.5], [-0.15, 0.65]); }
      else if (s.over > 0) { both(-2.8, 0.12, -0.08); head = -0.35; legs([0, 0.05], [0, 0.05]); lean = -0.05; lift = 0.06; open = 0; }
      else { both(-1.6, -0.29, 0); legs([-0.15, 0.25], [-0.15, 0.25]); lean = -0.04; lift = 0.02; open = 0.1; }
    } else s.over = Math.max(0, s.over - dt);
    if (a.dive) { both(-2.8, 0.14, -0.05); legs([0.12, 0.2], [0, 0.5]); pitch = 1.4; lean = -0.14; twist = 0; head = -0.7; fast = 22; open = 0.6; wide = 1.25; }
    if (a.cheer) {
      const w = Math.sin(t * 9), j = Math.abs(Math.sin(t * 6)); open = 0.9; head = -0.12;
      if (who === 0) { both(-2.7 + w * 0.12, 0.32, -0.25); lift = j * 0.24; legs([-0.1 - j * 0.3, 0.5 * j], [-0.1 - j * 0.3, 0.5 * j]); lean = -0.08; }
      else if (who === 1) { arm[0] = [-2.4 + w * 0.4, 0.25, -1.1 + w * 0.6]; arm[1] = [-0.2, 0.5, -1.7]; legs([-0.25, 0.4], [0.1, 0.15]); lean = -0.05 + w * 0.05; lift = j * 0.05; }
      else { both(-2.2 + w * 0.2, 0.5, -1.2); roll = Math.sin(t * 6) * 0.08; twist = Math.sin(t * 6) * 0.25; legs([-0.25 + w * 0.12, 0.45], [-0.25 - w * 0.12, 0.45]); lean = 0; }
    } else if (a.clap) { const w = Math.sin(t * 13) * 0.17; both(-0.95, -0.2 + w, -1.0); open = 0.4; }
    if (a.sad) { head = 0.35; twist = 0; wide = 0.75; if (who === 0) { both(0.02, 0.08, -0.12); lean = 0.18; } else if (who === 1) { both(-2.35, 0.55, -2.2); lean = 0.06; head = 0.2; } else { both(-0.75, 0.05, -0.15); lean = 0.85; legs([-0.5, 0.65], [-0.5, 0.65]); } }
    s.crouch *= Math.exp(-dt * 8); if (!a.dive && !a.air) for (const l of leg) { l[0] -= s.crouch * 0.55; l[1] += s.crouch * 1.05; } if (!a.dive) lean += s.crouch * 0.22;
    const drop = a.dive ? 0.8 : a.air ? 0.02 : THIGH + SHIN - Math.max(...leg.map(([h, k]) => THIGH * Math.cos(h) * Math.cos(spread) + SHIN * Math.cos(h + k)));
    const eye = a.dive || a.sad ? [0, 0] : a.eye ?? [0, 0];
    const to = [...arm[0], ...arm[1], ...leg[0], ...leg[1], lean, twist, pitch, roll, head + eye[1] - lean * 0.75, lift - drop, lim(eye[0] - twist, -0.9, 0.9), spread];
    const k = 1 - Math.exp(-dt * fast), j = s.j ??= to.slice(); for (let i = 0; i < to.length; i++) j[i] += (to[i] - j[i]) * k;
    for (const i of [0, 1]) {
      const o = i * 3, q = 6 + i * 2, g = i ? 1 : -1, x = j[o], z = g * j[o + 1], e = j[o + 2], h = j[q], n = j[q + 1], hz = g * j[17], up = lim((-x - 1.4) / 1.3, 0, 1);
      bo['arm' + i].rotation.set(x, 0, z); bo['shH' + i].rotation.set(x / 2, 0, (z - g * ARM_A) / 2); for (const b of ['arm', 'shH']) bo[b + i].position.set(g * (SHO[0] - up * 0.028), SHO[1] - AT.chest[1] + up * 0.045, SHO[2] - AT.chest[2]);
      bo['fore' + i].rotation.x = e; bo['elH' + i].rotation.x = e / 2; bo['hand' + i].rotation.x = a.set || s.over > 0 ? -0.5 : 0;
      bo['thigh' + i].rotation.set(h, 0, hz); bo['hipH' + i].rotation.set(h / 2, 0, (hz - g * LEG_A) / 2); bo['shin' + i].rotation.set(n, 0, -hz * 0.6); bo['knH' + i].rotation.set(n / 2, 0, -hz * 0.3);
      const ft = a.air || a.dive ? 0.75 : lim(-(h + n + j[12]), -0.9, 0.5) + Math.max(0, h + n - 1) * 0.5; s.foot[i] += (ft - s.foot[i]) * k; bo['foot' + i].rotation.x = s.foot[i];
    }
    bo.pelvis.rotation.set(j[12] + j[10] * 0.25, -j[11] * 0.25, j[13]); bo.spine.rotation.set(j[10] * 0.35, j[11] * 0.45, -j[13] * 0.6); bo.chest.rotation.set(j[10] * 0.4, j[11] * 0.8, -j[13] * 0.4); bo.pelvis.position.y = 0.96 + j[15];
    for (const i of [0, 1]) for (const b of ['thigh', 'hipH']) bo[b + i].rotation.x -= j[10] * (b === 'thigh' ? 0.25 : 0.125); // hông nghiêng thì chân vẫn thẳng
    bo.neck.rotation.set(j[14] * 0.4, j[16] * 0.4, 0); bo.head.rotation.set(j[14] * 0.6, j[16] * 0.6, 0);
    const h = Math.min(dt, 0.04), goX = run * 0.4 + lim(-vy * 0.12, -0.4, 0.9) - j[10] * 0.5; let dy = 0;
    if (a.yaw !== undefined) { s.yaw ??= a.yaw; let d = (a.yaw - s.yaw) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; dy = d * (1 - Math.exp(-dt * 13)); s.yaw += dy; this.root.rotation.y = s.yaw; }
    s.tv += ((goX - s.tx) * 110 - s.tv * 9) * h; s.tx = lim(s.tx + s.tv * h, -0.35, 1.1); s.tzv += ((lim(dy * 6, -0.5, 0.5) - s.tz) * 110 - s.tzv * 9) * h; s.tz += s.tzv * h; bo.tail.rotation.set(s.tx, 0, s.tz);
    s.sy += (1 - s.sy) * (1 - Math.exp(-dt * 11)); this.in.scale.set(SIZE, SIZE * (1 + (s.sy - 1) * 0.15), SIZE);
    // mặt: há miệng, chớp mắt, liếc mắt
    s.open += (open - s.open) * Math.min(1, dt * 14); this.mats[0].userData.u.open.value = smooth(0.04, 0.2, s.open); bo.jaw.rotation.x = s.open * 0.26;
    const bl = ((a.t ?? 0) + this.variant * 1.3) % 3.7; s.wide += (wide - s.wide) * Math.min(1, dt * 12); const lid = bl < 0.16 ? Math.abs(bl / 0.08 - 1) : 1;
    for (const e of this.eyes) { e.up.rotation.x = -mix(-0.34, 0.37 * s.wide, lid); e.lo.rotation.x = 0.33; e.b.rotation.set(lim(eye[1] * 0.25, -0.2, 0.2), lim(eye[0] * 0.35, -0.35, 0.35), 0); }
  }
  dispose() { this.face.dispose(); for (const m of this.mats) m.dispose(); this.skeleton.dispose(); this.root.removeFromParent(); }
}
