# PackForge

Ứng dụng máy tính đa nền tảng giúp sắp xếp thứ tự ưu tiên, phát hiện và xử lý xung đột tài nguyên, xem trước mô hình 3d/2d, tải trực tiếp từ Modrinth và gộp nhiều Minecraft resource pack thành một gói tối ưu tốc độ nạp game.

---

## Tính năng chính

* **Quản lý thứ tự ưu tiên & Preset:** Kéo thả trực tiếp hoặc nhảy thứ tự nhanh (`#rank`), tự động cảnh báo pack bị đè 100% hoặc sai thứ tự tiện ích mở rộng (như Fresh Animations), lưu/chuyển nhanh nhiều bộ cấu hình preset và hỗ trợ kéo thả tệp `.zip` từ máy vào danh sách.
* **Phát hiện xung đột & So sánh trực quan:** Liệt kê toàn bộ tệp trùng lặp giữa các pack đang bật, xem đối chiếu song song hai bản ảnh `.png` và đẩy pack bạn thích lên trên chỉ với một cú nhấp chuột.
* **Kho tài nguyên hợp nhất & Xem trước 3d/2d:** Duyệt toàn bộ kết cấu khối, vật phẩm, thực thể, giao diện và âm thanh sau khi xếp chồng; xem trước 3d tương tác hoặc soi từng điểm ảnh 2d (zoom mượt `25%–800%`, kéo di chuyển).
* **Tải & cập nhật từ Modrinth:** Tìm kiếm resource pack trên Modrinth, xem trang mô tả chi tiết đầy đủ hình ảnh/phiên bản/nhật ký thay đổi ngay trong ứng dụng, tải thẳng vào thư mục `resourcepacks` và kiểm tra cập nhật hàng loạt bằng mã `sha1`.
* **Gộp & tăng tốc tải game (Bake pack):**
  * Tự động loại bỏ tệp trùng lặp theo thứ tự ưu tiên, dọn rác hệ thống, tệp nguồn thiết kế (`.psd`, `.bbmodel`, `.blend`, `.txt`, `.rpo`) và giữ nguyên điều kiện overlay của Polytone.
  * Thu gọn toàn bộ tệp `json` / `jem` / `jpm` / `mcmeta`, làm sạch metadata thừa trong ảnh `png` không làm giảm chất lượng.
  * Ghi tệp `.zip` tối ưu (lưu trực tiếp luồng ảnh/âm thanh ở mức `0` để Java bỏ qua bước giải nén `zlib`) hoặc xuất thẳng ra **thư mục giải nén** để game nạp song song nhanh nhất.
  * Tự động nhận diện bản đồ `pbr` (`_n.png`, `_s.png`), giới hạn độ phân giải ảnh và lọc ngôn ngữ trong mục **Tùy chọn nâng cao**.

---

## Tải về, cài đặt và mức tiêu thụ tài nguyên

### Cách 1: Tải bản cài đặt sẵn (GitHub Releases)
Tải tệp cài đặt tương ứng với hệ điều hành từ mục **Releases** trên GitHub:

* **Windows:** Tải tệp `PackForge Setup ...exe` (chạy cài đặt) hoặc bản `portable` `.exe` (mở chạy thẳng không cần cài).
* **Linux (Fedora, Ubuntu, Arch...):**
  * Bản `.AppImage`: Cấp quyền thực thi (`chmod +x PackForge-*.AppImage`) rồi nhấp đúp hoặc chạy `./PackForge-*.AppImage`.
  * Bản `.tar.gz`: Giải nén (`tar -xzf PackForge-*.tar.gz`) và chạy tệp thực thi bên trong.
* **macOS:** Tải `.dmg` $\rightarrow$ kéo `PackForge.app` vào `Applications`.
  > **Lưu ý cho người dùng macOS:** Vì bản phát hành cộng đồng chưa ký chứng chỉ Apple Developer trả phí, lần mở đầu tiên macOS Gatekeeper có thể cảnh báo ứng dụng chưa xác minh. Hãy nhấp chuột phải vào `PackForge.app` $\rightarrow$ chọn **Open** (hoặc chạy `xattr -cr /Applications/PackForge.app` trong Terminal).

### Tài nguyên chiếm dụng dự kiến
* **Dung lượng tải về:** ~`100 – 115 mb`.
* **Dung lượng ổ đĩa sau khi cài / giải nén:** ~`250 – 330 mb` (bao gồm nhân Electron và thư viện đồ họa WebGL).
* **Bộ nhớ ram khi hoạt động:** ~`150 – 300 mb` ở chế độ thông thường; có thể tăng tạm lên `400 – 700 mb` trong vài giây khi đang gộp nhiều pack lớn rồi tự giải phóng.
* **Cpu / gpu:** Gần như `0–1%` khi đứng yên (khung 3d tự động tạm dừng render khi không tương tác).

### Cách 2: Chạy từ mã nguồn (Nhà phát triển)
Yêu cầu cài sẵn Node.js `>= 18`.

```bash
git clone https://github.com/QNA231/Minecraft-Resource-Pack.git
cd Minecraft-Resource-Pack
npm install
npm run build
npm start
```

---

## Báo lỗi & Đóng góp

* **Báo lỗi hoặc góp ý tính năng:** Bấm biểu tượng con bọ trên thanh điều hướng của ứng dụng hoặc mở mục [GitHub Issues](https://github.com/QNA231/Minecraft-Resource-Pack/issues) và chọn mẫu báo lỗi có sẵn.
* **Đóng góp mã nguồn:** Người dùng ngoài không thể đẩy code trực tiếp lên nhánh chính; vui lòng **Fork** kho lưu trữ, chỉnh sửa và gửi **Pull Request** để được xem xét và gộp vào bản chính thức.

---

## Bản quyền & Tuyên bố miễn trừ

* **Giấy phép phần mềm:** Mã nguồn PackForge được phát hành theo giấy phép [MIT](LICENSE).
* **Tuyên bố miễn trừ Minecraft:** PackForge là công cụ mã nguồn mở độc lập, **không phải** sản phẩm chính thức của Mojang hay Microsoft và không liên kết với Mojang/Microsoft.
* **Tài nguyên Modrinth & Tác giả Resource Pack:** Ứng dụng kết nối tới api công khai chính thức của Modrinth để hiển thị thông tin gốc và tải trực tiếp về máy người dùng. Vui lòng tôn trọng bản quyền của từng tác giả resource pack — **không** sử dụng tính năng gộp pack để phân phối lại hoặc bán công khai tài nguyên của người khác khi chưa có sự cho phép.
