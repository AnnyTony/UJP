// Tọa độ của mỗi địa điểm được dùng chung cho mọi lượt ghé, kể cả lượt tối.
const TRIP_DATE = "2026-12-25";
const PARK_TIMES = { first: 480, publishedOpen: 540, last: 1320, defaultArrival: 480 };
const MAP_CENTER = [34.6659, 135.4325];
const OFFLINE_MAP_BOUNDS = [[34.659479015, 135.421042573], [34.671520548, 135.441957427]];
const INDOOR_SHOWS = ["sing", "george", "monsters"];
const OLLIVANDERS_MINUTES = 30;
const TAX_FREE = "Từ 01/11/2026, tại cửa hàng đưa hộ chiếu để ghi nhận giao dịch đủ điều kiện, trả giá đã gồm thuế và giữ hóa đơn. Ngày về 31/12 tại Kansai, xác nhận hàng với hải quan trước khi gửi hành lý. Cửa hàng hoặc đơn vị hoàn thuế xử lý khoản hoàn sau xác nhận.";

const STOPS = [
  {
    id: 1, name: "Cổng chính USJ & Quả địa cầu", shortName: "Cổng USJ",
    type: "non-express", lat: 34.667316, lng: 135.435178, walkNode: "gate", dwellMinutes: 0,
    landmarks: "Qua khu soi túi → tới quả địa cầu → theo cổng vào và mái vòm Hollywood.",
    tips: "USJ công bố mở cửa 09:00 ngày 25/12 và có thể cho vào sớm. Khi vào cổng, tự lấy suất Nintendo tối cho cả nhà trong app USJ và xem lịch diễn.",
    tipTemplate: "Rời khách sạn ở Namba khoảng {hotelLeave}. Tới cổng {gateArrival} để xếp hàng soi túi."
  },
  {
    id: 2, name: "Universal Wonderland (Trò nhẹ cho bé)", shortName: "Wonderland",
    type: "non-express", lat: 34.666751, lng: 135.432576, walkNode: "snoopy",
    dwellMinutes: 70, minDwell: 20, waitsFor: ["snoopy", "cupcake"], defaultWait: 15, softShows: ["wonderlandSmile"],
    activities: ["snoopy", "bubble", "cupcake", "playland"],
    landmarks: "Từ trục Hollywood theo biển Wonderland → tìm cổng Snoopy & Hello Kitty.",
    tips: "Chọn 2–3 trò nhẹ nếu kịp. Ưu tiên Bubble Bubble và Imagination Playland để tránh gió lạnh.",
    tipTemplate: "Rời Wonderland khoảng {departure}. Khung vé Nintendo bắt đầu lúc {nintendoOpen}."
  },
  {
    id: 3, name: "SUPER NINTENDO WORLD (Mario Kart & Yoshi)", shortName: "Nintendo",
    type: "express-timed", timedStart: "10:30", timedEnd: "11:30", timedEnds: { mario: "11:00" }, dwellMinutes: 40,
    lat: 34.667908, lng: 135.430204, walkNode: "nintendo", restrictedArea: "nintendo", activities: ["mario", "yoshi"],
    landmarks: "Từ Wonderland theo bảng SUPER NINTENDO WORLD → cổng hình ống cống xanh.",
    tips: "Vào Mario Kart từ 10:30 đến 11:00, rồi tới Yoshi’s Adventure trước 11:30. Ở lại trong khu để đi tiếp sang Donkey Kong Country.",
    tipTemplate: "Dự kiến vào khoảng {start} và xong khoảng {departure}."
  },
  {
    id: 4, name: "Donkey Kong Country (Mine Cart Madness)", shortName: "Donkey Kong",
    type: "express-timed", timedStart: "11:30", timedEnd: "12:00", dwellMinutes: 15,
    lat: 34.669277, lng: 135.430621, walkNode: "donkey", restrictedArea: "nintendo", activities: ["mine"],
    landmarks: "Từ khu Mario, gần cửa hàng 1UP Factory → qua đường hầm đá sang khu Donkey Kong.",
    tips: "Mine Cart Madness là tàu lượn gia đình có đoạn lao dốc và cua gắt. Ai dễ chóng mặt có thể chờ ở khu Donkey Kong. Để dành việc mua quà Nintendo cho lượt tối nếu lấy được suất.",
    tipTemplate: "Dự kiến xong lúc {departure}. Dùng khung vé ở đầu bảng để canh giờ vào."
  },
  {
    id: 5, name: "Harry Potter — Forbidden Journey & ăn trưa nhanh", shortName: "Harry Potter",
    type: "express-anytime", lat: 34.668194, lng: 135.431755, walkNode: "castle",
    activities: ["forbidden", "hippogriff"],
    landmarks: "Ra ống cống Nintendo, đi qua Jurassic Park rồi theo đường chính qua khu Amity. Đi thẳng qua khu JAWS, không rẽ vào trò JAWS. Theo biển Harry Potter qua rừng thông tới tàu lửa đỏ.",
    // 15 phút chơi và 15–20 phút ăn nhanh. Thời gian chờ Express tính riêng.
    dwellMinutes: 35, minDwell: 30,
    tips: "Chơi Forbidden Journey rồi ăn nhanh tại Three Broomsticks. Nếu quán đông, chọn món mang đi. Ai dễ say có thể chờ bên ngoài.",
    tipTemplate: "Rời Harry Potter khoảng {departure}. {paradeAdvice}",
    planOverrides: {
      B: {
        name: "Harry Potter — Forbidden Journey, Ollivanders & ăn trưa",
        activities: ["forbidden", "ollivanders", "hippogriff"],
        dwellMinutes: 65, minDwell: 60,
        tipTemplate: "Rời Harry Potter khoảng {departure} để theo tuyến trong nhà.",
        tips: "Chơi Forbidden Journey rồi ăn trưa tại Three Broomsticks. Dành 30 phút cho Ollivanders nếu kịp."
      }
    }
  },
  {
    id: 7, name: "Amity Village — JAWS (Choice B)", shortName: "JAWS",
    type: "express-anytime", lat: 34.666217, lng: 135.431691, walkNode: "jaws", dwellMinutes: 15,
    activities: ["jaws"],
    landmarks: "Theo lối ven hồ tới Amity Village → tìm mô hình cá mập treo gần lối vào JAWS.",
    tips: "Hỏi nhân viên trước 18:00 xem Choice B có áp dụng cho JAWS Red Alert không.",
    tipTemplate: "Dự kiến ghé JAWS khoảng {start}.",
    planOverrides: {
      B: {
        tips: "Nếu là Red Alert, hỏi nhân viên xem có dùng được Choice B không. Nếu JAWS tạm dừng vì mưa, có thể ghé lại sau show Giáng sinh.",
        tipTemplate: "Dự kiến ghé JAWS khoảng {start}. {christmasAfterJaws}"
      }
    }
  },
  {
    id: 8, name: "Minion Park (Villain-Con & Minion Mayhem)", shortName: "Minion Park",
    type: "express-timed", timedStart: "15:00", timedEnd: "15:30", flexibleRides: ["mayhem"], softShows: ["minionsWinter"],
    // Hai trò và phần giới thiệu chiếm 55 phút, cộng chờ Express theo dữ liệu.
    dwellMinutes: 55, minDwell: 40,
    lat: 34.663839, lng: 135.432276, walkNode: "minion", activities: ["blast", "mayhem", "minionsWinter"],
    landmarks: "Theo biển Minion Park → tìm cổng Minion màu vàng rực.",
    tips: "Chơi Villain-Con Minion Blast rồi dùng Choice A cho Despicable Me: Minion Mayhem. Trò mô phỏng có ghế lắc, dễ gây say.",
    tipTemplate: "Dự kiến vào khoảng {start} và rời Minion Park lúc {departure}."
  },
  {
    id: 9, name: "New York — NO LIMIT! Parade", shortName: "Diễu hành",
    type: "event", lat: 34.664488, lng: 135.434427, walkNode: "gramercy", event: "parade", dwellMinutes: 40,
    activities: ["parade"],
    landmarks: "Từ Harry Potter theo biển New York / Hollywood → tìm dãy nhà gạch đỏ và Gramercy Park. Chọn phía gần Minion Park.",
    tips: "Kiểm tra lịch chính thức khoảng 15–18/12. Nếu diễu hành bị hủy hoặc trời mưa, tự bấm phương án B để xem show trong nhà.",
    tipTemplate: "{paradeAdvice}"
  },
  {
    id: 10, name: "Hollywood — Show trong nhà & Mua quà", shortName: "Hollywood",
    type: "non-express", lat: 34.666173, lng: 135.433102, walkNode: "hollywoodWest",
    activities: INDOOR_SHOWS, dwellMinutes: 50, minDwell: 35, waitsFor: INDOOR_SHOWS, defaultWait: 10,
    softShows: ["rock", "discover", "wicked", "kuromi"],
    landmarks: "Theo trục Hollywood → tìm biển của show đã chọn. SING on Tour nằm ở rạp Illumination Theater.",
    tips: "Chọn một show có suất phù hợp trong app USJ và ngồi nghỉ. " + TAX_FREE,
    tipTemplate: "Dự kiến ở Hollywood từ {start} đến {departure}. Chọn suất kết thúc trước giờ rời khu.",
    planOverrides: {
      B: {
        name: "Hollywood — Một show ngắn trong nhà", oneShow: true,
        tipTemplate: "Rời Hollywood lúc {departure} để tới Minion Park.",
        tips: "Chỉ xem một suất kết thúc kịp giờ rời khu. Nếu phải chờ lâu, nghỉ chân rồi đi thẳng tới Minion Park."
      }
    }
  }
];

