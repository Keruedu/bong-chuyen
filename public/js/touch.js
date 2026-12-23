// Cần điều khiển ảo và nút bấm cho điện thoại, máy tính bảng
import { IN } from '/shared/sim.js';

const DIRS = [IN.R, IN.R | IN.F, IN.F, IN.F | IN.L, IN.L, IN.L | IN.B, IN.B, IN.B | IN.R];
export function setupTouch(root) {
  const stick = root.querySelector('#stick'), knob = root.querySelector('#knob'), pad = root.querySelector('#pad');
  let dir = 0, id = null, ox = 0, oy = 0, held = 0, taps = 0;
  const api = { active: matchMedia('(pointer: coarse)').matches, bits() { const b = dir | held | taps; taps = 0; return b; }, clear() { dir = held = taps = 0; } };
  addEventListener('touchstart', () => { if (!api.active) { api.active = true; api.onactive?.(); } }, { passive: true });
  pad.addEventListener('pointerdown', (e) => {
    if (id !== null) return;
    e.preventDefault(); id = e.pointerId; pad.setPointerCapture(id); ox = e.clientX; oy = e.clientY;
    stick.style.left = ox + 'px'; stick.style.top = oy + 'px'; stick.classList.add('on');
  });
  pad.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - ox, dy = e.clientY - oy, d = Math.hypot(dx, dy), k = Math.min(1, 46 / (d || 1));
    knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    dir = d < 13 ? 0 : DIRS[((Math.round(Math.atan2(-dy, dx) / (Math.PI / 4)) % 8) + 8) % 8];
  });
  const end = (e) => { if (e.pointerId !== id) return; id = null; dir = 0; knob.style.transform = ''; stick.classList.remove('on'); stick.style.left = stick.style.top = ''; };
  pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
  for (const b of root.querySelectorAll('[data-key]')) {
    const bit = IN[b.dataset.key], off = () => { held &= ~bit; b.classList.remove('on'); };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); held |= bit; taps |= bit; b.classList.add('on'); });
    b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off);
  }
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  return api;
}
