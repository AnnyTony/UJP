// Tọa độ của mỗi địa điểm được dùng chung cho mọi lượt ghé, kể cả lượt tối.
const TRIP_DATE = "2026-12-25";
const MAP_CENTER = [34.6655, 135.4315];
const OFFLINE_MAP_BOUNDS = [[34.659479015, 135.421042573], [34.671520548, 135.441957427]];
const INDOOR_SHOWS = ["sing", "george", "monsters"];
const TAX_FREE = "Từ 01/11/2026, tại cửa hàng đưa hộ chiếu để ghi nhận giao dịch đủ điều kiện, trả giá đã gồm thuế và giữ hóa đơn. Ngày về 31/12 tại Kansai, xác nhận hàng với hải quan trước khi gửi hành lý. Cửa hàng hoặc đơn vị hoàn thuế xử lý khoản hoàn sau xác nhận.";

const STOPS = [
  {
    id: 1, name: "Cổng chính USJ & Quả địa cầu", shortName: "Cổng USJ",
    time: "08:00–08:15", type: "non-express", lat: 34.6654, lng: 135.4343,
    landmarks: "Qua khu soi túi → tới quả địa cầu → theo cổng vào và mái vòm Hollywood.",
    tips: "USJ công bố mở cửa 09:00 ngày 25/12 và có thể cho vào sớm. Khi vào cổng, tự lấy suất Nintendo tối cho cả nhà trong app USJ và xem lịch diễn.",
    tipTemplate: "Rời khách sạn ở Namba khoảng {hotelLeave}. Tới cổng {gateArrival} để xếp hàng soi túi."
  },
  {
    id: 2, name: "Universal Wonderland (Trò nhẹ cho bé)", shortName: "Wonderland",
    time: "08:45–10:10", type: "non-express", lat: 34.6673, lng: 135.4326,
    activities: ["snoopy", "bubble", "cupcake", "playland"],
    landmarks: "Từ trục Hollywood theo biển Wonderland → tìm cổng Snoopy & Hello Kitty.",
    tips: "Chọn 2–3 trò nhẹ nếu kịp. Ưu tiên Bubble Bubble và Imagination Playland để tránh gió lạnh.",
    tipTemplate: "Rời Wonderland khoảng {departure}. Khung vé Nintendo bắt đầu lúc {nintendoOpen}."
  },
  {
    id: 3, name: "SUPER NINTENDO WORLD (Mario Kart & Yoshi)", shortName: "Nintendo",
    time: "10:30–11:30", type: "express-timed", timedStart: "10:30", timedEnd: "11:30",
    lat: 34.6686, lng: 135.4301, activities: ["mario", "yoshi"],
    landmarks: "Từ Wonderland theo bảng SUPER NINTENDO WORLD → cổng hình ống cống xanh.",
    tips: "Chơi Mario Kart rồi Yoshi’s Adventure. Ở lại trong khu để đi tiếp sang Donkey Kong Country.",
    tipTemplate: "Dự kiến vào khoảng {start} và xong khoảng {departure}."
  },
  {
    id: 4, name: "Donkey Kong Country (Mine Cart Madness)", shortName: "Donkey Kong",
    time: "11:30–12:00", type: "express-timed", timedStart: "11:30", timedEnd: "12:00",
    lat: 34.6693, lng: 135.4323, activities: ["mine"],
    landmarks: "Từ khu Mario, gần cửa hàng 1UP Factory → qua đường hầm đá sang khu Donkey Kong.",
    tips: "Mine Cart Madness là tàu lượn gia đình có đoạn lao dốc và cua gắt. Ai dễ chóng mặt có thể chờ ở khu Donkey Kong. Dời mua quà Nintendo sang lượt tối hoặc rút bớt Ollivanders nếu muốn mua ngay.",
    tipTemplate: "Dự kiến xong lúc {departure}. Dùng khung vé ở đầu bảng để canh giờ vào."
  },
  {
    id: 5, name: "Harry Potter (Forbidden Journey, Ollivanders & Ăn trưa)", shortName: "Harry Potter",
    time: "12:20–13:40", type: "express-anytime", lat: 34.6675, lng: 135.4292,
    activities: ["forbidden", "ollivanders", "hippogriff"],
    landmarks: "Ra khỏi Nintendo theo biển Amity Village và Harry Potter → qua rừng thông → tìm tàu lửa đỏ.",
    dwellMinutes: 75, minDwell: 50,
    tips: "Chơi Forbidden Journey trước khi ăn. Ghế mô phỏng chuyển động mạnh, ai dễ say có thể chờ. Ăn tại Three Broomsticks và ngồi nghỉ nếu kịp. Nếu trễ, ghé cửa hàng đũa thay suất Ollivanders. Bỏ Flight of the Hippogriff theo quyết định gia đình.",
    tipTemplate: "Rời Harry Potter khoảng {departure}. {paradeAdvice}",
    planOverrides: {
      B: { tipTemplate: "Rời Harry Potter khoảng {departure} để theo tuyến trong nhà." }
    }
  },
  {
    id: 7, name: "Amity Village — JAWS (Choice B)", shortName: "JAWS",
    time: "18:10–18:40", type: "express-anytime", lat: 34.6662, lng: 135.4317,
    activities: ["jaws"],
    landmarks: "Theo lối ven hồ tới Amity Village → tìm mô hình cá mập treo gần lối vào JAWS.",
    tips: "Dùng Choice B theo vé. Hiệu ứng lửa trên hồ dễ thấy hơn vào buổi tối.",
    tipTemplate: "Dự kiến ghé JAWS khoảng {start}.",
    planOverrides: {
      B: {
        time: "16:20–16:50",
        tips: "Dùng Choice B khi JAWS mở. Mưa to có thể làm trò ngoài trời tạm dừng. Nếu chưa mở, có thể đợi trong nhà và ghé lại sau show Giáng sinh.",
        tipTemplate: "Dự kiến ghé JAWS khoảng {start}. {christmasAfterJaws}"
      }
    }
  },
  {
    id: 8, name: "Minion Park (Villain-Con & Minion Mayhem)", shortName: "Minion Park",
    time: "15:00–16:10", type: "express-timed", timedStart: "15:00", timedEnd: "15:30",
    lat: 34.6638, lng: 135.4306, activities: ["blast", "mayhem", "minionsWinter"],
    landmarks: "Theo biển Minion Park → tìm cổng Minion màu vàng rực.",
    tips: "Chơi Villain-Con Minion Blast rồi dùng Choice A cho Despicable Me: Minion Mayhem. Trò mô phỏng có ghế lắc, dễ gây say.",
    tipTemplate: "Dự kiến vào khoảng {start} và rời Minion Park lúc {departure}."
  },
  {
    id: 9, name: "New York — NO LIMIT! Parade", shortName: "Diễu hành",
    time: "14:00–14:40", type: "event", lat: 34.6643, lng: 135.4320,
    activities: ["parade"],
    landmarks: "Từ Harry Potter theo biển New York / Hollywood → tìm dãy nhà gạch đỏ và Gramercy Park. Chọn phía gần Minion Park.",
    tips: "Kiểm tra lịch chính thức khoảng 15–18/12. Nếu diễu hành bị hủy hoặc trời mưa, tự bấm phương án B để xem show trong nhà.",
    tipTemplate: "{paradeAdvice}"
  },
  {
    id: 10, name: "Hollywood — Show trong nhà & Mua quà", shortName: "Hollywood",
    time: "16:15–17:15", type: "non-express", lat: 34.6651, lng: 135.4328,
    activities: INDOOR_SHOWS, dwellMinutes: 60, minDwell: 35,
    landmarks: "Theo trục Hollywood → tìm biển của show đã chọn. SING on Tour nằm ở rạp Illumination Theater.",
    tips: "Chọn một show có suất phù hợp trong app USJ và ngồi nghỉ. " + TAX_FREE,
    tipTemplate: "Dự kiến ở Hollywood từ {start} đến {departure}. Chọn suất kết thúc trước giờ rời khu.",
    planOverrides: {
      B: {
        time: "13:50–14:50",
        tipTemplate: "Dự kiến ở Hollywood từ {start} đến {departure}. Chọn một suất trong nhà, rồi theo tuyến tới Minion Park."
      }
    }
  }
];

