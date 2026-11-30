# Hướng Dẫn Khắc Phục Lỗi Giáp Đen Trên Giá Để Giáp (Armor Stand)
> **Dành cho:** Fedora Linux & Legacy Launcher (Minecraft Fabric 26.3 / Shaders)

---

## 1. Bản Chất Vấn Đề (Vì Sao Không Nên Xóa Game Cài Lại?)
- **Hiện tượng:** Khi **bật bất kỳ Shader nào** (Complementary, BSL, MakeUp, Sildurs...), giáp trên giá để giáp bị tối đen như mực khi nhìn ở một số góc camera nghiêng nhất định. Khi **tắt shader** thì giáp hiển thị bình thường.
- **Tại sao không xóa game cài lại:**
  1. File game Minecraft gốc (`.jar`) được launcher kiểm tra mã băm SHA-1 trực tiếp từ Mojang nên **không thể bị lỗi file gốc**.
  2. Nếu xóa game và tải lại đúng danh sách Mod + Shader đó trên Fedora Linux, **lỗi sẽ xuất hiện lại 100%**.
  3. Lỗi xuất phát từ **xung đột giữa cơ chế raytracing của mod tối ưu/rendering với hệ thống ánh sáng của Iris Shaders trên OpenGL Mesa (Linux)**.

---

## 2. Quy Trình Cô Lập Lỗi Thần Tốc (30 Giây Trong Terminal Fedora)

Không cần mò mẫm hàng chục mod, hãy dùng Terminal để kiểm định tức thì:

### Bước 1: Tạo môi trường kiểm tra 3 mod tối thiểu
Mở Terminal trên Fedora Linux và chạy 3 lệnh sau:

```bash
# 1. Đổi tên thư mục mods hiện tại để sao lưu an toàn 100%
mv ~/.minecraft/mods ~/.minecraft/mods_backup

# 2. Tạo thư mục mods mới tinh
mkdir ~/.minecraft/mods

# 3. Chỉ copy đúng 3 mod nền tảng (Fabric API, Sodium, Iris) sang
cp ~/.minecraft/mods_backup/*fabric-api* ~/.minecraft/mods/
cp ~/.minecraft/mods_backup/*sodium* ~/.minecraft/mods/
cp ~/.minecraft/mods_backup/*iris* ~/.minecraft/mods/
```

### Bước 2: Vào game kiểm tra
1. Mở **Legacy Launcher** $\rightarrow$ Bấm **Vào Game**.
2. Tạo 1 thế giới mới (hoặc vào thế giới cũ), bật Shader lên.
3. Đặt 1 giá để giáp mặc đủ giáp và xoay camera quanh các góc nhìn:

---

### 👉 KẾT QUẢ KIỂM TRA

#### Kịch Bản A: Giáp hiển thị BÌNH THƯỜNG (Hết lỗi đen)
* **Kết luận:** Game, Shader và Driver Linux của bạn **hoàn toàn bình thường**. Lỗi 100% do **1 mod cụ thể** trong thư mục `mods_backup` gây ra xung đột với Iris!
* **Cách tìm mod thủ phạm trong 3 phút (Phương pháp 50/50):**
  1. Copy 1 nửa số mod từ `~/.minecraft/mods_backup` vào `~/.minecraft/mods`.
  2. Vào game kiểm tra:
     - Nếu **bị đen** $\rightarrow$ Mod lỗi nằm trong nửa này.
     - Nếu **không bị** $\rightarrow$ Mod lỗi nằm ở nửa còn lại trong `mods_backup`.
  3. Lặp lại chia đôi nửa bị lỗi 2–3 lần là chỉ mặt đặt tên được chính xác mod gây lỗi mà không tốn công sức.

---

#### Kịch Bản B: Vẫn bị đen dù CHỈ CÓ Sodium + Iris
* **Kết luận:** Lỗi không phải do mod phụ, mà do **bản build Iris trên 26.3** hoặc **Driver OpenGL Mesa trên Linux**.
* **Cách khắc phục:**
  1. **Khởi động Legacy Launcher với tham số Mesa OpenGL:**
     Mở terminal và khởi động launcher với biến môi trường sau:
     ```bash
     MESA_GL_VERSION_OVERRIDE=4.6 MESA_GLSL_VERSION_OVERRIDE=460 java -jar ~/.minecraft/launcher.jar
     ```
     *(hoặc thay đường dẫn file `.jar` launcher của bạn)*.
  2. **Thử chạy qua XWayland nếu Fedora dùng Wayland:**
     ```bash
     GDK_BACKEND=x11 java -jar ~/.minecraft/launcher.jar
     ```
  3. **Thử đổi sang bản build Iris/Sodium khác:**
     Tải bản build liền kề (mới hơn hoặc cũ hơn 1 bậc) của Iris trên Modrinth dành cho phiên bản 26.3.

---

## 3. Khắc Phục Xung Đột Trên Các Mod Thường Gặp (Giữ Nguyên Mod Vẫn Hết Lỗi)

Nếu bạn muốn giữ nguyên danh sách mod cũ để game mượt mà:

### 1. Mod `Entity Culling` (Vẫn giữ mod để mượt, chỉ bỏ qua Armor Stand)
* Nhấn **`F3 + C`** trong game (hoặc vào `Mod Menu` $\rightarrow$ `Entity Culling` $\rightarrow$ Cài đặt).
* Tìm mục **`Ignored Entities`** (hoặc **`Whitelist`**).
* Thêm:
  ```text
  minecraft:armor_stand
  ```
* Tìm mục **`Bounding Box Padding`** $\rightarrow$ tăng nhẹ lên `0.05` hoặc `0.1`.
* *Tác dụng:* Mod vẫn culling tối ưu cho quái vật, động vật để giữ FPS cao, nhưng không ngắt ánh sáng của giá để giáp.

### 2. Mod `ImmediatelyFast` (Tắt gom giáp)
* Mở file cấu hình `~/.minecraft/config/immediatelyfast.json` (hoặc qua Mod Menu):
* Đổi giá trị:
  ```json
  "fast_armor_rendering": false
  ```
* *Tác dụng:* Tránh lỗi tính sai ma trận góc nhìn khi dùng shader.

### 3. Mod `Debugify` (Tắt fix lỗi ánh sáng vanilla)
* Vào Mod Menu $\rightarrow$ `Debugify`.
* Tìm tính năng **`MC-188359`** $\rightarrow$ chuyển sang **`OFF`** (tính năng này của Debugify xung đột với Iris).

### 4. Kiểm tra vị trí đặt Armor Stand trong game
* Không đặt giá để giáp cắm vào phiến đá (slab), thảm (carpet) hoặc sát tường đặc.
* Hãy đặt ở sàn phẳng thoáng đãng để hitbox chân của giá không bị đọc mức sáng = 0 (Block Occlusion).

---

## 4. Lệnh Khôi Phục Lại Toàn Bộ Mod Cũ Ban Đầu

Sau khi test xong, nếu muốn đưa toàn bộ mod cũ trở lại vị trí ban đầu chỉ trong 1 giây:

```bash
rm -rf ~/.minecraft/mods
mv ~/.minecraft/mods_backup ~/.minecraft/mods
```

---
*Tài liệu được tạo tự động bởi Minecraft Resource Pack Studio.*