const CHRISTMAS_VISIT = {
  id: 11, key: "9:christmas", locationId: 9, name: "Gramercy Park — Light Up the Night", shortName: "Giáng sinh",
  type: "event", event: "christmas", dwellMinutes: 30, activities: ["christmas"],
  landmarks: "Theo trục New York có dãy nhà gạch đỏ → tìm sân khấu và cây thông ở Gramercy Park.",
  tips: "Xác nhận giờ ngày 25/12 trong app USJ và cập nhật mục Giờ thực tế nếu có thay đổi.",
  tipTemplate: "{christmasAdvice}"
};

const CASTLE_TIPS = "Dạo khu Hogsmeade và ngắm lâu đài. Nếu đã lấy suất Nintendo tối, canh giờ tới cổng khu Nintendo theo vé.";
const HARRY_EVENING_VISIT = {
  id: 12, key: "5:evening", locationId: 5, name: "Harry Potter — Ollivanders & lâu đài lên đèn", shortName: "Lâu đài tối",
  type: "non-express", activities: ["ollivanders"], dwellMinutes: 20 + OLLIVANDERS_MINUTES, minDwell: 20 + OLLIVANDERS_MINUTES, softShows: ["hogwartsNights"],
  landmarks: "Từ Amity Village theo biển Harry Potter → qua cổng làng Hogsmeade để nhìn về lâu đài.",
  tips: "Dành 30 phút cho Ollivanders nếu còn suất. " + CASTLE_TIPS,
  tipTemplate: "Dự kiến ghé Hogsmeade lúc {start}."
};

