// Lựa chọn ngoại hình. Server dùng để kiểm tra dữ liệu, client dùng để vẽ.
export const SKINS = ['#ffd9b8', '#f0b98a', '#c98a5b', '#8a5a3a'];
export const HAIRS = ['Ngắn', 'Dài', 'Búi', 'Xoăn', 'Đầu đinh', 'Trọc'];
export const HAIR_COLORS = ['#2b2130', '#6b3e26', '#d99a2b', '#e4572e', '#7b5bd6', '#e9e4dc'];
export const FACES = ['Không', 'Kính cận', 'Kính râm', 'Má hồng'];
export const HATS = ['Không', 'Nón lá', 'Lưỡi trai', 'Băng đô'];
export const EMOJIS = ['😂', '🔥', '👏', '😱', '💀', '❤️'];
const SIZES = { skin: SKINS.length, hair: HAIRS.length, hairColor: HAIR_COLORS.length, face: FACES.length, hat: HATS.length };

export function cleanLook(l) {
  const out = {};
  for (const [k, n] of Object.entries(SIZES)) {
    const v = l && l[k];
    out[k] = Number.isInteger(v) && v >= 0 && v < n ? v : 0;
  }
  return out;
}
export function randomLook() {
  const out = {};
  for (const [k, n] of Object.entries(SIZES)) out[k] = Math.floor(Math.random() * n);
  return out;
}
