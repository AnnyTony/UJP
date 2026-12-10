# Giáng sinh ở USJ

PWA tiếng Việt v3.0 cho 2 người lớn và 1 trẻ em tại Universal Studios Japan ngày **25/12/2026**. Mọi tệp phục vụ trực tiếp từ thư mục gốc. [Mở bản GitHub Pages](https://annytony.github.io/UJP/)

## Triển khai qua HTTPS

- **GitHub Pages** — Mở repo UJP trong GitHub Desktop và chọn **Publish repository** bằng tài khoản của bạn. Repo công khai dùng được với GitHub Free. Trên GitHub, mở **Settings → Pages → Build and deployment**, chọn **Deploy from a branch**, nhánh **main** và thư mục **/(root)**, rồi **Save**. Mở URL GitHub Pages sau khi triển khai thành công và bật **Enforce HTTPS** nếu có tùy chọn. Tệp `.nojekyll` giữ nguyên định dạng tệp tĩnh. [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- **Vercel** — Chọn **Add New → Project**, nhập repo, đặt **Framework Preset** là **Other** và **Root Directory** là thư mục chứa `index.html`. Bật ghi đè cho **Build Command** rồi để trống. Giữ **Output Directory** mặc định để phục vụ thư mục gốc, sau đó chọn **Deploy** và mở địa chỉ HTTPS. [Vercel](https://vercel.com/docs/builds/configure-a-build)
- **Netlify** — Tạo một thư mục triển khai. Chép `index.html`, `styles.css`, `app.js`, `stops.js`, `live.js`, `manifest.json`, `sw.js` và các thư mục `icons/`, `map/`, `vendor/` vào đó. Đăng nhập, mở Netlify Drop, kéo thư mục vừa tạo vào trang rồi mở địa chỉ HTTPS Netlify cấp. [Netlify Drop](https://app.netlify.com/drop)

## Sử dụng trong công viên

1. Mở app khi có mạng và chờ **Đã lưu ngoại tuyến**. Trên Android/Chrome, chọn **Cài trên thiết bị** hoặc dùng menu trình duyệt. Trên iPhone/Safari, chọn **Chia sẻ → Thêm vào Màn hình chính**. Mở bản đã cài một lần khi có mạng và xem **v3.0** ở chân trang. Nếu còn phiên bản cũ, đóng các tab UJP và thoát bản đã cài rồi mở lại khi có mạng.
2. Vào **Chuẩn bị** để kiểm tra vé QR, bản in, pin dự phòng, điểm hẹn và lịch diễn. Chọn **A** để xem diễu hành, sau đó đi Minion → Hollywood → Gramercy → JAWS. Tự bấm **B** khi mưa hoặc diễu hành bị hủy. Tuyến B đi Hollywood xem show trong nhà trước Minion, sau đó ghé JAWS nếu mở và xem show Giáng sinh. Mỗi lượt ghé có số theo thứ tự tuyến và tiến độ riêng.
3. Mở **Giờ thực tế** để nhập giờ diễn và giờ vé Nintendo tối theo giờ Nhật. Lịch API chỉ điền mặc định nếu có suất đúng ngày 25/12. Giờ nhập tay luôn được ưu tiên. Tự lấy vé Nintendo tối trong app USJ. Xem và đối chiếu lịch diễn 15–18/12. [Lịch công viên USJ](https://www.usj.co.jp/web/en/us/park-guide/schedule/park-hour2)
4. Chạm ghim hoặc thẻ lịch trình để xem mốc đi bộ, trạng thái trò, ghi chú và đánh dấu **Đã xong**. Nút Google Maps mở ghim tọa độ. Tuyến nét đứt nối các điểm theo lịch, còn mốc đi bộ nằm trong từng điểm dừng. GPS ước tính thời gian từ khoảng cách đường chim bay ở tốc độ 65 m/phút.
5. Giờ chờ là số của hàng thường. App lấy dữ liệu ở tab đang mở, cách nhau ít nhất 5 phút, và gắn nhãn giờ lấy cho dữ liệu đã lưu. Khi mất mạng, app dùng ảnh nền USJ đóng gói sẵn. Ô bản đồ OSM trực tuyến theo cache HTTP của nhà cung cấp. [ThemeParks.wiki](https://themeparks.wiki/) · [Chính sách ô bản đồ OSM](https://operations.osmfoundation.org/policies/tiles/)
6. Tiến độ, ghi chú, checklist và giờ tự nhập được lưu riêng theo trình duyệt. Dùng **Đặt lại ngày mới** và xác nhận để đặt lại chúng. Khi đổi tài nguyên, tăng `VERSION` trong `sw.js` và cập nhật số hiển thị ở chân trang.

## Hiệu chỉnh tọa độ

Mở [chế độ hiệu chỉnh](https://annytony.github.io/UJP/?calibrate=1). Kéo ghim tới vị trí mong muốn và kiểm tra tuyến nét đứt di chuyển theo. Hai lượt ở cùng một điểm có ghim đặt cạnh nhau và cùng dùng tọa độ gốc. Chọn **Sao chép JSON của stops.js** rồi dán đè phần mảng `STOPS` trong `stops.js`. Giữ nguyên các hằng số khác. Lưu, tăng phiên bản cache và triển khai lại. Thay đổi khi kéo ghim tồn tại trong tab hiện tại cho đến khi lưu tệp.

Nền ngoại tuyến `map/usj.webp` được kết xuất ngày 10/12/2026 từ OpenFreeMap Liberty qua OpenMapTiles, dựa trên dữ liệu OpenStreetMap. Kết xuất giữ hướng Bắc ở trên và dùng hệ quy chiếu Web Mercator. Phạm vi ảnh nằm trong `OFFLINE_MAP_BOUNDS`. [OpenFreeMap](https://openfreemap.org/) · [OpenMapTiles](https://openmaptiles.org/) · [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