const NINTENDO_EVENING_VISIT = {
  id: 13, key: "3:evening", locationId: 3, name: "SUPER NINTENDO WORLD — Lượt tối", shortName: "Nintendo tối",
  type: "event", activities: [], timedStart: "", timedEnd: "", dwellMinutes: 45,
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
  snoopyAce: { name: "Snoopy’s Flying Ace Adventure", id: "1a01f6d5-7149-41a6-a4d8-ba0a37a8a22e", kind: "ride", thrill: "Vừa" },
  freezeRay: { name: "Freeze Ray Sliders", id: "9d976da6-2881-401b-b660-c691698cf912", kind: "ride", thrill: "Vừa" },
  castleWalk: { name: "Hogwarts Castle Walk", id: "b2e5384d-bcc6-4767-94f3-ecc6baf0d4d7", kind: "walk", noQueue: true },
  magicalCreatures: { name: "Meet the Hogsmeade Magical Creatures", id: "27790def-5c8b-4c65-9533-44a7931ce3f9", kind: "meet" },
  snoopyPhoto: { name: "Snoopy Photo Opportunity", id: "2701c63a-aa77-4825-8a7b-579d05f1ecbd", kind: "meet" },
  bluesBash: { name: "The Ultimate Blues Bash", id: "1ddf10c6-762c-4a72-8e52-7442f9ecca8f", kind: "show" },
  studioStarsMeet: { name: "Studio Stars Restaurant Character Meet and Greet", id: "7e2563cb-e384-4235-a039-2526fa4ff03f", kind: "meet" },
  mario: { name: "Mario Kart: Koopa’s Challenge", id: "50b48b8f-975f-480e-9c77-0cb8d8d85dda", thrill: "Vừa", dwell: 20, description: "Đua xe tương tác bằng kính AR, xe có đoạn xoay." },
  yoshi: { name: "Yoshi’s Adventure", id: "dfce9bc6-a057-4589-b694-8015a858e9a8", thrill: "Nhẹ", dwell: 15, description: "Cưỡi Yoshi đi chậm quanh khu Nintendo và tìm trứng." },
  mine: { name: "Mine Cart Madness", id: "e1bee688-c11a-477a-bec3-866037d2601d", thrill: "Vừa", description: "Tàu lượn gia đình có đoạn lao dốc và cua gắt." },
  forbidden: { name: "Forbidden Journey", id: "7fb500a9-0716-4b1b-b905-0b3b0e3b174a", thrill: "Mạnh", dwell: 15, description: "Ghế mô phỏng nghiêng và lật mạnh, dễ say chuyển động." },
  hippogriff: { name: "Flight of the Hippogriff", id: "7c98a4dd-cc2a-4c0b-8d70-e825a33dc55b", hint: "Có vé 13:50–14:20 nhưng nhà mình không chơi." },
  blast: { name: "Villain-Con Minion Blast", id: "cdc1d6c1-99d6-4385-9754-bc7ea8b8a306" },
  mayhem: { name: "Minion Mayhem", id: "a5fd26f6-ef34-4606-9c70-e23355d8a9b9" },
  jaws: { name: "JAWS", id: "1158df36-8506-4d7c-97ff-143194d71060", redAlertId: "379313a6-d0b9-4278-9cc5-cf32f0aea176" },
  dream: { name: "Hollywood Dream — The Ride", id: "568847eb-f470-44c8-bd67-33bd95bf205f" },
  dinosaur: { name: "The Flying Dinosaur", id: "9fcbfbff-3212-42d4-83ce-02912477037d" },
  ollivanders: { name: "Ollivanders", id: "8a917001-0510-4fab-93bb-908997efe8f5", hint: "Phương án A ghé khi quay lại lâu đài buổi tối. Phương án B ghé sau bữa trưa nếu kịp." },
  sing: { name: "SING on Tour", id: "413fc496-091b-42d2-9802-97b58d60ce84", hint: "Nhạc kịch trong nhà. Xếp hàng theo suất." },
  george: { name: "Playing with Curious George", id: "515ead6c-5ed1-4d51-8187-593ee1fdec30", hint: "Show tương tác trong nhà. Kiểm tra giờ vào rạp." },
  monsters: { name: "Universal Monsters Live: Rock and Roll Show", id: "abe7f4a3-28d3-4db4-b26e-27727ce7d98e", hint: "Nhạc rock trong rạp kín, khoảng 30 phút." },
  snoopy: { name: "The Flying Snoopy", id: "b0b9b5b7-dabf-4f1f-a56d-39c9842f4ecb", hint: "Trò bay nhẹ ngoài trời." },
  cupcake: { name: "Hello Kitty’s Cupcake Dream", id: "8a494b8b-1d33-4c90-acaf-df3d30df5060", hint: "Tách trà xoay nhẹ. Xoay chậm nếu dễ chóng mặt." },
  waterworld: { name: "WaterWorld", id: "49a7108b-83e6-4283-b20e-711ed9960f40", hint: "USJ thông báo đóng đến hết 25/12." },
  jurassicRide: { name: "Jurassic Park – The Ride", id: "2cffef69-0e7c-4eb5-92bb-cd7610ce2544" },
  parade: { name: "NO LIMIT! Parade", id: "6435ea33-9166-459d-a1ef-57b577db024b" },
  christmas: { name: "Light Up the Night", id: "888d0c8a-14a6-47ba-8cea-9f6272a7c9bf" },
  rock: { name: "Power of Rock: Holidays are Rockin’", id: "878c9467-2edc-472d-8145-d0540dc7c31f" },
  minionsWinter: { name: "Minions Cool Winter Greeting", id: "3e03fae0-898c-446e-89b2-1100ed7bf135" },
  discover: { name: "Discover U!!! Time", id: "f7c75601-becc-4552-bbbd-95bc67fca3d5" },
  wonderlandSmile: { name: "Wonderland: Let’s Smile Together!", id: "6fb62a41-554c-46fd-b9c5-4bb7338b6b1a" },
  triwizard: { name: "Triwizard Spirit Rally", id: "f7e5a273-cbcd-40cd-aeed-cd8314762b24" },
  magicalLesson: { name: "Hippogriff Magical Lesson", id: "90307384-9721-458a-8887-ad07cc2f1a71" },
  dinosaurMeet: { name: "Jurassic Park Dinosaur Meet & Greet", id: "ac705a51-88f6-4974-93ed-90925adc1af3" },
  wicked: { name: "Wicked: The Witches of Oz", id: "7b6d803a-fc2f-4714-ae6e-74f85a7459f7" },
  kuromi: { name: "Kuromi Live: Discover Me, Discover U!!!", id: "ebaf2bd3-2f69-43c0-9d94-77b701d9aded" },
  joy: { name: "Joy of Lights", id: "c30f5b02-bace-4e64-a893-9e793a8024a9" },
  hogwartsNights: { name: "Hogwarts Magical Nights – Winter Magic", id: "ec3eb3f9-f27c-4569-8552-41dadd0797b8" },
  bubble: { name: "Elmo’s Bubble Bubble", fallbackName: "Elmo’s Bubble Bubble", hint: "Trò nhẹ trong nhà, tránh gió lạnh." },
  playland: { name: "Elmo’s Imagination Playland", fallbackName: "Elmo’s Imagination Playland", hint: "Khu vui chơi trong nhà." },
  cinema: { name: "Cinema 4-D Theater", hint: "Chỉ ghé nếu app USJ xác nhận suất đang chiếu Sailor Moon. Bỏ qua suất Chainsaw Man với bé." }
};

