import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const scripts = ["stops.js", "walkways.js", "schedule.js"]
  .map(file => readFileSync(new URL("../" + file, import.meta.url), "utf8")).join("\n");
const { STOPS, Schedule } = runInNewContext(scripts + "\n({ STOPS, Schedule })");
const { minutes, clock, expressQueueRange, expressLabel, targetGateArrival, leaveBy, nintendoSequence } = Schedule;
const waits = { mario: 160, yoshi: 105, mine: 200 };
const forecast = options => nintendoSequence({ now: minutes("09:30"), walk: 12, waits, ...options });

// Nạp logic ứng dụng trước bước khởi tạo giao diện để kiểm tra trạng thái từng lần bấm.
function trip() {
  const app = readFileSync(new URL("../app.js", import.meta.url), "utf8").split("\nbindEvents();")[0];
  return runInNewContext(scripts + "\n" + app + `
    visits = STOPS.map(stop => ({ ...stop, key: String(stop.id) }));
    ({ state, visits, canRecordQueue, fallbackOrigin, departureOrigin,
       setGps(coords) { gpsPosition = coords; } })
  `, { URL, URLSearchParams, location: new URL("https://example.org/UJP/"), localStorage: { getItem: () => null } });
}

test("Đã tới #3 mở ba trò dù GPS lệch, riêng #4 mở Mine Cart", () => {
  const { state, canRecordQueue } = trip();
  const buttons = gps => ["mario", "yoshi", "mine"].map(key => canRecordQueue(key, gps));
  assert.deepEqual(buttons(false), [false, false, false]);
  assert.deepEqual(buttons(true), [true, true, true]);
  state.arrived["3"] = "10:20";
  assert.deepEqual(buttons(false), [true, true, true]);
  state.arrived = { "4": "11:30" };
  assert.deepEqual(buttons(false), [false, false, true]);
});

test("Xong cổng vẫn dự tính rời Wonderland, giữ riêng gốc bản đồ và ưu tiên GPS đủ chính xác", () => {
  const { state, visits, setGps, fallbackOrigin, departureOrigin } = trip();
  const origin = () => departureOrigin(minutes("09:00"), {}, "3");
  assert.equal(origin().key, "2");
  state.done.push("1");
  state.finished["1"] = { time: "08:15" };
  assert.equal(fallbackOrigin().key, "1");
  assert.equal(origin().key, "2");
  const gate = { latitude: visits[0].lat, longitude: visits[0].lng };
  setGps({ ...gate, accuracy: 100 });
  assert.ok(origin().fromGPS);
  setGps({ ...gate, accuracy: 101 });
  assert.equal(origin().key, "2");
  state.skipped.push("2");
  assert.equal(origin().key, "1");
});

test("Express giữ khoảng ước tính, phân biệt thiếu số với hàng thường 0 phút", () => {
  for (const [wait, expected] of [[null, "—"], [-1, "—"], [NaN, "—"], [0, "10–15′"],
    [105, "15–25′"], [150, "21–36′"], [160, "22–38′"], [280, "25–40′"]]) {
    assert.equal(expressLabel(expressQueueRange(wait)), expected);
  }
});

test("Rời Wonderland theo đường thật, đệm 3 phút và các ngưỡng kể cả đúng 20′ và 5′", () => {
  const quiet = { mario: 149, mine: 199 };
  assert.equal(clock(targetGateArrival(quiet, "A")), "10:20");
  for (const [w, plan] of [[quiet, "B"], [{ mario: 150 }, "A"], [{ mine: 200 }, "A"]]) {
    assert.equal(clock(targetGateArrival(w, plan)), "10:15");
  }
  for (const [now, level] of [["09:39", "safe"], ["09:40", "soon"], ["09:55", "soon"],
    ["09:56", "urgent"], ["10:01", "urgent"]]) {
    const info = leaveBy(STOPS[1], STOPS[2], minutes("10:15"), minutes(now), 1.25);
    assert.equal(info.meters, 585);
    assert.equal(info.walk, 12);
    assert.equal(clock(info.leave), "10:00");
    assert.equal(info.level, level);
  }
  assert.equal(clock(leaveBy(STOPS[1], STOPS[2], minutes("10:15"), 570, 1.6).leave), "09:57");
});

