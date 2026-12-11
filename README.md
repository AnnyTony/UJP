# Giáng sinh ở USJ

PWA tiếng Việt v3.9.13 cho chuyến đi Universal Studios Japan ngày **25/12/2026**. Mọi tệp phục vụ trực tiếp từ thư mục gốc. [Mở bản GitHub Pages](https://annytony.github.io/UJP/)

## Triển khai qua HTTPS

- **GitHub Pages** — Mở repo UJP trong GitHub Desktop và chọn **Publish repository** bằng tài khoản của bạn. Repo công khai dùng được với GitHub Free. Trên GitHub, mở **Settings → Pages → Build and deployment**, chọn **Deploy from a branch**, nhánh **main** và thư mục **/(root)**, rồi **Save**. Mở URL GitHub Pages sau khi triển khai thành công và bật **Enforce HTTPS** nếu có tùy chọn. Tệp `.nojekyll` giữ nguyên định dạng tệp tĩnh. [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- **Vercel** — Chọn **Add New → Project**, nhập repo, đặt **Framework Preset** là **Other** và **Root Directory** là thư mục chứa `index.html`. Bật ghi đè cho **Build Command** rồi để trống. Giữ **Output Directory** mặc định để phục vụ thư mục gốc, sau đó chọn **Deploy** và mở địa chỉ HTTPS. [Vercel](https://vercel.com/docs/builds/configure-a-build)
- **Netlify** — Tạo một thư mục triển khai. Chép `index.html`, `styles.css`, `app.js`, `stops.js`, `walkways.js`, `live.js`, `schedule.js`, `manifest.json`, `sw.js` và các thư mục `icons/`, `map/`, `vendor/` vào đó. Đăng nhập, mở Netlify Drop, kéo thư mục vừa tạo vào trang rồi mở địa chỉ HTTPS Netlify cấp. [Netlify Drop](https://app.netlify.com/drop)

## Sử dụng trong công viên

1. Mở app khi có mạng và chờ thấy **Dùng được khi mất mạng**. Trên Android/Chrome, chọn **Cài trên thiết bị** hoặc dùng menu trình duyệt. Trong Safari, nút **Cài trên iPhone** mở hướng dẫn thêm UJP vào màn hình chính. Xem **v3.9.13** ở chân trang. Khi có nút **Đã tải bản mới**, bấm để tải lại sau khi đã lưu giờ đang nhập.
2. Vào **Chuẩn bị** để kiểm tra vé QR, bản in, pin dự phòng, điểm hẹn và lịch diễn. Chọn **A** để xem diễu hành, sau đó đi Minion → Hollywood → Gramercy → JAWS. Tự bấm **B** khi mưa hoặc diễu hành bị hủy. Tuyến B đi Hollywood xem show trong nhà trước Minion, sau đó ghé JAWS nếu mở và xem show Giáng sinh. Mỗi lượt ghé có số theo thứ tự tuyến và tiến độ riêng.
3. Mở **Chỉnh giờ vé và show** để nhập giờ diễn và giờ vé Nintendo tối theo giờ Nhật. Lịch API chỉ điền mặc định nếu có suất đúng ngày 25/12. Giờ nhập tay luôn được ưu tiên. Tự lấy vé Nintendo tối trong app USJ. Xem và đối chiếu lịch diễn 15–18/12. [Lịch công viên USJ](https://www.usj.co.jp/web/en/us/park-guide/schedule/park-hour2)
4. Bấm **Đã tới** để lưu giờ tới và giữ nguyên điểm đang đi. Bấm **Đã xong** để lưu giờ hoàn thành và tính lại lịch còn lại. **Đã qua** có bộ đếm riêng. Nếu giờ xong vượt qua khung Express, app nêu rõ vé nào đã hết hạn và cho giữ vé còn hạn. Hai nút nằm ở khung **Điểm tiếp theo** và trong chi tiết từng điểm, hiển thị giờ sẽ lưu. Đến ngày đi, app tự lấy giờ Nhật hiện tại. Trước ngày đi, app ưu tiên giờ giả lập nếu đã bật, sau đó dùng giờ dự kiến. Có thể chọn **Dùng giờ Nhật hiện tại** để thử ghi giờ thật. Mở chi tiết điểm để nhập hoặc sửa từng mốc. Ô chờ Express là tùy chọn.
5. Chạm hàng giờ chờ để xem chi tiết. Tick riêng từng trò hoặc bấm **Đã xong** để ghi cả chặng. Muốn sửa một tick, mở bộ lọc **Đã chơi**. Số **Express** là ước tính, số còn lại là hàng thường. Dải vé ở đáy hiện giờ mở hoặc thời gian còn lại để vào, kể cả khi đang xem bản đồ. App lấy dữ liệu ở tab đang mở, cách nhau ít nhất 5 phút, và ghi giờ lấy cho dữ liệu đã lưu. Khi mất mạng, app dùng ảnh nền USJ đóng gói sẵn. [ThemeParks.wiki](https://themeparks.wiki/) · [Chính sách ô bản đồ OSM](https://operations.osmfoundation.org/policies/tiles/)
6. Bấm **Dẫn đường** ở **Điểm tiếp theo**, trong chi tiết điểm dừng hoặc ở ghim trên bản đồ để xem chuỗi mốc, số phút và số mét. Khi GPS tắt, app vẽ trước từ điểm vừa xong hoặc cổng USJ. **Cập nhật từ GPS** đọc vị trí một lần. Khi bật theo dõi, **Đã tới nơi** xuất hiện sau hai lần đọc liên tiếp trong 25 m. Tiến độ được lưu bằng các nút **Đã tới** và **Đã xong**. Nếu đang ngoài công viên, app chỉ đường tới cổng bằng Google Maps. Sau khi mở bản đồ, bấm **Về lịch trình** để quay lại.
7. Mục **Ăn uống & WC gần đây** hiện thời gian đi bộ và món đặc trưng. Bấm **+ Thêm vào lịch** để tìm chỗ trống cho bữa ăn. Link **Xem menu USJ** mở trang chính thức của quán khi có mạng. WC và quán trong Nintendo chỉ dùng khi điểm xuất phát nằm trong khu. Danh sách và đường đi dùng được ngoại tuyến. Giờ mở từng quán và tình trạng WC tùy công viên trong ngày.
8. Tiến độ, ghi chú, checklist và giờ tự nhập được lưu riêng theo trình duyệt. Dùng **Đặt lại ngày mới** và xác nhận để đặt lại chúng. Khi đổi tài nguyên, tăng `VERSION` trong `sw.js` và cập nhật số hiển thị ở chân trang.

## Tính lại lịch

- Trong tab **Lịch trình**, mở **Tùy chỉnh nâng cao** để chỉnh giờ cổng, cứu hộ lịch hoặc bật đồng hồ giả lập. Thanh **08:00–22:00** cuộn ngang và mở thẻ khi chạm một mốc. Ô tìm nhanh mở trò, show hoặc nhảy tới điểm dừng tương ứng.
- Giờ dự kiến được tính từ vé, giờ mở cổng, chờ, thời lượng và lối đi bộ. Lịch dự kiến lần đầu được lưu để so giờ và tính lại khi đổi giờ tới cổng hoặc phương án. **Đặt lại ngày mới** xóa lịch dự kiến đã lưu và các điểm chèn thêm.
- Giờ chờ thay đổi đáng kể có thể cập nhật giờ dự kiến khi giữ được tuyến. Trò tạm dừng hoặc đề xuất đổi tuyến hiện **Áp dụng** và **Giữ nguyên**. Điểm đang tới được ưu tiên giữ ở đầu tuyến.
- Trong **Lịch trình → Trò muốn chơi**, chọn trò hoặc show để app xếp quanh các mốc vé và giờ diễn. Nếu bỏ chọn trò đã thuộc Wonderland, Harry Potter hoặc Hollywood, app rút ngắn chặng đó. Mục **Chưa xếp vừa** giải thích lý do và được tính lại khi cả nhà xong sớm hoặc bỏ một điểm. Mục **Đã chơi** tổng hợp chặng và trò thêm đã hoàn thành. Link chia sẻ mang theo cả lựa chọn đã lưu.
- **Lấp khoảng trống** xét cả lượt đi và quay lại, giữ trọn khung vé và giờ diễn cố định. Hộp gợi ý hiện giờ chèn trước khi lưu. Với trò ngoài tuyến, mở chi tiết và bấm **+ Thêm vào lịch** để tìm khoang sớm nhất đủ chỗ.
- Bản đồ và lịch dùng chung đồ thị lối đi bộ. Số phút và số mét hiện giữa các điểm dừng và trong bảng dẫn đường. Thời gian đi bộ tăng theo mức đông. Lịch tính riêng thời gian soi túi, thời lượng ở điểm dừng và chờ Express.
- Lịch giữ thứ tự gốc khi vẫn kịp cùng số mốc cố định. Với diễu hành, giờ giữ chỗ sớm hơn giờ bắt đầu 15 phút. Nếu còn thiếu tối đa 15 phút trước mốc kế tiếp, app có thể rút ngắn lượt Harry Potter, Minion Park hoặc Hollywood trong giới hạn của điểm đó. Thẻ lịch ghi giờ kết thúc ước tính, khung vé và lý do đổi thứ tự.
- Nếu dự kiến lỡ giờ giữ chỗ và còn lượt Harry Potter, chọn **Bỏ Ollivanders** để tính lại với 30 phút tham quan được cắt bớt. Có thể hoàn tác lựa chọn trong phần **Trò ngoài Express**. Lượt Harry Potter dự trù 65 phút tham quan và ăn trưa, cộng khoảng 15 phút chờ Express theo dữ liệu. Minion Park dự trù 55 phút cho hai trò và phần giới thiệu, cộng chờ Express.
- Màu của huy hiệu, biểu đồ và số phút trên ghim dựa vào hàng thường. Trò có Express hiện thêm ước tính cho làn Express. Màu nền ghim vẫn theo loại điểm.
- **Chia sẻ lịch** tạo link chứa phương án, giờ, các chặng đã xong hoặc bỏ qua và danh sách trò đã chơi tại thời điểm gửi. Mở link trên máy kia để nhập lịch. Ghi chú và checklist được lưu riêng trên từng máy. Tọa độ GPS chỉ được dùng trong phiên mở app.

## Giờ chờ và các mốc trong ngày

Đầu trang hiện ngày giờ Nhật và thời tiết hiện tại tại USJ. Khi mất mạng, thời tiết đã lưu có ghi giờ và ngày lấy mẫu. [Open-Meteo](https://open-meteo.com/)

Khung **Giờ chờ trong công viên** hiện giờ Nhật và tối đa ba mốc sắp tới, ưu tiên vé và suất diễn. Show có lịch công bố hiển thị số suất chưa bắt đầu và giờ suất kế. Suất cuối đã qua được gạch giờ. Màu của **Hàng thường** theo bốn ngưỡng dưới 30, 30–59, 60–99 và từ 100 phút. Ô màu tím là **Express (ước tính)**.

## Thống kê giờ chờ

GitHub Actions lấy mẫu mỗi 15 phút trong khung 08:00–21:59 giờ Nhật từ 11 đến 24/12. Lượt chạy không có quan sát mới giữ nguyên thời điểm cập nhật của dữ liệu đã công bố. Lỗi API hoặc lỗi ghi nhánh `stats-data` hiện là lần chạy thất bại trong Actions.

Mở tab **Thống kê** khi có mạng để lưu mẫu gần nhất cho lần xem ngoại tuyến. Bảng giữ các ngày đã lấy mẫu, đánh dấu khung giờ Nhật đang diễn ra và ghi rõ khi hôm nay chưa có mẫu. Tab đang mở tự kiểm tra mẫu mới mỗi 15 phút và khi sang ngày Nhật mới. Mặc định bảng hiện các trò Express và trò muốn chơi trong tuyến. Dùng **Xem tất cả trò** để mở rộng danh sách. Sau ít nhất 3 ngày có mẫu, thẻ **Đọc nhanh** bắt đầu so sánh khung giờ và gợi ý những trò vừa khoảng trống trong lịch.

**Kịch bản lễ** dùng P75, **Phổ biến** dùng trung vị có trọng số. **Dự báo hôm nay** dùng giờ chờ trực tiếp khi khung giờ hiện tại có mẫu tham chiếu. Nếu mất dữ liệu cần để dự báo, bảng ghi rõ đang hiển thị P75 và tự quay lại dự báo khi đủ dữ liệu. Số đậm là phút chờ hàng thường. Dòng Express có dấu ~ là số ước tính. Biểu tượng 🎫 đánh dấu khung vé của lịch nhà mình. Ngày 25/12, ưu tiên giờ chờ trực tiếp khi quyết định đi trò nào. [Dữ liệu tổng hợp của UJP](https://raw.githubusercontent.com/AnnyTony/UJP/stats-data/wait-history.json) · [ThemeParks.wiki](https://themeparks.wiki/)

## Ảnh banner

Ảnh “Super Nintendo World Mario and Luigi” do [Japanexperterna](https://www.japanexperterna.se/) chụp tại Universal Studios Japan và được thu nhỏ sang WebP. [Ảnh gốc](https://www.flickr.com/photos/japanexperterna/51564177481/) · [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/)

## Hiệu chỉnh tọa độ

Mở [chế độ hiệu chỉnh](https://annytony.github.io/UJP/?calibrate=1). Kéo ghim tới vị trí mong muốn và kiểm tra tuyến nét đứt di chuyển theo. Hai lượt ở cùng một điểm có ghim đặt cạnh nhau và cùng dùng tọa độ gốc. Chọn **Sao chép JSON của stops.js** rồi dán đè phần mảng `STOPS` trong `stops.js`. Giữ nguyên các hằng số khác. Lưu, tăng phiên bản cache và triển khai lại. Thay đổi khi kéo ghim tồn tại trong tab hiện tại cho đến khi lưu tệp.

Nền ngoại tuyến `map/usj.webp` được kết xuất ngày 10/12/2026 từ OpenFreeMap Liberty qua OpenMapTiles, dựa trên dữ liệu OpenStreetMap. Kết xuất giữ hướng Bắc ở trên và dùng hệ quy chiếu Web Mercator. Phạm vi ảnh nằm trong `OFFLINE_MAP_BOUNDS`. [OpenFreeMap](https://openfreemap.org/) · [OpenMapTiles](https://openmaptiles.org/) · [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)

Lối đi trong `walkways.js` và các tọa độ trong `stops.js` được đối chiếu với OpenStreetMap và bản đồ USJ. Jungle Beat Shakes là quầy số 34 trong hướng dẫn tháng 6, gần điểm chụp ảnh Donkey Kong. Vị trí ghim được căn theo sơ đồ và ảnh nền. [Bản đồ USJ](https://www.usj.co.jp/web/ja/jp/service-guide/parkmap) · [Sơ đồ WC](https://www.usj.co.jp/web/ja/jp/service-guide/barrier-free/barrierfree-restrooms) · [Sơ đồ quầy ăn Nintendo](https://www.usj.co.jp/contentdata/usj/ja/jp/files/documents/usj-pdf-group-event-schedule-20260603-event-guide.pdf#page=2)

Tuyến từ Donkey Kong đến Hogwarts đi qua cổng Nintendo cạnh WaterWorld và lối chính ở Amity. Điểm JAWS có nhánh riêng. Theo đồ thị, cổng ống Nintendo đến làng Hogsmeade khoảng 694 m. Từ Mine Cart Madness tới Forbidden Journey khoảng 910 m, gồm cả quãng đi trong hai khu. Bản đồ khách tham quan thể hiện hồ và dải cây giữa hai cửa khu. [Bản đồ USJ](https://www.usj.co.jp/web/ja/jp/service-guide/parkmap) · [OpenStreetMap khu Nintendo và Harry Potter](https://www.openstreetmap.org/#map=19/34.66705/135.43115) · [Hướng dẫn đi qua Amity](https://happyell.co.jp/world/supernintendoworld-root/#how-to-get-from-the-wizarding-world-of-harry-potter-to-super-nintendo-world)
