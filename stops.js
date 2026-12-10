// Tọa độ và lịch do gia đình chuẩn bị. Có thể sửa trực tiếp các giá trị tại đây.
const TRIP_DATE = "2026-12-25";
const MAP_CENTER = [34.6655, 135.4315];
const OFFLINE_MAP_BOUNDS = [[34.659479015, 135.421042573], [34.671520548, 135.441957427]];

const STOPS = [
  {
    id: 1, name: "Cổng chính USJ & Quả địa cầu", shortName: "Cổng USJ",
    time: "08:15 – 08:40", type: "non-express", lat: 34.6654, lng: 135.4343,
    gmapsQuery: "Universal Studios Japan Main Entrance",
    landmarks: "Qua cổng an ninh → chụp nhanh quả địa cầu → đi thẳng qua mái vòm Hollywood.",
    tips: "08:15–08:40 là giờ đến cổng. USJ công bố mở cửa lúc 09:00 ngày 25/12 và có thể cho vào sớm. Vừa qua cổng, mở ứng dụng USJ đặt suất Area Timed Entry miễn phí cho cả nhà vào Nintendo khung 18:30–19:30 nếu còn và xem giờ diễu hành."
  },
  {
    id: 2, name: "Universal Wonderland (Trò nhẹ cho bé)", shortName: "Wonderland",
    time: "08:45 – 10:15", type: "non-express", lat: 34.6673, lng: 135.4326,
    gmapsQuery: "Universal Wonderland Universal Studios Japan",
    landmarks: "Từ trục chính Hollywood rẽ phải ở ngã tư lớn đầu tiên → thấy cổng Snoopy & Hello Kitty.",
    tips: "Chơi The Flying Snoopy, Elmo’s Bubble Bubble (trong nhà ấm áp) và Hello Kitty’s Cupcake Dream. Nếu vào cổng lúc 09:00, ưu tiên trò bé thích nhất. Rời khu lúc 10:10 để đi bộ lên cổng Nintendo."
  },
  {
    id: 3, name: "SUPER NINTENDO WORLD (Mario Kart & Yoshi)", shortName: "Nintendo",
    time: "10:30 – 11:30", type: "express-timed", timedStart: "10:30", timedEnd: "11:30",
    lat: 34.6688, lng: 135.4309, gmapsQuery: "Super Nintendo World Universal Studios Japan",
    landmarks: "Từ Wonderland đi về phía Bắc theo bảng hiệu màu xanh lá → chui qua ống cống xanh khổng lồ.",
    tips: "Đứng chờ cổng lúc 10:20. Chơi Mario Kart (10:30–11:00) rồi Yoshi’s Adventure (11:00–11:30). Ở lại trong khu Nintendo để đi tiếp sang Donkey Kong Country."
  },
  {
    id: 4, name: "Donkey Kong Country (Mine Cart Madness)", shortName: "Donkey Kong",
    time: "11:30 – 12:00", type: "express-timed", timedStart: "11:30", timedEnd: "12:00",
    lat: 34.6693, lng: 135.4323, gmapsQuery: "Donkey Kong Country Universal Studios Japan",
    landmarks: "Từ khu Mario, gần cửa hàng 1UP Factory → đi qua đường hầm đá sang khu rừng Donkey Kong.",
    tips: "Vào làn Express đúng 11:30. Chơi xong, chụp ảnh và mua đồ lưu niệm Nintendo trước khi ra khỏi khu lúc 12:15."
  },
  {
    id: 5, name: "Harry Potter (Forbidden Journey, Ollivanders & Ăn trưa)", shortName: "Harry Potter",
    time: "12:20 – 13:35", type: "express-anytime", lat: 34.6675, lng: 135.4292,
    gmapsQuery: "The Wizarding World of Harry Potter Universal Studios Japan",
    landmarks: "Ra khỏi ống cống Nintendo → rẽ phải, đi qua rừng thông và đá tảng → tìm tàu lửa đỏ và mái nhà phủ tuyết.",
    tips: "Dùng Express chơi Forbidden Journey trước khi ăn để đỡ say. Xem chọn đũa ở Ollivanders rồi ăn tại Three Broomsticks và uống Butterbeer nóng. Bỏ qua Flight of the Hippogriff."
  },
  {
    id: 6, name: "WaterWorld (Phương án B)", shortName: "WaterWorld",
    time: "13:45 – 14:25", type: "non-express", lat: 34.6680, lng: 135.4315,
    gmapsQuery: "WaterWorld Universal Studios Japan",
    landmarks: "Ra khỏi rừng thông Harry Potter → đi thẳng chếch sang trái → tìm cổng sắt rỉ sét của WaterWorld.",
    tips: "Kiểm tra suất diễn trong ứng dụng USJ. Chọn ghế phía sau khu ghế xanh dương để tránh bị tạt nước lạnh."
  },
  {
    id: 7, name: "Amity Village — JAWS (Lựa chọn Express B)", shortName: "JAWS",
    time: "14:30", planTimes: { A: "16:15", B: "14:30" },
    type: "express-anytime", lat: 34.6669, lng: 135.4302,
    gmapsQuery: "JAWS Universal Studios Japan",
    landmarks: "Tìm mặt tiền dọc bờ hồ, cạnh WaterWorld và hướng về Jurassic Park → nhận ra mô hình cá mập treo ngược.",
    tips: "Dùng lựa chọn Express B theo vé. Nếu đi buổi chiều tối, có thể thấy lửa trên mặt hồ rõ hơn."
  },
  {
    id: 8, name: "Minion Park (Villain-Con & Minion Mayhem)", shortName: "Minion Park",
    time: "15:00 – 16:15", type: "express-timed", timedStart: "15:00", timedEnd: "15:30",
    lat: 34.6638, lng: 135.4306, gmapsQuery: "Minion Park Universal Studios Japan",
    landmarks: "Đi dọc bờ hồ → theo biển Minion Park → tìm cổng Minion màu vàng rực.",
    tips: "Vào làn Villain-Con Minion Blast lúc 15:10 trong khung vé 15:00–15:30. Sau đó dùng lựa chọn Express A cho Despicable Me: Minion Mayhem."
  },
  {
    id: 9, name: "New York — Canh diễu hành", shortName: "Diễu hành",
    time: "~13:30–14:30", type: "event", lat: 34.6643, lng: 135.4320,
    gmapsQuery: "Gramercy Park Universal Studios Japan",
    landmarks: "Từ Harry Potter, theo biển New York / Hollywood → tìm dãy nhà gạch đỏ và công viên Gramercy.",
    tips: "Giữ chỗ dọc trục New York gần Minion Park ngay sau bữa trưa. Nếu giờ chính thức sớm, rút ngắn bữa trưa. Xem xong qua Minion Park."
  },
  {
    id: 10, name: "Hollywood — Sing on Tour & Hoàn thuế", shortName: "Hollywood",
    time: "16:30 – 17:30", type: "event", lat: 34.6651, lng: 135.4328,
    gmapsQuery: "Sing on Tour Universal Studios Japan",
    landmarks: "Đi về phía cổng chính Hollywood → tìm rạp Illumination Theater và quầy Studio Gifts West.",
    tips: "Xem Sing on Tour để nghỉ chân trong rạp ấm. Mang hộ chiếu gốc và hỏi quầy Studio Gifts West về thủ tục hoàn thuế. Nếu xem suất Giáng sinh 17:30, chừa thời gian đi bộ ra Gramercy Park."
  }
];

