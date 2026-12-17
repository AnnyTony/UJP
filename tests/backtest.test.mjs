import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { aggregate } from "../scripts/collect-wait-stats.mjs";

function history(t) {
  const dir = mkdtempSync(join(tmpdir(), "ujp-backtest-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "daily"));
  const catalog = { keys: new Map([["shark", "jaws"]]), jawsRedAlertId: "red" };
  return {
    put(day, rides) {
      const entries = Object.entries(rides).map(([id, hours]) => [id, { name: id, hours }]);
      writeFileSync(join(dir, "daily", "2026-12-" + day + ".json"), JSON.stringify({ rides: Object.fromEntries(entries) }));
    },
    read: () => aggregate(dir, catalog).backtest
  };
}
const sample = (...samples) => ({ samples });

test("Kiểm chứng từng giờ từ ngày thứ tư, giữ số 0, loại giờ DOWN và giờ thiếu hai ngày trước", t => {
  const { put, read } = history(t);
  put(11, { a: { "08": sample(0), 10: sample(40) } });
  put(12, { a: { "08": sample(0), 10: sample(40), 11: sample(10) } });
  put(13, { a: { 10: sample(50), 11: { samples: [45], down: true } } });
  assert.deepEqual(read(), { points: 0, testDays: [], maeMinutes: null, within15Pct: null, within30Pct: null });
  put(14, { a: { "08": sample(10, 20), 10: sample(70), 11: sample(215) } });
  assert.deepEqual(read(), { points: 2, testDays: ["2026-12-14"], maeMinutes: 23, within15Pct: 50, within30Pct: 100 });
  put(15, { a: { "08": { samples: [90], down: true }, 10: sample(null, -1) } });
  put(16, { a: { 10: sample(85) } });
  assert.deepEqual(read(), { points: 3, testDays: ["2026-12-14", "2026-12-16"], maeMinutes: 30, within15Pct: 33, within30Pct: 67 });
});

test("Gộp hai bản JAWS trước khi lấy trung vị, dùng đúng trọng số và không đưa ngày đang đo vào dự đoán", t => {
  const { put, read } = history(t);
  put(13, { shark: { 17: sample(10) } }); // Chủ nhật, trọng số 2
  put(14, { shark: { 17: sample(60) } });
  put(15, { red: { 17: sample(70) } });
  put(16, { shark: { 17: sample(30) }, red: { 17: sample(70) } });
  // Trước 16/12, wMedian = 10. Trung vị thật của 16/12 là 50.
  assert.deepEqual(read(), { points: 1, testDays: ["2026-12-16"], maeMinutes: 40, within15Pct: 0, within30Pct: 0 });
});
