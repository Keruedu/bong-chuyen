// File khởi động: luôn chạy server, không phụ thuộc nó được gọi từ thư mục nào
import { startServer, lanIPs } from './server.js';

const local = process.argv.includes('--local'), port = Number(process.env.PORT) || 3000, host = local ? '127.0.0.1' : '0.0.0.0';
console.log(`Khởi động bằng Node ${process.version}, cổng ${port}...`);
try {
  await startServer({ port, host });
  console.log(`Bóng chuyền biển 3D đang chạy ở ${host}:${port}\n  Trên máy này:  http://localhost:${port}`);
  if (!local && !process.env.RENDER) for (const ip of lanIPs()) console.log(`  Cho cả team:   http://${ip}:${port}`);
} catch (e) {
  console.error(e.code === 'EADDRINUSE' ? `Cổng ${port} đang có chương trình khác dùng. Đặt biến PORT sang số khác rồi chạy lại.` : e);
  process.exit(1);
}
