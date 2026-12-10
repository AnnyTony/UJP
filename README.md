# Giáng sinh ở USJ

PWA tiếng Việt v3.2 cho 2 người lớn và 1 trẻ em tại Universal Studios Japan ngày **25/12/2026**. Mọi tệp phục vụ trực tiếp từ thư mục gốc. [Mở bản GitHub Pages](https://annytony.github.io/UJP/)

## Triển khai qua HTTPS

- **GitHub Pages** — Mở repo UJP trong GitHub Desktop và chọn **Publish repository** bằng tài khoản của bạn. Repo công khai dùng được với GitHub Free. Trên GitHub, mở **Settings → Pages → Build and deployment**, chọn **Deploy from a branch**, nhánh **main** và thư mục **/(root)**, rồi **Save**. Mở URL GitHub Pages sau khi triển khai thành công và bật **Enforce HTTPS** nếu có tùy chọn. Tệp `.nojekyll` giữ nguyên định dạng tệp tĩnh. [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- **Vercel** — Chọn **Add New → Project**, nhập repo, đặt **Framework Preset** là **Other** và **Root Directory** là thư mục chứa `index.html`. Bật ghi đè cho **Build Command** rồi để trống. Giữ **Output Directory** mặc định để phục vụ thư mục gốc, sau đó chọn **Deploy** và mở địa chỉ HTTPS. [Vercel](https://vercel.com/docs/builds/configure-a-build)
- **Netlify** — Tạo một thư mục triển khai. Chép `index.html`, `styles.css`, `app.js`, `stops.js`, `live.js`, `schedule.js`, `manifest.json`, `sw.js` và các thư mục `icons/`, `map/`, `vendor/` vào đó. Đăng nhập, mở Netlify Drop, kéo thư mục vừa tạo vào trang rồi mở địa chỉ HTTPS Netlify cấp. [Netlify Drop](https://app.netlify.com/drop)

## Sử dụng trong công viên

1. Mở app khi có mạng và chờ **Đã lưu ngoại tuyến**. Trên Android/Chrome, chọn **Cài trên thiết bị** hoặc dùng menu trình duyệt. Trên iPhone/Safari, chọn **Chia sẻ → Thêm vào Màn hình chính**. Mở lại app khi có mạng và xem **v3.2** ở chân trang. Khi có nút **Đã tải bản mới**, bấm để tải lại sau khi đã lưu giờ đang nhập.
2. Vào **Chuẩn bị** để kiểm tra vé QR, bản in, pin dự phòng, điểm hẹn và lịch diễn. Chọn **A** để xem diễu hành, sau đó đi Minion → Hollywood → Gramercy → JAWS. Tự bấm **B** khi mưa hoặc diễu hành bị hủy. Tuyến B đi Hollywood xem show trong nhà trước Minion, sau đó ghé JAWS nếu mở và xem show Giáng sinh. Mỗi lượt ghé có số theo thứ tự tuyến và tiến độ riêng.
3. Mở **Giờ thực tế** để nhập giờ diễn và giờ vé Nintendo tối theo giờ Nhật. Lịch API chỉ điền mặc định nếu có suất đúng ngày 25/12. Giờ nhập tay luôn được ưu tiên. Tự lấy vé Nintendo tối trong app USJ. Xem và đối chiếu lịch diễn 15–18/12. [Lịch công viên USJ](https://www.usj.co.jp/web/en/us/park-guide/schedule/park-hour2)
4. Chạm ghim hoặc thẻ để xem mốc đi bộ, mức đông, suất tiếp theo và ghi chú. Chọn **Đã xong lúc…**, kiểm tra giờ Nhật điền sẵn và bấm **Lưu và tính lại**. Ô chờ Express là tùy chọn. **Bỏ qua điểm này** rút điểm khỏi tuyến, còn thẻ trong lịch trình dùng để khôi phục. Nút **Đóng** luôn ở đáy bảng. Có thể chạm nền hoặc vuốt xuống từ tay nắm.
5. Giờ chờ là số của hàng thường. App lấy dữ liệu ở tab đang mở, cách nhau ít nhất 5 phút, và gắn nhãn giờ lấy cho dữ liệu đã lưu. Khi mất mạng, app dùng ảnh nền USJ đóng gói sẵn. Ô bản đồ OSM trực tuyến theo cache HTTP của nhà cung cấp. [ThemeParks.wiki](https://themeparks.wiki/) · [Chính sách ô bản đồ OSM](https://operations.osmfoundation.org/policies/tiles/)
6. Tiến độ, ghi chú, checklist và giờ tự nhập được lưu riêng theo trình duyệt. Dùng **Đặt lại ngày mới** và xác nhận để đặt lại chúng. Khi đổi tài nguyên, tăng `VERSION` trong `sw.js` và cập nhật số hiển thị ở chân trang.

## Tính lại lịch

- Dùng **Tính lại lịch** để xem trước giờ JST và thử nghỉ 0, 15 hoặc 30 phút. App dùng GPS khi tín hiệu đủ tốt quanh USJ, hoặc lấy lượt hoàn thành gần nhất. **Quay về lịch gốc** trả về thứ tự và giờ gốc, đồng thời giữ tiến độ đã đánh dấu.
- Lịch thử giữ khung Express và suất diễn, sau đó chọn tuyến linh hoạt theo thời gian đi bộ và giờ chờ ước tính. Dự báo đi bộ tính 65 m/phút, cộng đường vòng quanh hồ và thêm thời gian khi đông. Cổng ở giờ cao điểm có khoảng 25 phút soi túi và ít nhất 10 phút tới Wonderland. Thời lượng chơi, giờ qua cổng và giờ chờ Express được ước tính riêng.
- Lịch giữ thứ tự gốc khi vẫn kịp cùng số mốc cố định. Nếu còn thiếu tối đa 15 phút trước mốc kế tiếp, app có thể rút ngắn lượt Harry Potter hoặc Hollywood. Thẻ lịch ghi rõ giờ xong dự kiến, khung vé và lý do khi đổi thứ tự.
- Màu của huy hiệu, biểu đồ và số phút trên ghim dựa vào hàng thường. Trò có Express hiện thêm ước tính cho làn Express. Màu nền ghim vẫn theo loại điểm.
- **Chia sẻ lịch** tạo link chứa phương án, giờ và các lượt đã xong hoặc bỏ qua. Mở link trên máy kia để nhập lịch. Dữ liệu ghi chú, checklist và tọa độ GPS được lưu riêng trên từng máy.

## Hiệu chỉnh tọa độ

Mở [chế độ hiệu chỉnh](https://annytony.github.io/UJP/?calibrate=1). Kéo ghim tới vị trí mong muốn và kiểm tra tuyến nét đứt di chuyển theo. Hai lượt ở cùng một điểm có ghim đặt cạnh nhau và cùng dùng tọa độ gốc. Chọn **Sao chép JSON của stops.js** rồi dán đè phần mảng `STOPS` trong `stops.js`. Giữ nguyên các hằng số khác. Lưu, tăng phiên bản cache và triển khai lại. Thay đổi khi kéo ghim tồn tại trong tab hiện tại cho đến khi lưu tệp.

Nền ngoại tuyến `map/usj.webp` được kết xuất ngày 10/12/2026 từ OpenFreeMap Liberty qua OpenMapTiles, dựa trên dữ liệu OpenStreetMap. Kết xuất giữ hướng Bắc ở trên và dùng hệ quy chiếu Web Mercator. Phạm vi ảnh nằm trong `OFFLINE_MAP_BOUNDS`. [OpenFreeMap](https://openfreemap.org/) · [OpenMapTiles](https://openmaptiles.org/) · [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