test("Đi cả ba trò theo mức chờ cao nhất, kiểm tra biên vào và phương án đi thẳng", () => {
  const f = forecast();
  assert.equal(clock(f.entryTime), "10:30");
  assert.equal(f.areaScanBuffer, 10);
  assert.equal(clock(f.cutoff), "11:05");
  assert.equal(clock(f.safeMine), "11:45");
  assert.equal(clock(f.direct), "11:35");
  for (const [key, entry, finish, margin] of [["mario", "10:40", "11:30", 20],
    ["yoshi", "11:32", "12:05", -2], ["mine", "12:10", "12:56", -10]]) {
    assert.equal(clock(f.rows[key].entry), entry);
    assert.equal(clock(f.rows[key].finish), finish);
    assert.equal(f.rows[key].margin, margin);
  }
  const later = forecast({ now: 625, walk: 12, waits: { ...waits, mine: 120, yoshi: 125 } });
  assert.equal(clock(later.entryTime), "10:37");
  assert.equal(later.areaScanBuffer, 8);
  assert.equal(clock(later.cutoff), "11:00");
  const early = forecast({ waits: { mario: 10, yoshi: 10, mine: 10 } });
  assert.equal(early.areaScanBuffer, 5);
  assert.equal(clock(early.rows.mine.entry), "11:32");
  assert.equal(clock(forecast({ now: 660, walk: 3, played: ["mario", "yoshi"] }).rows.mine.entry), "11:30");
  assert.equal(clock(forecast({ waits: {} }).cutoff), "11:05");
});

test("Mốc cảnh báo đông, khóa chỉ dẫn bỏ Yoshi khi một trò tạm dừng", () => {
  for (const now of [569, 570, 615, 616]) {
    const f = forecast({ now, waits: { ...waits, mario: 180 } });
    assert.equal(f.earlyWarning, now >= 570 && now <= 615);
    assert.equal(forecast({ now, waits: { ...waits, mario: 179 } }).earlyWarning, false);
  }
  for (const key of Schedule.NINTENDO_KEYS) {
    const f = forecast({ waits: { ...waits, mario: 180, [key]: null }, down: [key] });
    assert.equal(f.cutoff, null);
    assert.equal(f.earlyWarning, false);
    assert.equal(f.stopped[0], key);
  }
});

test("Đã vào hàng, đã chơi và giờ đã qua được xử lý độc lập", () => {
  for (const [now, expected] of [[649], [650, "mario"], [660, "mario"], [661], [704], [705, "mine"], [720, "mine"], [721]]) {
    assert.equal(forecast({ now }).urgent, expected);
  }
  const inMario = forecast({ now: 651, entered: { mario: 637 } });
  assert.equal(inMario.urgent, undefined);
  assert.equal(inMario.rows.mario.entry, 637);
  assert.equal(inMario.rows.mario.finish, 687);
  const finished = forecast({ now: 665, played: ["mario"] });
  assert.equal(finished.rows.mario, undefined);
  assert.equal(finished.rows.yoshi.entry, 667);
  assert.equal(finished.rows.mine.entry, 705);
  assert.equal(forecast({ now: 665, entered: { yoshi: 660 } }).cutoff, null);
  const late = forecast({ now: 705, walk: 3 });
  assert.equal(late.rows.mine.entry, 708);
  assert.equal(late.cutoff, null);
  assert.equal(forecast({ now: 705, entered: { mine: 700 } }).urgent, undefined);
  assert.equal(forecast({ now: 705, played: ["mine"] }).urgent, undefined);
});
