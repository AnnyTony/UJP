import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

// Chỉ mở các hàm tính toán trong máy ảo của test, không thêm API vào PWA.
const scripts = ["stops.js", "walkways.js", "schedule.js", "stats.js"]
  .map(file => readFileSync(new URL("../" + file, import.meta.url), "utf8")).join("\n");
const model = scripts.replace("return { start, open, update, predictions };", `return {
  BLOCKS, expressTimes, rowCells, conclusion, historicalConclusion, settings, backtestText, cardLines,
  downCounts, setHistory: value => { data = value; }
};`);
const Live = {
  jstDate: () => "2026-12-25", jstTime: time => time, opening: () => "09:00",
  parkIsOpen: time => time >= "09:00" && time < "21:00", isFresh: () => false, fetchedAt: () => 0
};
const { STOPS, WaitStats, Schedule } = runInNewContext(model + "\n({ STOPS, WaitStats, Schedule })",
  { Live, navigator: { onLine: false } });
const { BLOCKS, rowCells, expressTimes, conclusion, historicalConclusion, settings, downCounts } = WaitStats;
const usual = { mode: "usual", field: "wMedian", factor: 1 };
const holiday = { ...usual, mode: "holiday", field: "p75" };
const cells = (numbers, ticket, columns = BLOCKS, ride = {}, view = usual) => rowCells(ride, columns,
  (_, col) => ({ minutes: numbers[columns.indexOf(col)], days: 5 }), view, ticket);
const sample = (key, hour, wMedian, p75 = wMedian) => ({
  key, hours: { [hour]: { wMedian, p75, days: 5 } }
});
const ticketFor = (key, start) => expressTimes({
  ...STOPS.find(stop => stop.activities?.includes(key)), forecast: { start: Schedule.minutes(start) }
}, key);

test("Sai số kiểm chứng làm tròn lên 5 phút và ẩn khi dữ liệu cũ hoặc chưa đủ", () => {
  const range = ["2026-12-11", "2026-12-16"];
  const valid = { points: 821, testDays: ["2026-12-14", "2026-12-15", "2026-12-16"], maeMinutes: 19 };
  const text = overrides => WaitStats.backtestText({ ...valid, ...overrides }, 6, range);
  assert.match(text({}), /±20′.*3 ngày/);
  assert.doesNotMatch(text({}), /%/);
  assert.match(text({ maeMinutes: 16 }), /±20′/);
  assert.match(text({ maeMinutes: 15 }), /±15′/);
  assert.equal(WaitStats.backtestText(undefined, 6, range), "");
  assert.equal(WaitStats.backtestText(valid, 3, range), "");
  for (const row of [{ testDays: [] }, { points: 0 }, { maeMinutes: null }, { maeMinutes: -1 }]) {
    assert.equal(text(row), "");
  }
});

test("Thẻ Bản đồ lấy giờ bắt đầu vé, cùng số với kết luận và giữ khung ít chờ nhất", () => {
  const ride = sample("yoshi", "10", 115, 130);
  const ticket = ticketFor("yoshi", "10:30");
  for (const view of [usual, holiday]) {
    const row = cells([100, 175, 55, 10], ticket, BLOCKS, ride, view);
    const summary = conclusion(ride, row, ticket, view);
    for (const line of WaitStats.cardLines(ride, row, ticket, view)) {
      assert.ok(line.includes(view === usual ? "~115′" : "~130′"));
      assert.ok(line.includes(view === usual ? "Express ~16–28′" : "Express ~18–31′"));
      assert.ok(line.includes("~" + summary.saved + "′"));
    }
  }
  const noTicket = WaitStats.cardLines({}, cells([85, 50, 85, 50]), null, usual);
  assert.match(noTicket[0], /Trưa và Tối ~50′/);
});

test("Bốn vé hẹn giờ chỉ đánh dấu khung và giờ bắt đầu, kể cả Yoshi kéo sang Trưa", () => {
  const hours = Array.from({ length: 14 }, (_, i) => ({ start: i + 8, end: i + 9 }));
  for (const [key, start, end, band] of [
    ["mario", "10:30", "11:00", "Sáng"], ["yoshi", "10:30", "11:30", "Sáng"],
    ["mine", "11:30", "12:00", "Trưa"], ["blast", "15:00", "15:30", "Chiều"]
  ]) {
    const t = ticketFor(key, "19:00");
    const ride = sample(key, start.slice(0, 2), 115, 125);
    const row = cells([100, 175, 55, 10], t, BLOCKS, ride);
    const marked = row.filter(c => c.ticket);
    assert.equal(marked.length, 1);
    assert.equal(marked[0].column.label, band);
    const hourly = cells(hours.map(() => 65), t, hours, ride).filter(c => c.ticket);
    assert.equal(hourly.length, 1);
    assert.equal(hourly[0].column.start, Number(start.slice(0, 2)));
    assert.equal(hourly[0].shown, 115);
    assert.equal(marked[0].shown, 115);
    const result = conclusion(ride, row, t, usual);
    assert.equal(result.title, "Vé nhà mình " + start + "–" + end);
    assert.equal(result.saving, "Tiết kiệm ~87′");
    assert.equal(marked[0].expressWait.max, 28);
    assert.ok(result.detail.includes("quanh " + start + " khoảng 115′"));
    assert.equal(conclusion(ride, cells([100, 175, 55, 10], t, BLOCKS, ride, holiday), t, holiday).saving, "Tiết kiệm ~95′");
  }
});

