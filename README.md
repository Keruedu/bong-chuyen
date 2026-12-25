# Bóng chuyền biển 3D

Game bóng chuyền 3D chơi qua trình duyệt, trên máy tính lẫn điện thoại. Tối đa 4 người một phòng, ai vào thêm là khán giả.

## Số người chơi
- **1 người:** bấm **Chơi một mình**, đấu với máy.
- **2 người:** trong phòng chọn **1 đấu 1**; hoặc ngồi cùng đội, chủ phòng bấm **Thêm máy** để hai người đấu hai máy.
- **3 đến 4 người:** **2 đấu 2**, thiếu người thì thêm máy.
- Máy có 3 mức Dễ, Vừa, Khó. Bạn vào sau mà hết ghế thì được thay chỗ máy.

## Đưa lên mạng (Render, miễn phí)
1. Tạo repository trống trên [GitHub](https://github.com/new), rồi đẩy thư mục này lên.
2. Đăng ký [Render](https://render.com), chọn **New > Web Service**, nối với repository vừa tạo.
3. Điền: Region **Singapore**, Build Command `npm ci --omit=dev`, Start Command `npm start`, gói **Free**. (Chọn **New > Blueprint** thì Render tự đọc từ `render.yaml`.)
4. Đợi chạy xong, Render cho một link `https://....onrender.com`. Gửi link đó cho mọi người.

Gói miễn phí ngủ sau 15 phút không ai chơi, người vào đầu tiên phải chờ khoảng 1 phút. Server ngủ hoặc cập nhật thì các phòng đang mở bị xóa. Mỗi người chơi hoặc xem tốn khoảng 8 KB/giây băng thông.

## Chạy trên máy
Cần Node.js 24: `npm install`, rồi `npm run local` và mở `http://localhost:3000`. Lệnh `npm start` cho cả mạng nội bộ vào được.

## Phím
| Máy tính | Điện thoại | Tác dụng |
|---|---|---|
| ← ↑ ↓ → (WASD) | Cần ảo bên trái | Chạy |
| Cách | Nhảy | Nhảy |
| C (J, chuột trái) | Đánh | Giữ để gồng, thả để đánh |
| X (L) | Chuyền | Chuyền bổng cho đồng đội, giữ sẵn cũng được. Chơi một mình thì tự tung cho mình đập |
| V (K, chuột phải) | Lao | Lao cứu bóng |

- Chạy tới vòng tròn trên cát. Bóng viền vàng là đánh được.
- Đánh dưới đất: không giữ hướng là hất lên sát lưới, giữ tới là đưa qua lưới. Lượt chạm thứ ba luôn tự qua lưới.
- Đang nhảy: đập. Trái/phải chọn góc, tới để đập sâu, V để cắm gần lưới.
- Đang nhảy gần lưới mà bấm nút chuyền là bỏ nhỏ: bóng rơi ngay sau lưới, trái/phải chọn góc. Giữ lùi rồi đánh cũng được.
- Chạy đà: chạy về phía lưới khoảng 2 m rồi nhảy thì bật cao hơn, đập mạnh hơn. Chạy ngang, chạy lùi thì không có đà.
- Nhảy sát lưới lúc đối phương đập là chắn bóng.
- Đội 2 người: một người chạm 2 lần liền là mất điểm. Chắn bóng không tính, chơi một mình thì được miễn.
- Phát bóng: giữ nút đánh, dùng phím hướng dời vòng tròn tới chỗ muốn bóng rơi, canh thanh lực rồi thả. Vòng to dần theo lực, bóng rơi ngẫu nhiên trong vòng đó. Vòng xanh là chắc, đỏ là dễ ra ngoài hoặc rúc lưới. Nhấn nhảy lúc đang gồng để nhảy phát, mạnh hơn mà cũng dễ hụt hơn.
- Phát bóng phải đứng sau vạch cuối sân, dẫm vạch là mất điểm. Nhảy từ sau vạch rồi đáp vào trong sân thì được.
- Máy yếu thì bấm **Đồ họa: Đẹp** ở góc phải để đổi sang **Nhẹ**.
- WASD bị bộ gõ tiếng Việt (Unikey) làm loạn thì tắt bộ gõ hoặc dùng phím mũi tên.

## Code
- `shared/sim.js`: luật và vật lý, dùng chung cho server và client. Tốc độ, độ khó chỉnh ở đầu file.
- `shared/think.js`: bộ não của máy, chỉnh độ khó ở đầu file.
- `start.js`: khởi động. `server.js`: phòng, đội, khán giả, rớt mạng (giữ chỗ 20 giây).
- `public/js/`: `world.js` cảnh, `models.js` nhân vật, `render.js` camera và hiệu ứng, `touch.js` cảm ứng, `main.js` mạng và giao diện.
- `npm test`: chạy test. `node tools/bot.js MÃPHÒNG 3`: cho bot vào phòng qua mạng để thử server.
- `ban-2d/`: bản 2D cũ, chạy riêng được (`npm install` trong đó).