const CHRISTMAS_VISIT = {
  id: 11, key: "9:christmas", locationId: 9, name: "Gramercy Park — Light Up the Night", shortName: "Giáng sinh",
  time: "17:30–18:00", type: "event", activities: ["christmas"],
  landmarks: "Theo trục New York có dãy nhà gạch đỏ → tìm sân khấu và cây thông ở Gramercy Park.",
  tips: "Xác nhận giờ ngày 25/12 trong app USJ và cập nhật mục Giờ thực tế nếu có thay đổi.",
  tipTemplate: "{christmasAdvice}"
};

const HARRY_EVENING_VISIT = {
  id: 12, key: "5:evening", locationId: 5, name: "Harry Potter — Ngắm lâu đài lên đèn", shortName: "Lâu đài tối",
  time: "18:45 trở đi", type: "non-express", activities: [], dwellMinutes: 20, minDwell: 20,
  landmarks: "Từ Amity Village theo biển Harry Potter → qua cổng làng Hogsmeade để nhìn về lâu đài.",
  tips: "Dạo khu Hogsmeade và ngắm lâu đài. Nếu đã lấy suất Nintendo tối, canh giờ tới cổng khu Nintendo theo vé.",
  tipTemplate: "Dự kiến ghé Hogsmeade lúc {start}."
};

