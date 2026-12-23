// Âm thanh tự tổng hợp, không cần file
let ac, out, noise, muted = localStorage.getItem('mute') === '1';
export const isMuted = () => muted;
export function toggleMute() { muted = !muted; localStorage.setItem('mute', muted ? '1' : '0'); if (out) out.gain.value = muted ? 0 : 0.5; return muted; }
export function unlock() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  ac = new AudioContext(); out = ac.createGain(); out.gain.value = muted ? 0 : 0.5;
  out.connect(ac.createDynamicsCompressor()).connect(ac.destination);
  noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
function tone(f0, f1, len, vol, type = 'sine', at = 0) {
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(out); o.start(t); o.stop(t + len);
}
function hiss(freq, len, vol, q = 1, attack = 0.002) {
  const t = ac.currentTime, n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  n.buffer = noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + len);
  n.connect(f).connect(g).connect(out); n.start(t, Math.random()); n.stop(t + len);
}
const whistle = (n) => { for (let i = 0; i < n; i++) { tone(2300, 2250, 0.16, 0.14, 'square', i * 0.2); tone(2380, 2330, 0.16, 0.1, 'square', i * 0.2); } };
const cheer = (len, vol) => { hiss(1100, len, vol, 0.6, 0.15); hiss(1900, len * 0.8, vol * 0.5, 0.9, 0.2); };
export function play(e) {
  if (!ac || ac.state !== 'running') return;
  switch (e.k) {
    case 'smash': tone(230, 45, 0.24, 1.1); hiss(1500, 0.13, 1.4, 0.7); tone(700, 110, 0.09, 0.5, 'triangle'); break;
    case 'block': tone(180, 60, 0.18, 0.9); hiss(700, 0.12, 0.9); break;
    case 'bump': case 'pass': case 'serve': tone(330, 150, 0.12, 0.55); hiss(900, 0.05, 0.4); break;
    case 'dig': tone(240, 420, 0.16, 0.6); break;
    case 'jump': tone(260, 520, 0.1, 0.12, 'triangle'); break;
    case 'dive': hiss(500, 0.25, 0.4, 0.8); break;
    case 'swing': hiss(2400, 0.09, 0.12, 1); break;
    case 'net': case 'wall': tone(140, 90, 0.1, 0.35); break;
    case 'point': whistle(1); tone(110, 45, 0.2, 0.7); cheer(1.3, 0.4); break;
    case 'over': whistle(3); cheer(3, 0.6); break;
    case 'beep': tone(e.last ? 880 : 520, e.last ? 880 : 520, 0.15, 0.25, 'triangle'); break;
  }
}