// Lượt quay lại dùng chung ghim với lượt đầu và có trạng thái hoàn thành riêng.
const CHRISTMAS_VISIT = {
  key: "9:christmas", name: "Gramercy Park — Suất diễn Giáng sinh", shortName: "Giáng sinh",
  time: "~17:30", startsAt: "17:30",
  landmarks: "Từ Hollywood trở về khu phố New York có dãy nhà gạch đỏ → tìm sân khấu và cây thông ở Gramercy Park.",
  tips: "Light Up the Night diễn tại Gramercy Park. USJ công bố các suất dự kiến 17:30 và 19:30, có thể đổi theo ngày. Xác nhận giờ diễn trong ứng dụng USJ."
};

const NINTENDO_EVENING_VISIT = {
  key: "3:evening", name: "SUPER NINTENDO WORLD — Lượt tối", shortName: "Nintendo tối",
  type: "event", timedStart: "", timedEnd: "",
  landmarks: "Theo biển SUPER NINTENDO WORLD đến cổng hình ống cống xanh, nơi kiểm tra vé vào khu.",
  tips: "Mở vé vào khu đã lấy trong ứng dụng USJ. Đi đến cổng trước giờ lưu ở trên và dùng giờ trên vé chính thức."
};

const PLAN_ROUTES = {
  A: [1, 2, 3, 4, 5, 9, 8, 7, 10],
  B: [1, 2, 3, 4, 5, 6, 7, 8, 10]
};
