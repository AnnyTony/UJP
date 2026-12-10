# Giáng sinh ở USJ

PWA tiếng Việt cho 2 người lớn và 1 trẻ em tại Universal Studios Japan ngày **25/12/2026**. Mọi tệp phục vụ trực tiếp từ thư mục gốc. App dùng đường dẫn tương đối để chạy được cả trên tên miền riêng và trong thư mục của GitHub Pages.

## Triển khai qua HTTPS

- **GitHub Pages** — Mở repo UJP trong GitHub Desktop và chọn **Publish repository** bằng tài khoản của bạn. Repo công khai dùng được với GitHub Free. Trên GitHub, mở **Settings → Pages → Build and deployment**, chọn **Deploy from a branch**, nhánh **main** và thư mục **/(root)**, rồi **Save**. Mở URL GitHub Pages sau khi triển khai thành công và bật **Enforce HTTPS** nếu có tùy chọn. Tệp `.nojekyll` giữ nguyên định dạng tệp tĩnh. [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- **Vercel** — Chọn **Add New → Project**, nhập repo, đặt **Framework Preset** là **Other** và **Root Directory** là thư mục chứa `index.html`. Bật ghi đè cho **Build Command** rồi để trống. Giữ **Output Directory** mặc định để phục vụ thư mục gốc, sau đó chọn **Deploy** và mở địa chỉ HTTPS. [Vercel](https://vercel.com/docs/builds/configure-a-build)
- **Netlify** — Tạo một thư mục triển khai. Chép `index.html`, `styles.css`, `app.js`, `stops.js`, `manifest.json`, `sw.js` và các thư mục `icons/`, `map/`, `vendor/` vào đó. Đăng nhập, mở Netlify Drop, kéo thư mục vừa tạo vào trang rồi mở địa chỉ HTTPS Netlify cấp. [Netlify Drop](https://app.netlify.com/drop)

## Sử dụng trong công viên

1. Mở app một lần khi có mạng. Chờ thấy **Đã lưu ngoại tuyến**. Trên Android/Chrome, chọn **Cài trên thiết bị** hoặc dùng menu trình duyệt. Trên iPhone/Safari, chọn **Chia sẻ → Thêm vào MH chính**. Mở bản đã cài một lần khi có mạng trước chuyến đi.
2. Chọn **A** để xem diễu hành rồi đến Minion Park và JAWS, hoặc **B** để xem WaterWorld và chơi JAWS trước Minion Park. Hai phương án cùng có suất Giáng sinh ở Gramercy Park. Diễu hành và suất tối dùng chung ghim số 9, với tiến độ riêng từng lượt.
3. Mở **Giờ thực tế**. Giờ diễu hành đã nhập cập nhật phương án A. Giờ Nintendo buổi tối thêm lượt ghé ở ghim số 3 với tiến độ riêng. App dùng giờ Nhật cho đồng hồ và đếm ngược tới vé Express ngày 25/12. Đối chiếu các khung Express với vé và [lịch công viên USJ](https://www.usj.co.jp/web/en/us/park-guide/schedule/park-hour2).
4. Chạm ghim hoặc thẻ lịch trình để xem mốc đi bộ, lưu ghi chú và đánh dấu **Đã xong**. Bật GPS khi cần, dùng nút ghim cạnh GPS để về vị trí hiện tại và tắt GPS khi xếp hàng. Khoảng cách là đường chim bay, với thời gian ước tính ở tốc độ 65 m/phút. Tuyến nét đứt nối các điểm theo thứ tự, còn chỉ dẫn đi bộ nằm trong từng điểm dừng.
5. Khi mất mạng, app dùng nền USJ được đóng gói sẵn cho khu công viên cùng với ghim, tuyến, lịch, ghi chú và Leaflet 1.9.4 dự phòng. Khi có mạng, lớp OSM trực tuyến dùng bộ nhớ đệm HTTP theo chính sách nhà cung cấp. Nút mở Google Maps ngoại tuyến vẫn hiện và chỉ đường trực tuyến cần kết nối hoặc bản đồ phù hợp đã tải trong Google Maps. [Chính sách ô bản đồ OSM](https://operations.osmfoundation.org/policies/tiles/)
6. Tiến độ, ghi chú và giờ tùy chỉnh được lưu riêng theo trình duyệt. Dùng **Đặt lại ngày mới** và xác nhận để xóa chúng. Khi cập nhật tệp phục vụ, tăng `VERSION` trong `sw.js` rồi đóng và mở lại các tab cũ để bản mới có thể thay cache.

## Hiệu chỉnh tọa độ

Thêm `?calibrate=1` sau URL trang, chẳng hạn `https://example.com/ujp/?calibrate=1`. Kéo ghim tới vị trí mong muốn và kiểm tra tuyến nét đứt di chuyển theo. Chọn **Sao chép JSON của stops.js** rồi dán đè phần mảng `STOPS` trong `stops.js`. Giữ nguyên các hằng số khác. Lưu, tăng phiên bản cache và triển khai lại. Thay đổi khi kéo ghim chỉ tồn tại trong tab hiện tại cho đến khi lưu tệp.

Nền ngoại tuyến `map/usj.webp` được kết xuất ngày 10/12/2026 từ OpenFreeMap Liberty qua OpenMapTiles, dựa trên dữ liệu OpenStreetMap. Kết xuất giữ hướng Bắc ở trên và dùng hệ quy chiếu Web Mercator. Phạm vi ảnh nằm trong `OFFLINE_MAP_BOUNDS`. [OpenFreeMap](https://openfreemap.org/) · [OpenMapTiles](https://openmaptiles.org/) · [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