const NINTENDO_EVENING_VISIT = {
  id: 13, key: "3:evening", locationId: 3, name: "SUPER NINTENDO WORLD — Lượt tối", shortName: "Nintendo tối",
  type: "event", activities: [], timedStart: "", timedEnd: "",
  landmarks: "Theo biển SUPER NINTENDO WORLD đến cổng hình ống cống xanh để kiểm tra vé vào khu.",
  tips: "Mở vé Area Timed Entry đã tự lấy trong app USJ. Đây là dịp mua quà ở 1UP Factory nếu đã dời mua sắm từ buổi trưa.",
  tipTemplate: "Giờ vào Nintendo đã lưu là {start}."
};

const PLAN_ROUTES = {
  A: [1, 2, 3, 4, 5, 9, 8, 10, CHRISTMAS_VISIT, 7, HARRY_EVENING_VISIT],
  B: [1, 2, 3, 4, 5, 10, 8, 7, CHRISTMAS_VISIT]
};

// UUID theo bảng 8c. Chỉ hai mục Elmo được tra bằng tên.
const ATTRACTIONS = {
  mario: { name: "Mario Kart: Koopa’s Challenge", id: "50b48b8f-975f-480e-9c77-0cb8d8d85dda" },
  yoshi: { name: "Yoshi’s Adventure", id: "dfce9bc6-a057-4589-b694-8015a858e9a8" },
  mine: { name: "Mine Cart Madness", id: "e1bee688-c11a-477a-bec3-866037d2601d" },
  forbidden: { name: "Forbidden Journey", id: "7fb500a9-0716-4b1b-b905-0b3b0e3b174a" },
  hippogriff: { name: "Flight of the Hippogriff", id: "7c98a4dd-cc2a-4c0b-8d70-e825a33dc55b", hint: "Bỏ theo quyết định gia đình." },
  blast: { name: "Villain-Con Minion Blast", id: "cdc1d6c1-99d6-4385-9754-bc7ea8b8a306" },
  mayhem: { name: "Minion Mayhem", id: "a5fd26f6-ef34-4606-9c70-e23355d8a9b9" },
  jaws: { name: "JAWS", id: "1158df36-8506-4d7c-97ff-143194d71060" },
  dream: { name: "Hollywood Dream — The Ride", id: "568847eb-f470-44c8-bd67-33bd95bf205f" },
  dinosaur: { name: "The Flying Dinosaur", id: "9fcbfbff-3212-42d4-83ce-02912477037d" },
  ollivanders: { name: "Ollivanders", id: "8a917001-0510-4fab-93bb-908997efe8f5", hint: "Ghé nếu còn giờ sau bữa trưa. Ưu tiên giữ giờ diễu hành." },
  sing: { name: "SING on Tour", id: "413fc496-091b-42d2-9802-97b58d60ce84", hint: "Nhạc kịch trong nhà. Xếp hàng theo suất." },
  george: { name: "Playing with Curious George", id: "515ead6c-5ed1-4d51-8187-593ee1fdec30", hint: "Show tương tác trong nhà. Kiểm tra giờ vào rạp." },
  monsters: { name: "Universal Monsters Live: Rock and Roll Show", id: "abe7f4a3-28d3-4db4-b26e-27727ce7d98e", hint: "Nhạc rock trong rạp kín, khoảng 30 phút." },
  snoopy: { name: "The Flying Snoopy", id: "b0b9b5b7-dabf-4f1f-a56d-39c9842f4ecb", hint: "Trò bay nhẹ ngoài trời." },
  cupcake: { name: "Hello Kitty’s Cupcake Dream", id: "8a494b8b-1d33-4c90-acaf-df3d30df5060", hint: "Tách trà xoay nhẹ. Xoay chậm nếu dễ chóng mặt." },
  waterworld: { name: "WaterWorld", id: "49a7108b-83e6-4283-b20e-711ed9960f40", hint: "USJ thông báo đóng đến hết 25/12." },
  parade: { name: "NO LIMIT! Parade", id: "6435ea33-9166-459d-a1ef-57b577db024b" },
  christmas: { name: "Light Up the Night", id: "888d0c8a-14a6-47ba-8cea-9f6272a7c9bf" },
  rock: { name: "Power of Rock: Holidays are Rockin’", id: "878c9467-2edc-472d-8145-d0540dc7c31f" },
  minionsWinter: { name: "Minions Cool Winter Greeting", id: "3e03fae0-898c-446e-89b2-1100ed7bf135" },
  discover: { name: "Discover U!!! Time", id: "f7c75601-becc-4552-bbbd-95bc67fca3d5" },
  bubble: { name: "Elmo’s Bubble Bubble", fallbackName: "Elmo’s Bubble Bubble", hint: "Trò nhẹ trong nhà, tránh gió lạnh." },
  playland: { name: "Elmo’s Imagination Playland", fallbackName: "Elmo’s Imagination Playland", hint: "Khu vui chơi trong nhà." },
  cinema: { name: "Cinema 4-D Theater", hint: "Chỉ ghé nếu app USJ xác nhận suất đang chiếu Sailor Moon. Bỏ qua suất Chainsaw Man với bé." }
};

const CROWD_SAMPLE = ["mario", "mine", "yoshi", "dream", "dinosaur"];
