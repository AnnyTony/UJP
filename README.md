# Giáng sinh ở USJ

PWA tiếng Việt v3.12.1 cho chuyến đi Universal Studios Japan ngày **25/12/2026**. Mọi tệp phục vụ trực tiếp từ thư mục gốc. [Mở bản GitHub Pages](https://annytony.github.io/UJP/)

## Triển khai qua HTTPS

- **GitHub Pages** — Mở repo UJP trong GitHub Desktop và chọn **Publish repository** bằng tài khoản của bạn. Repo công khai dùng được với GitHub Free. Trên GitHub, mở **Settings → Pages → Build and deployment**, chọn **Deploy from a branch**, nhánh **main** và thư mục **/(root)**, rồi **Save**. Mở URL GitHub Pages sau khi triển khai thành công và bật **Enforce HTTPS** nếu có tùy chọn. Tệp `.nojekyll` giữ nguyên định dạng tệp tĩnh. [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- **Vercel** — Chọn **Add New → Project**, nhập repo, đặt **Framework Preset** là **Other** và **Root Directory** là thư mục chứa `index.html`. Bật ghi đè cho **Build Command** rồi để trống. Giữ **Output Directory** mặc định để phục vụ thư mục gốc, sau đó chọn **Deploy** và mở địa chỉ HTTPS. [Vercel](https://vercel.com/docs/builds/configure-a-build)
- **Netlify** — Tạo một thư mục triển khai. Chép `index.html`, `styles.css`, `app.js`, `stops.js`, `walkways.js`, `live.js`, `schedule.js`, `manifest.json`, `sw.js` và các thư mục `icons/`, `map/`, `vendor/` vào đó. Đăng nhập, mở Netlify Drop, kéo thư mục vừa tạo vào trang rồi mở địa chỉ HTTPS Netlify cấp. [Netlify Drop](https://app.netlify.com/drop)

## Sử dụng trong công viên

1. Mở app khi có mạng và chờ thấy **Dùng được khi mất mạng**. Trên Android/Chrome, chọn **Cài trên thiết bị** hoặc dùng menu trình duyệt. Trong Safari, nút **Cài trên iPhone** mở hướng dẫn thêm UJP vào màn hình chính. Xem **v3.12.1** ở chân trang. Khi có nút **Đã tải bản mới**, bấm để tải lại sau khi đã lưu giờ đang nhập.
2. Vào **Chuẩn bị** để kiểm tra vé QR, bản in, pin dự phòng, điểm hẹn và lịch diễn. Chọn **A** để xem diễu hành, sau đó đi Minion → Hollywood → Gramercy → JAWS. Tự bấm **B** khi mưa hoặc diễu hành bị hủy. Tuyến B dành chỗ cho một show ngắn ở Hollywood. Nếu xếp hàng và xem trọn suất sẽ muộn giờ rời khu, app gợi ý nghỉ chân trước khi tới Minion. Mỗi lượt ghé có số theo thứ tự tuyến và tiến độ riêng.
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
- **Lấp khoảng trống** chỉ gợi ý khi đủ thời gian đi tới, chờ, chơi và đi tiếp tới chặng kế, cộng 5 phút dự phòng trước giờ mở vé hoặc giờ giữ chỗ. Hộp tự cập nhật khi giờ chờ hay thời gian còn lại thay đổi và kiểm tra lần nữa trước khi chèn. Nếu không kịp chơi, app gợi ý nghỉ chân và chỉ đường tới WC hoặc quán nước khi đủ giờ. Với trò ngoài tuyến, mở chi tiết và bấm **+ Thêm vào lịch** để tìm khoang sớm nhất đủ chỗ.
- Bản đồ và lịch dùng chung đồ thị lối đi bộ. Số phút và số mét hiện giữa các điểm dừng và trong bảng dẫn đường. Thời gian đi bộ tăng theo mức đông. Lịch tính riêng thời gian soi túi, thời lượng ở điểm dừng và chờ Express.
- Lịch giữ thứ tự gốc khi vẫn kịp cùng số mốc cố định. Với diễu hành, giờ giữ chỗ sớm hơn giờ bắt đầu 15 phút. Nếu còn thiếu tối đa 15 phút trước mốc kế tiếp, app có thể rút ngắn lượt Harry Potter, Minion Park hoặc Hollywood trong giới hạn của điểm đó. Thẻ lịch ghi giờ kết thúc ước tính, khung vé và lý do đổi thứ tự.
- **Phương án A** dành 15–20 phút ăn nhanh sau Forbidden Journey. Ollivanders chuyển sang lượt tối ở Hogsmeade. **Phương án B** ghé Ollivanders buổi trưa và dự kiến rời Hollywood trước 14:50 để kịp vé Minion 15:00–15:30. Có thể bỏ Ollivanders trong chi tiết lượt ghé tương ứng để bớt 30 phút.
- Màu của huy hiệu, biểu đồ và số phút trên ghim dựa vào hàng thường. Trò có Express hiện thêm ước tính cho làn Express. Màu nền ghim vẫn theo loại điểm.
- **Chia sẻ lịch** tạo link chứa phương án, giờ, các chặng đã xong hoặc bỏ qua và danh sách trò đã chơi tại thời điểm gửi. Mở link trên máy kia để nhập lịch. Ghi chú và checklist được lưu riêng trên từng máy. Tọa độ GPS chỉ được dùng trong phiên mở app.

## Giờ chờ và các mốc trong ngày

Đầu trang hiện ngày giờ Nhật và thời tiết hiện tại tại USJ. Khi mất mạng, thời tiết đã lưu có ghi giờ và ngày lấy mẫu. [Open-Meteo](https://open-meteo.com/)

Khung **Giờ chờ trong công viên** hiện giờ Nhật và tối đa ba mốc sắp tới, ưu tiên vé và suất diễn. Show có lịch công bố hiển thị số suất chưa bắt đầu và giờ suất kế. Suất cuối đã qua được gạch giờ. Màu của **Hàng thường** theo bốn ngưỡng dưới 30, 30–59, 60–99 và từ 100 phút. Ô màu tím là **Express (ước tính)**.

## Thống kê giờ chờ

UJP tự tải và lưu mẫu khi mở ứng dụng có mạng. Bảng đánh dấu khung giờ Nhật đang diễn ra và ghi nguồn mẫu ở đầu tab. Ứng dụng đang mở tự kiểm tra mẫu mới mỗi 15 phút và khi sang ngày Nhật mới. Mặc định bảng xếp trò theo thứ tự tuyến. Dùng **Xem tất cả trò** để mở rộng danh sách. Thẻ **Đọc nhanh** so sánh bốn khung trên cùng nhóm trò ngoài vé có từ 3 ngày mẫu ở mỗi khung. Mỗi khoảng trống chỉ gợi ý tối đa một trò. Số phút đỡ chờ so với giờ cao điểm dùng hai số trên bảng từng giờ. Sau chặng cuối, gợi ý là tùy chọn và đã tính thời gian đi về cổng.

**Ngày thường** và **Ngày lễ đông** dùng mẫu đã thu. Bốn khung giờ Nhật cố định là Sáng 08:00–11:00, Trưa 11:00–14:00, Chiều 14:00–17:00 và Tối 17:00–22:00. Trong **Hôm nay**, ô **Bây giờ** dùng phút chờ trực tiếp, dòng **Các ngày trước thường** lấy mức lịch sử, và ô khung sau ghi `~` trước số dự đoán. Khi gợi ý chờ, app nêu cả khung sắp tới có dự đoán và khung có thời gian chờ ngắn nhất nếu hai khung khác nhau. Khi thiếu mẫu giờ hiện tại, dự đoán có thể dùng mẫu giờ gần nhất trong vòng 2 giờ. Viền 🎫 đánh dấu khung vé hoặc khung dự kiến dùng vé Express linh hoạt. Số Express là ước tính. [Dữ liệu tổng hợp của UJP](https://raw.githubusercontent.com/AnnyTony/UJP/stats-data/wait-history.json) · [ThemeParks.wiki](https://themeparks.wiki/)

Bộ thu lưu mẫu mỗi 15 phút trong khung 08:00–21:59 giờ Nhật từ 11 đến 24/12. Cloudflare kích hoạt GitHub Actions khi thiếu lượt. Lỗi API hoặc lỗi ghi nhánh `stats-data` hiện là lần chạy thất bại trong Actions.

### Thay đổi ở v3.12.1

- Bấm **Đã tới** ở **#3 Nintendo** để ghi giờ **Đã vào hàng** cho Mario Kart, Yoshi và Mine Cart ngay trong chi tiết điểm hoặc trên Lịch trình. Nếu đi thẳng tới **#4 Donkey Kong**, bấm **Đã tới** ở đó để ghi giờ Mine Cart. GPS trong khu cũng mở các nút. Khi đã xác nhận bằng tay, GPS yếu hoặc lệch vị trí vẫn ghi được giờ.
- Khi thiếu GPS và chưa xác nhận đang ở đâu, thẻ **Giờ phải rời chỗ** tính từ chặng chưa xong gần nhất trước giờ hẹn. Sau khi xong cổng, thẻ vẫn tính đường từ **#2 Wonderland** tới Nintendo. Dẫn đường trên bản đồ vẫn dùng vị trí đã biết.

### Thay đổi ở v3.12

- **Giờ phải rời chỗ** ở đầu Lịch trình tính thời gian đi bộ theo mức đông và thêm 3 phút đệm. Mốc đến là cổng Nintendo lúc 10:20, giữ chỗ diễu hành 13:45, Minion Park 15:00 và giữ chỗ Giáng sinh 17:15. Giờ giữ chỗ đi theo giờ diễn đã cập nhật. Nintendo chuyển mục tiêu sang 10:15 khi dùng B, Mario Kart chờ từ 150 phút hoặc Mine Cart từ 200 phút. Xanh khi còn hơn 20 phút, vàng từ 5 đến 20 phút, đỏ khi còn dưới 5 phút.
- **Vị trí** ưu tiên GPS trong công viên với sai số tối đa 100 m. Khi thiếu GPS, app dùng điểm đã tới, chặng vừa xong hoặc vị trí theo lịch để xem trước. Trước ngày đi, dùng **Dùng giờ Nhật hiện tại** hoặc giờ giả lập để thử cảnh báo theo phút.
- **Express** là khoảng ước tính từ hàng thường. Mức thấp bằng 14% giới hạn trong 10–25 phút, mức cao bằng 24% giới hạn trong 15–40 phút. Làm tròn từng đầu đến phút. Số phút tiết kiệm lấy hàng thường trừ mức chờ Express cao nhất. API không đo trực tiếp làn Express.
- **Nintendo** có phần tính riêng khi chờ lâu, giữ nguyên thời lượng lịch gốc và giờ ghi nhanh. App dự trù 5 phút qua cổng, tăng lên 8 hoặc 10 phút khi hàng thường dài nhất của ba trò chạm 150 hoặc 180 phút. Mỗi trò cộng thời gian chờ cao nhất và thời gian chơi 12, 8, 6 phút theo thứ tự Mario Kart, Yoshi, Mine Cart. Khi thiếu số, phần mô phỏng dùng mẫu hàng thường 155, 105, 170 phút từ dữ liệu đến sáng 17/12.
- **Mốc bỏ Yoshi** lùi từ 11:45, trừ 5 phút sang Donkey Kong, 8 phút chơi, mức chờ cao nhất của Yoshi và 2 phút đi trong khu. Gia đình tự quyết định. Khi trò tạm dừng, giữ QR và hỏi nhân viên.
- **Đã vào hàng** ở thẻ Nintendo và Donkey Kong ghi giờ bằng một chạm, độc lập với **Đã chơi** và **Đã xong**. Khi chưa ghi, app nhắc lúc 10:50 cho Mario Kart và 11:45 cho Mine Cart. Chạm cảnh báo để đến đúng thẻ.

### Thay đổi ở v3.11.7

- **Thống kê** hiển thị sai số trung bình của dự đoán cơ sở theo giờ trong cả ba chế độ. Số này mô tả mức lệch đã đo trên hàng thường. Sai số riêng của Express, từng trò hoặc từng chế độ có thể khác.
- Bộ thu ghi `backtest` từ 08:00 đến trước 22:00 giờ Nhật. Từ ngày mẫu thứ tư, mỗi trò và giờ cần ít nhất hai ngày trước có số hợp lệ. Bộ thu so trung vị có trọng số `wMedian` của những ngày trước với trung vị thật của giờ đó, bỏ giờ có DOWN và các lượt đóng cửa hoặc thiếu số. Hai phiên bản JAWS gộp trước khi tính. Sai số tuyệt đối trung bình được làm tròn đến phút, sau đó giao diện làm tròn lên bội số 5. Khi chưa có điểm kiểm chứng, dòng này ẩn.
- **Bản đồ** thêm một dòng dưới giờ vé, dùng chung số với kết luận của chế độ đang chọn. Trò ngoài vé gợi ý khung ít chờ. JAWS giữ lưu ý phải hỏi về Choice B, Hippogriff ghi rõ gia đình không chơi. Khi mất mạng, số từ bản đã lưu có nhãn riêng.

### Thay đổi ở v3.11.6

- Ô viền tím và kết luận lấy mẫu của giờ bắt đầu vé hoặc giờ dự kiến ghé theo phương án đang dùng. Vé 10:30 dùng mẫu 10:00–10:59. Các ô còn lại vẫn mô tả cả khung. Mỗi ô có nhãn cho biết mức thường thấy hay mức khi đông.
- **Ngày thường** dùng trung vị có trọng số của giờ đó. **Ngày lễ đông** dùng phân vị 75. **Hôm nay** giữ số trực tiếp ở ô Bây giờ và dùng dự báo theo giờ trong kết luận. Khi giờ đã qua hoặc thiếu dự báo, app ghi rõ nếu dùng mẫu cũ của cùng giờ. Thiếu cả mẫu giờ thì bỏ ước tính.
- **JAWS** chỉ ước tính thời gian chờ nếu dùng được Express. Cần hỏi nhân viên về Choice B cho Red Alert trước 18:00 hoặc trước khi xếp hàng nếu đi sớm hơn. **Hippogriff** có vé 13:50–14:20 nhưng gia đình không chơi. Cả hai đều không tính phút tiết kiệm.

### Thay đổi ở v3.11.5

- **Vé hẹn giờ** có một dấu 🎫 ở khung bắt đầu. Mario Kart 10:30–11:00, Yoshi 10:30–11:30, Mine Cart 11:30–12:00 và Villain-Con 15:00–15:30. **Vé linh hoạt** theo giờ dự kiến ghé Forbidden Journey, Minion Mayhem và JAWS của phương án đang chọn.
- **Phút tiết kiệm** lấy số hàng thường trong ô đánh dấu trừ ước tính Express, làm tròn 5 phút. App ước tính Express theo tỷ lệ đã ghi nhận khi đi, mặc định 20% hàng thường, giới hạn 10–25 phút. API chỉ cung cấp số hàng thường.
- **Trò ngoài vé** nêu cả các khung bằng nhau và so với khung đông nhất. ★ nghĩa là thấp hơn thường lệ rõ rệt với ít nhất 3 ngày mẫu. Đọc nhanh phân biệt mức từng giờ với mức cả khung và ghi số ngày tạm dừng trên tổng số ngày có quan sát, kể cả ngày chỉ ghi nhận tạm dừng.
- **Hôm nay** ngoài giờ mở cửa hiển thị mức thường thấy của các ngày đã thu. Khi công viên mở lại, bảng tự chuyển về dữ liệu hôm nay. Kiểm tra bằng `node --test tests/*.test.mjs`.

## Hiệu chỉnh tọa độ

Mở [chế độ hiệu chỉnh](https://annytony.github.io/UJP/?calibrate=1). Kéo ghim tới vị trí mong muốn và kiểm tra tuyến nét đứt di chuyển theo. Hai lượt ở cùng một điểm có ghim đặt cạnh nhau và cùng dùng tọa độ gốc. Chọn **Sao chép JSON của stops.js** rồi dán đè phần mảng `STOPS` trong `stops.js`. Giữ nguyên các hằng số khác. Lưu, tăng phiên bản cache và triển khai lại. Thay đổi khi kéo ghim tồn tại trong tab hiện tại cho đến khi lưu tệp.

Nền ngoại tuyến `map/usj.webp` được kết xuất ngày 10/12/2026 từ OpenFreeMap Liberty qua OpenMapTiles, dựa trên dữ liệu OpenStreetMap. Kết xuất giữ hướng Bắc ở trên và dùng hệ quy chiếu Web Mercator. Phạm vi ảnh nằm trong `OFFLINE_MAP_BOUNDS`. [OpenFreeMap](https://openfreemap.org/) · [OpenMapTiles](https://openmaptiles.org/) · [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)

Lối đi trong `walkways.js` và các tọa độ trong `stops.js` được đối chiếu với OpenStreetMap và bản đồ USJ. Jungle Beat Shakes là quầy số 34 trong hướng dẫn tháng 6, gần điểm chụp ảnh Donkey Kong. Vị trí ghim được căn theo sơ đồ và ảnh nền. [Bản đồ USJ](https://www.usj.co.jp/web/ja/jp/service-guide/parkmap) · [Sơ đồ WC](https://www.usj.co.jp/web/ja/jp/service-guide/barrier-free/barrierfree-restrooms) · [Sơ đồ quầy ăn Nintendo](https://www.usj.co.jp/contentdata/usj/ja/jp/files/documents/usj-pdf-group-event-schedule-20260603-event-guide.pdf#page=2)

Tuyến từ Donkey Kong đến Hogwarts đi qua cổng Nintendo cạnh WaterWorld và lối chính ở Amity. Điểm JAWS có nhánh riêng. Theo đồ thị, cổng ống Nintendo đến làng Hogsmeade khoảng 694 m. Từ Mine Cart Madness tới Forbidden Journey khoảng 910 m, gồm cả quãng đi trong hai khu. Bản đồ khách tham quan thể hiện hồ và dải cây giữa hai cửa khu. [Bản đồ USJ](https://www.usj.co.jp/web/ja/jp/service-guide/parkmap) · [OpenStreetMap khu Nintendo và Harry Potter](https://www.openstreetmap.org/#map=19/34.66705/135.43115) · [Hướng dẫn đi qua Amity](https://happyell.co.jp/world/supernintendoworld-root/#how-to-get-from-the-wizarding-world-of-harry-potter-to-super-nintendo-world)
