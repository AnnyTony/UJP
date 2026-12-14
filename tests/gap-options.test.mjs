import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

// Nạp các script theo đúng thứ tự của PWA, không cần dữ liệu mạng.
const scripts = ["stops.js", "walkways.js", "schedule.js"]
  .map(file => readFileSync(new URL("../" + file, import.meta.url), "utf8")).join("\n");
const { Schedule, STOPS, LIGHT_RIDES, AMENITIES, Walkways } = runInNewContext(
  scripts + "\n({ Schedule, STOPS, LIGHT_RIDES, AMENITIES, Walkways })"
);
const gap = {
  origin: STOPS.find(stop => stop.event === "parade"),
  anchor: STOPS.find(stop => stop.id === 8),
  now: Schedule.minutes("14:40"), deadline: Schedule.minutes("15:00"), crowded: 1.25,
  windows: [{ key: "8", start: Schedule.minutes("15:00"), end: Schedule.minutes("15:30") }]
};

test("14:40–15:00 loại Snoopy chờ 75 phút và vẫn đủ giờ ghé WC Minion", () => {
  const snoopy = { ...LIGHT_RIDES.snoopy, key: "extra:snoopy", wait: 75 };
  assert.equal(Schedule.gapOptions({ ...gap, candidates: [snoopy] }).length, 0);
  const wc = AMENITIES.find(place => place.id === "wc-minion");
  const stop = Schedule.gapTiming(gap, { place: wc, wait: 0, dwell: 7,
    outbound: Walkways.minutes(gap.origin, wc, gap.crowded),
    back: Walkways.minutes(wc, gap.anchor, gap.crowded) });
  assert.ok(stop.returns <= Schedule.minutes("14:55"));
});

test("Tính cả hai lượt đi bộ, hàng chờ, lúc chơi và 5 phút dự phòng", () => {
  const exact = { place: LIGHT_RIDES.snoopy, outbound: 2, wait: 3, dwell: 6, back: 4 };
  assert.equal(Schedule.gapTiming(gap, exact).returns, Schedule.minutes("14:55"));
  for (const field of ["outbound", "wait", "dwell", "back"]) {
    assert.equal(Schedule.gapTiming(gap, { ...exact, [field]: exact[field] + 1 }), null);
  }
  assert.equal(Schedule.gapTiming({ ...gap, now: gap.now + 1 }, exact), null);
  assert.equal(Schedule.gapTiming(gap, { ...exact, depart: gap.now - 1 }), null);
  assert.equal(Schedule.gapTiming(gap, { ...exact, wait: null }), null);
});

test("Suất diễn phải kịp cả giờ vào và giờ đi tiếp tới Minion", () => {
  const place = { key: "show", walkNode: gap.origin.walkNode, scheduled: true };
  const back = Walkways.minutes(place, gap.anchor, gap.crowded);
  const start = gap.now + 5;
  const dwell = gap.deadline - 5 - back - start;
  const options = slots => Schedule.gapOptions({ ...gap, candidates: [{ ...place, slots }] });
  assert.equal(options([{ start, dwell }]).length, 1);
  assert.equal(options([{ start: start - 1, dwell }, { start: start + 1, dwell }]).length, 0);
  assert.equal(options([]).length, 0);
});