test("Express linh hoạt theo lịch A/B, Mayhem không nhận giờ đóng vé của Villain-Con", () => {
  for (const [key, start, band, saving] of [
    ["forbidden", "12:14", "Trưa", 35], ["mayhem", "15:10", "Chiều", 40],
    ["forbidden", "14:00", "Chiều", 35]
  ]) {
    const t = ticketFor(key, start);
    assert.ok(t.flexible);
    const ride = sample(key, start.slice(0, 2), key === "mayhem" ? 55 : 50);
    const result = conclusion(ride, cells([10, 25, 70, 50], t, BLOCKS, ride), t, usual);
    assert.equal(result.title, "Lịch nhà mình · " + band);
    assert.equal(result.saving, "Tiết kiệm ~" + saving + "′");
    assert.doesNotMatch(result.title, /15:00–15:30/);
  }
});

test("JAWS luôn hỏi về Choice B, không quy ra phút tiết kiệm ở cả A lẫn B", () => {
  for (const start of ["18:09", "16:19"]) {
    const t = ticketFor("jaws", start);
    const ride = sample("jaws", start.slice(0, 2), 75, 90);
    for (const view of [usual, holiday]) {
      const row = cells([20, 30, 60, 50], t, BLOCKS, ride, view);
      const result = conclusion(ride, row, t, view);
      assert.equal(result.saving, undefined);
      assert.equal(row.find(c => c.ticket).expressWait, null);
      assert.match(result.detail, /Nếu Express dùng được/);
      assert.match(result.note, /Choice B.*Red Alert/);
      for (const line of WaitStats.cardLines(ride, row, t, view)) {
        assert.match(line, /Red Alert.*Choice B/);
        assert.doesNotMatch(line, /Tiết kiệm|Bớt/);
      }
      if (start === "18:09") {
        assert.match(result.title, /Tối 18:10/);
        assert.match(result.note, /trước 18:00/);
      } else assert.match(result.title, /Chiều 16:20/);
    }
  }
});

test("Hippogriff có vé nhưng không chơi ở cả ba chế độ", () => {
  for (const view of [usual, holiday, { mode: "forecast" }]) {
    const result = conclusion({ key: "hippogriff" }, cells([100, 90, 85, 65]), null, view);
    assert.match(result.title, /Có vé 13:50–14:20 nhưng nhà mình không chơi/);
    assert.equal(result.saving, undefined);
    assert.equal(result.detail, undefined);
  }
});

test("Dự đoán theo đúng giờ 10 dù bây giờ là 09:00, giờ đã qua dùng mẫu giờ 10", () => {
  const t = ticketFor("yoshi", "10:30");
  const ride = sample("yoshi", "10", 115, 120);
  for (const minute of [540, 700]) {
    const view = { ...usual, mode: "forecast", factor: 1.2, minute, date: "2026-12-25", today: { minute, closes: 1260 } };
    const timeline = BLOCKS.map(col => ({ ...col, phase: col.end * 60 <= minute ? "past"
      : col.start * 60 > minute ? "future" : "current" }));
    const row = cells([100, 95, 55, 60], t, timeline, ride, view);
    const result = conclusion(ride, row, t, view);
    if (minute === 540) assert.match(result.detail, /Dự đoán.*10:30 khoảng 140′/);
    else {
      assert.match(result.title, /Đã qua giờ vé/);
      assert.match(result.detail, /Theo mẫu.*10:30 khoảng 115′/);
    }
  }
});

test("Trò ngoài vé nêu rõ cả các khung bằng nhau, khung đông nhất và chênh lệch", () => {
  const verdict = historicalConclusion(cells([85, 50, 85, 50]));
  assert.match(verdict.title, /Trưa và Tối cùng 50′/);
  assert.match(verdict.detail, /35′.*Sáng và Chiều cùng 85′/);
  assert.match(historicalConclusion(cells([20, 20, 20, 20])).title, /Sáng, Trưa, Chiều và Tối cùng 20′/);
  assert.match(historicalConclusion(cells([null, null, null, 0])).title, /Tối · 0′/);
});

test("Thiếu mẫu đúng giờ vé hoặc hàng thường quá ngắn không được hứa tiết kiệm", () => {
  const t = ticketFor("mario", "10:30");
  const result = n => {
    const ride = n === null ? sample("mario", "09", 95) : sample("mario", "10", n);
    return conclusion(ride, cells([100, 125, 140, 100], t, BLOCKS, ride), t, usual);
  };
  assert.match(result(null).detail, /Chưa có mẫu quanh 10:30/);
  assert.equal(result(null).saving, undefined);
  assert.doesNotMatch(result(0).saving, /Tiết kiệm/);
  assert.equal(result(155).saving, "Tiết kiệm ~118′");
});

test("Ngoài giờ kể cả khi mất mạng, Hôm nay tự dùng mẫu cũ và trở lại đúng giờ mở", () => {
  for (const time of ["01:00", "08:59", "21:00", "23:59"]) {
    const view = settings(time);
    assert.equal(view.selected, "forecast");
    assert.equal(view.mode, "usual");
    assert.match(view.today.outside, time < "09:00" ? /chưa mở/ : /đã đóng/);
  }
  assert.equal(settings("09:00").mode, "forecast");
});

test("Đếm đủ ngày chỉ có DOWN, không đoán mẫu số khi tỷ lệ cũ cho nhiều đáp án", () => {
  WaitStats.setHistory({ days: 6 });
  assert.equal(downCounts({ days: 5, downRate: 0.4 }).downDays, 2);
  assert.equal(downCounts({ days: 5, downRate: 0.4 }).observedDays, 5);
  assert.equal(downCounts({ days: 3, downRate: 0.5 }), null);
  assert.equal(downCounts({ days: 3, downDays: 3, observedDays: 6 }).observedDays, 6);
});