const RIDE_DETAILS = {
  blast: { thrill: "Nhẹ", dwell: 15, description: "Đứng trên băng chuyền và nhắm bắn mục tiêu tương tác." },
  mayhem: { thrill: "Vừa", dwell: 25, description: "Phim mô phỏng với ghế lắc và nghiêng, có thể gây say." },
  jaws: { thrill: "Vừa", description: "Đi thuyền gặp cá mập, có tiếng động lớn và hiệu ứng lửa." },
  snoopy: { thrill: "Nhẹ", description: "Trò bay vòng nhỏ cho trẻ, có thể chỉnh độ cao." }
};

const CROWD_SAMPLE = ["mario", "mine", "yoshi", "dream", "dinosaur"];

// Điểm tiếp cận theo khu diễn. Thời lượng dùng để dự trù khi API chỉ có giờ bắt đầu.
const OUTDOOR_SHOWS = {
  magicalCreatures: { walkNode: "creaturesMeet", dwell: 12 },
  bluesBash: { walkNode: "bluesBash", dwell: 15 },
  studioStarsMeet: { walkNode: "studioStarsMeet", dwell: 12 },
  wonderlandSmile: { walkNode: "wonderland", dwell: 15 },
  triwizard: { walkNode: "hogsmeade", dwell: 15 },
  magicalLesson: { walkNode: "hogsmeade", dwell: 15 },
  dinosaurMeet: { walkNode: "jurassic", dwell: 15 },
  wicked: { walkNode: "hollywoodEast", dwell: 15 },
  kuromi: { walkNode: "waterfront", dwell: 20 },
  joy: { walkNode: "gramercy", dwell: 10 },
  hogwartsNights: { walkNode: "castle", dwell: 15 },
  rock: { walkNode: "hollywoodWest", dwell: 20 },
  discover: { walkNode: "beverly", dwell: 15 },
  minionsWinter: { walkNode: "minion", dwell: 15 }
};

