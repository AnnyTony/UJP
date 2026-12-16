import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

// Chỉ mở các hàm tính toán trong máy ảo của test, không thêm API vào PWA.
const scripts = ["stops.js", "walkways.js", "schedule.js", "stats.js"]
  .map(file => readFileSync(new URL("../" + file, import.meta.url), "utf8")).join("\n");
const model = scripts.replace("return { open, update };", `return {
  BLOCKS, expressTimes, rowCells, expressConclusion, historicalConclusion, settings,
  downCounts, setHistory: value => { data = value; }
};`);
const Live = {
  jstDate: () => "2026-12-25", jstTime: time => time, opening: () => "09:00",
  parkIsOpen: time => time >= "09:00" && time < "21:00", isFresh: () => false, fetchedAt: () => 0
};
const { STOPS, WaitStats, Schedule } = runInNewContext(model + "\n({ STOPS, WaitStats, Schedule })",
  { Live, navigator: { onLine: false } });
const { BLOCKS, rowCells, expressTimes, expressConclusion, historicalConclusion, settings, downCounts } = WaitStats;
const usual = { mode: "usual" };
const cells = (numbers, ticket, columns = BLOCKS) => rowCells({}, columns,
  (_, col) => ({ minutes: numbers[columns.indexOf(col)], days: 5 }), usual, ticket, 0.2);
const ticketFor = (key, start) => expressTimes({
  ...STOPS.find(stop => stop.activities?.includes(key)), forecast: { start: Schedule.minutes(start) }
}, key);

test("Bốn vé hẹn giờ chỉ đánh dấu khung và giờ bắt đầu, kể cả Yoshi kéo sang Trưa", () => {
  const hours = Array.from({ length: 14 }, (_, i) => ({ start: i + 8, end: i + 9 }));
  for (const [key, start, end, band] of [
    ["mario", "10:30", "11:00", "Sáng"], ["yoshi", "10:30", "11:30", "Sáng"],
    ["mine", "11:30", "12:00", "Trưa"], ["blast", "15:00", "15:30", "Chiều"]
  ]) {
    const t = ticketFor(key, "19:00");
    const row = cells([155, 175, 55, 10], t);
    const marked = row.filter(c => c.ticket);
    assert.equal(marked.length, 1);
    assert.equal(marked[0].column.label, band);
    const hourly = cells(hours.map(() => 65), t, hours).filter(c => c.ticket);
    assert.equal(hourly.length, 1);
    assert.equal(hourly[0].column.start, Number(start.slice(0, 2)));
    const result = expressConclusion(row, t, usual, 0.2);
    assert.equal(result.title, "Vé nhà mình " + start + "–" + end);
    assert.equal(result.saving, "Tiết kiệm ~" + (marked[0].shown - marked[0].expressWait) + "′");
    assert.ok(result.detail.includes(band + " " + marked[0].shown + "′"));
  }
});

test("Express linh hoạt theo lịch A/B, Mayhem không nhận giờ đóng vé của Villain-Con", () => {
  for (const [key, start, band, saving] of [
    ["forbidden", "12:25", "Trưa", 40], ["mayhem", "15:10", "Chiều", 55],
    ["jaws", "18:10", "Tối", 40], ["jaws", "16:16", "Chiều", 55]
  ]) {
    const t = ticketFor(key, start);
    assert.ok(t.flexible);
    const result = expressConclusion(cells([10, 50, 70, 50], t), t, usual, 0.2);
    assert.ok(result.title.includes(band));
    assert.equal(result.saving, "Tiết kiệm ~" + saving + "′");
    assert.doesNotMatch(result.title, /15:00–15:30/);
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
  const result = n => expressConclusion(cells([n, 125, 140, 100], t), t, usual, 0.2);
  assert.match(result(null).detail, /Chưa có số khung Sáng/);
  assert.doesNotMatch(result(0).saving, /Tiết kiệm/);
  assert.equal(result(155).saving, "Tiết kiệm ~130′");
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
