# Minecraft Resource Pack Studio (Desktop App)

Ứng dụng Desktop chuyên biệt cho Minecraft (tối ưu hệ sinh thái **Fabric + EMF/ETF + Fresh Animations**) giúp:
* **Sắp xếp thứ tự ưu tiên (Priority Stack):** Kéo thả trực quan, tự động cảnh báo nếu đặt sai thứ tự tiện ích mở rộng của Fresh Animations (`FA+`).
* **Phát hiện xung đột (Conflict Inspector):** Liệt kê chi tiết từng file bị ghi đè giữa hơn 50+ gói pack.
* **Xem trước 3D WebGL (Three.js):** Xoay 360 độ, zoom các khối (Grass block, Torch 3D, Chest, Kiếm kim cương...) với texture thực tế từ pack đang chọn.
* **Kho tài nguyên hợp nhất (Texture & Audio Browser):** Tìm kiếm và nghe thử âm thanh (`.ogg`), xem texture tức thì.
* **Gộp Pack 1-Click (Pack Baker/Merger):** Tự động gộp tất cả các pack được kích hoạt theo nguyên tắc ưu tiên cao nhất, deep-merge file ngôn ngữ (`.json`), xuất ra 1 file ZIP duy nhất sẵn sàng nạp thẳng vào Minecraft với tốc độ siêu nhanh.

---

## Khởi Chạy Ứng Dụng

### Cách 1: Chạy nhanh bằng file Batch
Nhấp đúp chuột vào file **`start-app.bat`** trong thư mục này:
```
C:\Users\anhqu\.gemini\antigravity\scratch\minecraft-pack-studio\start-app.bat
```

### Cách 2: Chạy từ Terminal / PowerShell
```powershell
cd "C:\Users\anhqu\.gemini\antigravity\scratch\minecraft-pack-studio"
npx electron .
```

---

## Cấu Trúc Dự Án
* `electron/main.cjs`: Lõi I/O Node.js xử lý quét file ZIP, đọc texture nhanh, giải nén và đóng gói pack custom.
* `electron/preload.cjs`: IPC bridge an toàn giữa Electron và giao diện web.
* `src/components/PackList.jsx`: Quản lý danh sách pack, kéo thả thay đổi thứ tự ưu tiên, cảnh báo Fresh Animations.
* `src/components/ConflictMatrix.jsx`: Bảng phân tích chi tiết các file trùng lặp và xác định pack thắng thế.
* `src/components/Viewer3D.jsx`: Trình render 3D Three.js cho phép xoay 360 độ các khối và vũ khí Minecraft.
* `src/components/TextureBrowser.jsx`: Duyệt kho texture và nghe thử âm thanh từ các pack.
* `src/components/BakeModal.jsx`: Hộp thoại thiết lập thông số xuất file ZIP tổng hợp.