const LIGHT_RIDES = {
  snoopy: { walkNode: "snoopy", dwell: 10, defaultWait: 25 },
  bubble: { walkNode: "wonderland", dwell: 10, defaultWait: 25, indoor: true },
  cupcake: { walkNode: "wonderland", dwell: 10, defaultWait: 15 },
  playland: { walkNode: "wonderland", dwell: 15, defaultWait: 10, indoor: true },
  ollivanders: { walkNode: "wandsWC", dwell: 15, defaultWait: 15, indoor: true },
  sing: { walkNode: "hollywoodWest", dwell: 30, defaultWait: 20, indoor: true },
  george: { walkNode: "hollywoodEast", dwell: 25, defaultWait: 20, indoor: true }
};

const WISHLIST = {
  snoopyAce: { walkNode: "snoopyAce", dwell: 10, defaultWait: 35, area: "Wonderland", description: "Tàu lượn Snoopy dành cho gia đình. Từ 92 cm, trẻ dưới 122 cm đi cùng người giám hộ." },
  freezeRay: { walkNode: "freezeRay", dwell: 8, defaultWait: 25, area: "Minion Park", description: "Xe trượt xoay với hiệu ứng nước. Từ 92 cm, trẻ dưới 122 cm đi cùng người giám hộ." },
  castleWalk: { walkNode: "castleWalk", dwell: 15, defaultWait: 0, indoor: true, area: "Harry Potter", description: "Đi bộ tham quan nội thất lâu đài Hogwarts. Xác nhận lối vào với nhân viên." },
  magicalCreatures: { walkNode: "creaturesMeet", dwell: 12, area: "Harry Potter", description: "Gặp các sinh vật phép thuật ở quảng trường cạnh ga Hogsmeade." },
  snoopyPhoto: { walkNode: "snoopyPhoto", dwell: 10, defaultWait: 10, area: "Wonderland", description: "Chụp ảnh lưu niệm cùng Snoopy. Dịch vụ chụp ảnh có phí." },
  bluesBash: { walkNode: "bluesBash", dwell: 15, area: "New York", description: "Xem ban nhạc blues biểu diễn ngoài trời." },
  studioStarsMeet: { walkNode: "studioStarsMeet", dwell: 12, area: "Hollywood", description: "Gặp nhân vật tại Studio Stars Restaurant. Xác nhận suất và điều kiện vào với nhân viên." },
  snoopy: { parentStopId: 2, dwell: 10, area: "Wonderland", description: "Máy bay Snoopy bay thành vòng thấp." },
  bubble: { parentStopId: 2, dwell: 10, area: "Wonderland", description: "Thuyền nhỏ trôi qua thế giới Elmo trong nhà." },
  cupcake: { parentStopId: 2, dwell: 10, area: "Wonderland", description: "Ngồi trong tách trà và tự xoay nhẹ." },
  playland: { parentStopId: 2, dwell: 12, area: "Wonderland", description: "Khu vui chơi trong nhà cho bé." },
  ollivanders: { parentStopId: 5, dwell: OLLIVANDERS_MINUTES, area: "Harry Potter", description: "Xem màn đũa phép chọn chủ trong tiệm Ollivanders." },
  hippogriff: { parentStopId: 5, locked: true, thrill: true, area: "Harry Potter", description: "Tàu lượn gia đình ngoài trời." },
  sing: { parentStopId: 10, dwell: 16, area: "Hollywood", description: "Nhạc kịch với các nhân vật phim SING." },
  george: { parentStopId: 10, dwell: 12, area: "Hollywood", description: "Chương trình tương tác với chú khỉ George." },
  monsters: { parentStopId: 10, dwell: 15, area: "Hollywood", description: "Các nhân vật quái vật biểu diễn nhạc rock trong rạp." },
  rock: { area: "Hollywood", description: "Ban nhạc biểu diễn các bài rock dịp lễ." },
  discover: { area: "Hollywood", description: "Biểu diễn đường phố với nhạc và vũ đạo." },
  wicked: { area: "Hollywood", description: "Gặp Elphaba và Glinda trong chương trình ngoài trời." },
  kuromi: { area: "New York", description: "Kuromi và các bạn biểu diễn nhạc và nhảy." },
  wonderlandSmile: { area: "Wonderland", description: "Chào và nhảy cùng các nhân vật Wonderland." },
  triwizard: { area: "Harry Potter", description: "Xem màn cổ vũ của các trường trong giải Tam Pháp Thuật." },
  magicalLesson: { area: "Harry Potter", description: "Xem cách nhân vật hướng dẫn tiếp cận và chào Hippogriff." },
  dinosaurMeet: { area: "Jurassic Park", description: "Gặp khủng long và người chăm sóc ngoài trời." },
  joy: { area: "New York", description: "Biểu diễn ánh sáng ở Gramercy Park." },
  hogwartsNights: { area: "Harry Potter", description: "Chiếu ánh sáng mùa đông lên lâu đài Hogwarts." },
  minionsWinter: { area: "Minion Park", description: "Chào và chụp ảnh với Minions trong trang phục mùa đông." },
  // Lối tiếp cận theo sơ đồ khu Hollywood và Jurassic Park của USJ.
  dream: { walkNode: "hollywoodWest", dwell: 10, defaultWait: 55, thrill: true, area: "Hollywood", description: "Tàu lượn ngoài trời tốc độ cao. Backdrop là biến thể đi lùi." },
  dinosaur: { walkNode: "bridge", dwell: 10, defaultWait: 60, thrill: true, area: "Jurassic Park", description: "Tàu lượn tư thế nằm sấp với nhiều vòng lộn." },
  jurassicRide: { walkNode: "jurassic", dwell: 12, defaultWait: 40, thrill: true, caution: "Ướt người · lạnh", area: "Jurassic Park", description: "Đi thuyền qua khu khủng long rồi lao xuống nước." },
  cinema: { walkNode: "beverly", dwell: 25, scheduled: true, indoor: true, area: "Hollywood", description: "Rạp phim 4-D trong nhà. Kiểm tra suất Sailor Moon / Chainsaw Man trên app USJ." }
};

const MENU_ROOT = "https://www.usj.co.jp/web/en/us/restaurants/";
const RESTAURANT_MENUS = {
  "three-broomsticks": ["three-broomsticks", "Butterbeer", "Mâm Great Feast", "Suất sandwich cho bé"],
  kinopio: ["kinopios-cafe", "Burger Mario", "Pizza nấm trong tô", "Tiramisu hộp dấu hỏi"],
  mels: ["mels-drive-in", "Burger kiểu Mỹ", "Khoai tây chiên", "Vòng hành chiên"],
  "amity-landing": ["amity-landing-restaurant", "Burger gà", "Gà chiên và khoai tây"],
  happiness: ["happiness-cafe", "Cà ri Minion", "Burger Minion", "Suất cho bé"],
  "park-side": ["park-side-grille", "Bít tết", "Mì Ý", "Suất cho bé"],
  louies: ["louies-ny-pizza-parlor", "Pizza pepperoni", "Pizza phô mai", "Mì Ý"],
  beverly: ["beverly-hills-boulangerie", "Sandwich", "Bánh ngọt", "Cà phê"],
  "yoshi-snack": ["yoshis-snack-island", "Calzone nhân yakisoba", "Đồ uống theo chủ đề Yoshi"],
  jungle: ["jungle-beat-shakes", "Kem lắc chuối sô-cô-la", "Hot dog sốt bơ và phô mai"],
  "snoopy-cafe": ["snoopys-backlot-cafe", "Burger bò teriyaki", "Mì Ý Bolognese", "Suất cho bé"]
};

// Đối chiếu nút POI OSM với sơ đồ vị trí chính thức của USJ. Riêng Jungle Beat
// dùng quầy số 34 cạnh nhà Donkey Kong trên sơ đồ USJ, khớp với nền bản đồ địa lý.
const AMENITIES = [
  { id: "wc-gate", kind: "wc", name: "WC cổng chính", area: "Cổng USJ", lat: 34.666963, lng: 135.434684, walkNode: "lockers", note: "Gần tủ giữ đồ phía Studio Gifts West." },
  { id: "wc-wonderland", kind: "wc", name: "WC Snoopy Studios", area: "Wonderland", lat: 34.666914, lng: 135.432651, walkNode: "snoopy", note: "Trong khu Snoopy Studios." },
  { id: "wc-nintendo", kind: "wc", name: "WC cạnh Kinopio’s Café", area: "Nintendo", lat: 34.667757, lng: 135.430285, walkNode: "nintendo", note: "Gần cổng lâu đài Peach.", restrictedArea: "nintendo" },
  { id: "wc-harry", kind: "wc", name: "WC cạnh Ollivanders", area: "Harry Potter", lat: 34.667956, lng: 135.431423, walkNode: "wandsWC", note: "Trong làng Hogsmeade, gần tiệm đũa." },
  { id: "wc-amity", kind: "wc", name: "WC cạnh Amity Landing", area: "Amity Village", lat: 34.665732, lng: 135.430731, walkNode: "jurassicNorth", note: "Cạnh Amity Landing Restaurant, phía cổng Jurassic." },
  { id: "wc-minion", kind: "wc", name: "WC Minion Park", area: "Minion Park", lat: 34.663588, lng: 135.432705, walkNode: "minionWC", note: "Cạnh điểm chụp ảnh EAST SIDE Delicioso Me!" },
  { id: "wc-hollywood", kind: "wc", name: "WC cạnh Mel’s Drive-In", area: "Hollywood", lat: 34.665697, lng: 135.434067, walkNode: "melWC", note: "Sau dãy mặt tiền Hollywood, cạnh Mel’s." },
  { id: "wc-newyork", kind: "wc", name: "WC sau Louie’s Pizza", area: "New York", lat: 34.663976, lng: 135.433327, walkNode: "pizzaWC", note: "Đi vào phía trong dãy cửa hàng Louie’s." },
  { id: "snoopy-cafe", kind: "food", name: "Snoopy’s Backlot Café", area: "Wonderland", lat: 34.666599, lng: 135.432877, walkNode: "snoopy", indoor: true, food: "meal", type: "Burger", note: "Gần Snoopy Studios, tiện ghé vào buổi sáng khi quán mở." },
  { id: "three-broomsticks", kind: "food", name: "Three Broomsticks", area: "Harry Potter", lat: 34.667788, lng: 135.431176, walkNode: "hogsmeade", indoor: true, food: "meal", type: "Món nóng", note: "Có Butterbeer. Hỏi quầy về loại nóng trong ngày." },
  { id: "kinopio", kind: "food", name: "Kinopio’s Café", area: "Nintendo", lat: 34.667881, lng: 135.430200, walkNode: "nintendo", indoor: true, food: "meal", type: "Món nóng", note: "Ngày đông có thể cần lấy vé giờ vào quán.", restrictedArea: "nintendo" },
  { id: "mels", kind: "food", name: "Mel’s Drive-In", area: "Hollywood", lat: 34.665785, lng: 135.433429, walkNode: "mel", indoor: true, food: "meal", type: "Burger", note: "Quán kiểu Mỹ, có chỗ ngồi trong nhà." },
  { id: "amity-landing", kind: "food", name: "Amity Landing Restaurant", area: "Amity Village", lat: 34.665723, lng: 135.431342, walkNode: "amityLanding", indoor: true, food: "meal", type: "Đồ ăn nhanh", note: "Gần JAWS, có chỗ ngồi trong nhà." },
  { id: "happiness", kind: "food", name: "Happiness Cafe", area: "San Francisco · cạnh Minion Park", lat: 34.664095, lng: 135.432099, walkNode: "sanFrancisco", indoor: true, food: "meal", type: "Món nóng", note: "Cạnh Minion Park, có món cho trẻ em." },
  { id: "park-side", kind: "food", name: "Park Side Grille", area: "New York", lat: 34.665847, lng: 135.432764, walkNode: "garden", indoor: true, food: "meal", type: "Món nướng", note: "Quán phục vụ tại bàn, có thể phải chờ." },
  { id: "louies", kind: "food", name: "Louie’s N.Y. Pizza Parlor", area: "New York", lat: 34.664152, lng: 135.432978, walkNode: "pizza", indoor: true, food: "meal", type: "Pizza", note: "Gần đường sang Minion Park." },
  { id: "beverly", kind: "food", name: "Beverly Hills Boulangerie", area: "Hollywood", lat: 34.666217, lng: 135.434759, walkNode: "beverly", indoor: true, food: "snack", type: "Café & bánh", note: "Có bánh, sandwich và đồ uống." },
  { id: "yoshi-snack", kind: "food", name: "Yoshi’s Snack Island", area: "Nintendo", lat: 34.668167, lng: 135.430441, walkNode: "donkeyEntrance", indoor: false, food: "snack", type: "Ăn nhẹ", note: "Đồ ăn mang đi, gần lối sang Donkey Kong.", restrictedArea: "nintendo" },
  { id: "jungle", kind: "food", name: "Jungle Beat Shakes", area: "Donkey Kong Country", lat: 34.668747, lng: 135.430506, walkNode: "jungle", indoor: false, food: "snack", type: "Kem & đồ ăn nhẹ", note: "Quầy số 34 trên sơ đồ USJ, cạnh khu chụp ảnh Donkey Kong.", restrictedArea: "nintendo" }
].map(place => {
  const menu = RESTAURANT_MENUS[place.id];
  return menu ? { ...place, menuUrl: MENU_ROOT + menu[0], dishes: menu.slice(1) } : place;
});
