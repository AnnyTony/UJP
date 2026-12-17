// Collect USJ wait times (ThemeParks.wiki) and aggregate into wait-history.json.
// Runs in GitHub Actions (schedule + workflow_dispatch + push to this script/workflow).
// Data lives on the orphan branch `stats-data` (never on main):
//   daily/YYYY-MM-DD.json  - raw valid samples per ride x JST hour (+ hadDown flag)
//   wait-history.json      - aggregate and rolling backtest for cards and statistics
// Rules (plan-cuoi-tab-thong-ke.md):
//   - Only record waitTime when status === "OPERATING" and typeof waitTime === "number".
//     NEVER write 0 for DOWN / CLOSED / null / network error.
//   - Record hadDown=true when a ride returns status === "DOWN" at least once in that hour.
//   - Surface API and Git errors in GitHub Actions while keeping the last good data.
//   - JST has no DST, so UTC+9 is exact.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const API_URL = "https://api.themeparks.wiki/v1/entity/47f61fac-7586-41ac-ae80-61c9257cf33e/live";
const DATA_BRANCH = "stats-data";
const FIRST_SAMPLE_DAY = "2026-12-11";
const LAST_SAMPLE_DAY = "2026-12-24";
const CROWD_SAMPLE_KEYS = ["mario", "mine", "yoshi", "dream", "dinosaur"];
const NEAR_HOLIDAY = new Set(["2026-12-22", "2026-12-23", "2026-12-24"]);
const HOURS = Array.from({ length: 14 }, (_, i) => String(8 + i).padStart(2, "0")); // "08".."21"
const BLOCKS = { morning: ["08", "09"], midday: ["10", "11", "12", "13"], afternoon: ["14", "15", "16"], evening: ["17", "18", "19", "20", "21"] };

const dryRun = process.argv.includes("--dry-run");

function log(...args) { console.log("[collect]", ...args); }
function git(args, cwd = process.cwd()) {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}
function jstNow() {
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000); // shift to JST, read UTC fields
  const date = now.toISOString().slice(0, 10);
  const hour = now.getUTCHours();
  const minute = now.getUTCMinutes();
  return { date, hour, minute };
}
function weightFor(dateStr, dayOfWeek) {
  if (NEAR_HOLIDAY.has(dateStr)) return 3.0;
  if (dayOfWeek === 5 || dayOfWeek === 6 || dayOfWeek === 0) return 2.0;
  return 1.0;
}
function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
function weightedQuantile(pairs, q) {
  // pairs: [[value, weight], ...] -> weighted q-quantile (q in 0..1)
  if (!pairs.length) return null;
  const s = [...pairs].sort((a, b) => a[0] - b[0]);
  const total = s.reduce((t, [, w]) => t + w, 0);
  let acc = 0;
  for (const [v, w] of s) {
    acc += w;
    if (acc >= q * total) return v;
  }
  return s[s.length - 1][0];
}
function round2(x) { return Math.round(x * 100) / 100; }

// Each daily file keeps the original API UUIDs. Only the rollup groups variants.
function loadCatalog() {
  const keys = new Map();
  let jawsRedAlertId;
  try {
    const src = readFileSync("stops.js", "utf8");
    const start = src.indexOf("const ATTRACTIONS = {");
    const end = src.indexOf("};", start);
    const block = src.slice(start, end);
    const re = /(\w+):\s*\{\s*name:\s*"[^"]+",\s*id:\s*"([0-9a-f-]{36})"(?:,\s*redAlertId:\s*"([0-9a-f-]{36})")?/g;
    for (const [, key, uuid, redAlertId] of block.matchAll(re)) {
      keys.set(uuid, key);
      if (key === "jaws") jawsRedAlertId = redAlertId;
    }
  } catch (e) { log("key map parse skipped:", e.message); }
  return { keys, jawsRedAlertId };
}

async function fetchLive() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await fetch(API_URL, { signal: ctrl.signal, headers: { "User-Agent": "UJP-stats-collector/1.0" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data.liveData) || !data.liveData.length) throw new Error("No USJ live data in the API response");
    return data.liveData;
  } finally { clearTimeout(timer); }
}

function readJson(path) {
  try { return JSON.parse(readFileSync(path, "utf8")); } catch { return null; }
}

// Each entry is a single ride/hour/day, already merged across JAWS variants.
// Score before inserting the day's observation. No future samples or live factor.
function backtest(rides, days) {
  const eligible = new Set(days.slice(3));
  const tested = new Set();
  let points = 0, absoluteError = 0, within15 = 0, within30 = 0;
  for (const ride of rides.values()) {
    for (const entries of Object.values(ride.hours)) {
      const previous = [];
      for (const entry of entries) {
        if (entry.down || entry.median === null) continue;
        if (eligible.has(entry.date) && previous.length >= 2) {
          const prediction = Math.round(weightedQuantile(previous, 0.5));
          const error = Math.abs(prediction - entry.median);
          absoluteError += error;
          if (error <= 15) within15++;
          if (error <= 30) within30++;
          points++;
          tested.add(entry.date);
        }
        previous.push([entry.median, entry.weight]);
      }
    }
  }
  return {
    maeMinutes: points ? Math.round(absoluteError / points) : null,
    within15Pct: points ? Math.round(100 * within15 / points) : null,
    within30Pct: points ? Math.round(100 * within30 / points) : null,
    points, testDays: days.filter(date => tested.has(date))
  };
}

// ---- aggregation: daily/*.json -> wait-history.json ----
export function aggregate(dataDir, { keys, jawsRedAlertId } = loadCatalog()) {
  const dailyDir = join(dataDir, "daily");
  const files = existsSync(dailyDir) ? readdirSync(dailyDir).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort() : [];
  const days = [];
  const uuidByKey = new Map([...keys].map(([uuid, key]) => [key, uuid]));
  // Each canonical ride has one entry per date and hour, including during the JAWS handover.
  const rides = new Map();
  let weekendHolidayDays = 0;
  for (const file of files) {
    const dateStr = file.slice(0, 10);
    const doc = readJson(join(dailyDir, file));
    if (!doc?.rides) continue;
    const dow = new Date(dateStr + "T12:00:00+09:00").getUTCDay();
    const w = weightFor(dateStr, dow);
    const dailyRides = new Map();
    for (const [uuid, ride] of Object.entries(doc.rides)) {
      const redAlert = uuid === jawsRedAlertId;
      const key = redAlert ? "jaws" : keys.get(uuid) ?? ride.key ?? null;
      const id = uuidByKey.get(key) ?? uuid;
      if (!rides.has(id)) rides.set(id, { name: key === "jaws" ? "JAWS" : ride.name ?? null, key, hours: {} });
      if (!dailyRides.has(id)) dailyRides.set(id, {});
      const dailyHours = dailyRides.get(id);
      for (const hh of HOURS) {
        const cell = ride.hours?.[hh];
        if (!cell) continue;
        const samples = Array.isArray(cell.samples) ? cell.samples.filter(n => Number.isFinite(n) && n >= 0) : [];
        const down = cell.down === true;
        if (!samples.length && !down) continue;
        const combined = (dailyHours[hh] ??= { samples: [], down: false, redAlert: false });
        combined.samples.push(...samples);
        combined.down ||= down;
        combined.redAlert ||= redAlert && samples.length > 0;
      }
    }
    let hasWaits = false;
    for (const [id, dailyHours] of dailyRides) {
      const target = rides.get(id);
      for (const [hh, cell] of Object.entries(dailyHours)) {
        hasWaits ||= cell.samples.length > 0;
        (target.hours[hh] ??= []).push({ date: dateStr, median: median(cell.samples), weight: w,
          down: cell.down, redAlert: cell.redAlert });
      }
    }
    if (hasWaits) {
      days.push(dateStr);
      if (w >= 2.0) weekendHolidayDays++;
    }
  }
  const out = {
    version: 1,
    updatedAt: new Date().toISOString(),
    dateRange: days.length ? [days[0], days[days.length - 1]] : [],
    daysCollected: days.length,
    backtest: backtest(rides, days),
    weekendHolidayDays,
    parkCurve: {},
    rides: {},
  };
  for (const [uuid, ride] of rides) {
    const hours = {};
    const hourMedians = [];
    for (const hh of Object.keys(ride.hours).sort()) {
      const entries = ride.hours[hh];
      const withMedian = entries.filter(e => e.median !== null);
      if (!withMedian.length) continue;
      const pairs = withMedian.map(e => [e.median, e.weight]);
      const wMedian = weightedQuantile(pairs, 0.5);
      const p75 = weightedQuantile(pairs, 0.75);
      const vals = withMedian.map(e => e.median);
      const downDays = entries.filter(e => e.down).length;
      hours[hh] = {
        wMedian: Math.round(wMedian), p75: Math.round(p75),
        min: Math.min(...vals), max: Math.max(...vals),
        days: withMedian.length, sampleDates: withMedian.map(e => e.date),
        relRatio: 0, downDays, observedDays: entries.length, downRate: round2(downDays / entries.length),
      };
      if (withMedian.some(entry => entry.redAlert)) hours[hh].redAlert = true;
      hourMedians.push(wMedian);
    }
    if (!Object.keys(hours).length) continue;
    const dayMedian = median(hourMedians);
    for (const h of Object.values(hours)) h.relRatio = dayMedian ? round2(h.wMedian / dayMedian) : 0;
    const hourKeys = Object.keys(hours).sort((a, b) => hours[a].wMedian - hours[b].wMedian);
    const blocks = {};
    for (const [name, hhs] of Object.entries(BLOCKS)) {
      const present = hhs.filter(hh => hours[hh]);
      if (!present.length) continue;
      const bw = median(present.map(hh => hours[hh].wMedian));
      const bp = median(present.map(hh => hours[hh].p75));
      const days = new Set(present.flatMap(hh => hours[hh].sampleDates)).size;
      blocks[name] = { wMedian: Math.round(bw), p75: Math.round(bp), days,
        golden: days >= 3 && dayMedian > 0 && bw / dayMedian <= 0.75 };
      if (present.some(hh => hours[hh].redAlert)) blocks[name].redAlert = true;
    }
    out.rides[uuid] = {
      key: ride.key,
      name: ride.name,
      dayMedian: Math.round(dayMedian),
      bestHour: hourKeys[0], worstHour: hourKeys[hourKeys.length - 1],
      blocks, hours,
    };
  }
  // park curve from the 5 CROWD_SAMPLE rides (by app key)
  for (const hh of HOURS) {
    const vals = [];
    const p75s = [];
    for (const key of CROWD_SAMPLE_KEYS) {
      const uuid = uuidByKey.get(key);
      const h = uuid && out.rides[uuid]?.hours[hh];
      if (h) { vals.push(h.wMedian); p75s.push(h.p75); }
    }
    if (vals.length) out.parkCurve[hh] = { wMedian: Math.round(median(vals)), p75: Math.round(median(p75s)) };
  }
  return out;
}

// ---- main ----
async function main() {
  const { date, hour, minute } = jstNow();
  const hourStr = String(hour).padStart(2, "0");
  const slot = hourStr + ":" + String(Math.floor(minute / 15) * 15).padStart(2, "0");
  log(`JST now: ${date} ${hourStr}:xx (run)`);
  if (date < FIRST_SAMPLE_DAY || date > LAST_SAMPLE_DAY) {
    log("Outside the sample dates (2026-12-11 to 2026-12-24 JST). Nothing to do.");
    return;
  }
  if (hour < 8 || hour > 21) { log("Outside collection window (08-21 JST). Nothing to do."); return; }

  // Prepare a worktree of the data branch (create orphan branch on first run).
  git(["fetch", "--prune", "origin"]);
  const dataRef = "refs/remotes/origin/" + DATA_BRANCH;
  const result = spawnSync("git", ["show-ref", "--verify", "--quiet", dataRef]);
  if (result.status !== 0 && result.status !== 1) throw result.error ?? new Error("Could not check the data branch");
  const base = result.status === 0 ? git(["rev-parse", dataRef]).trim() : "";
  if (base && hasSampleSlot(base, date, slot)) {
    log("Slot " + slot + " already has a wait sample.");
    return;
  }
  const live = await fetchLive();
  log(`Live items: ${live.length}`);
  const catalog = loadCatalog();
  const workDir = mkdtempSync(join(tmpdir(), "ujp-stats-"));
  const wt = join(workDir, "data");
  let attached = false;
  try {
    git(["worktree", "add", "--detach", wt, base || "HEAD"]);
    attached = true;
    if (!base) {
      git(["switch", "--orphan", DATA_BRANCH], wt);
      writeFileSync(join(wt, "README.md"), "# UJP wait-time stats\n\n`daily/` holds samples by JST day. `wait-history.json` holds the aggregate used in UJP.\n");
    }
    if (!collectInto(wt, live, catalog, date, hourStr, slot)) {
      // A second collector may have published the same interval while this one was running.
      git(["fetch", "origin"]);
      if (!hasSampleSlot(dataRef, date, slot)) throw new Error("Could not publish stats-data");
      log("Another collector already published slot " + slot + ".");
    }
  } finally {
    if (attached) git(["worktree", "remove", "--force", wt]);
    rmdirSync(workDir);
  }
}

function hasSampleSlot(ref, date, slot) {
  const entry = ref + ":daily/" + date + ".json";
  const exists = spawnSync("git", ["cat-file", "-e", entry], { stdio: "ignore" });
  if (exists.error) throw exists.error;
  if (exists.status !== 0) return false;
  return Boolean(JSON.parse(git(["show", entry])).sampleSlots?.[slot]);
}

function collectInto(wt, live, catalog, date, hourStr, slot) {
  const dailyDir = join(wt, "daily");
  mkdirSync(dailyDir, { recursive: true });
  const dailyPath = join(dailyDir, `${date}.json`);
  const doc = existsSync(dailyPath) ? JSON.parse(readFileSync(dailyPath, "utf8")) : { date, rides: {} };
  const previous = JSON.stringify(doc);
  doc.date = date;
  let added = 0, downs = 0;
  for (const item of live) {
    const uuid = item?.id;
    const name = item?.name;
    if (!uuid || !name) continue;
    const status = item.status;
    const wait = item.queue?.STANDBY?.waitTime;
    const isSample = status === "OPERATING" && Number.isFinite(wait) && wait >= 0;
    const isDown = status === "DOWN";
    if (!isSample && !isDown) continue; // CLOSED / no queue / null waitTime: record nothing, never write 0
    const key = catalog.keys.get(uuid);
    const cell = (doc.rides[uuid] ??= { name, key: key ?? null, hours: {} });
    if (name) cell.name = name;
    if (key) cell.key = key;
    const hour = (cell.hours[hourStr] ??= { samples: [], down: false });
    if (isSample) {
      hour.samples.push(wait);
      if (hour.samples.length > 8) hour.samples = hour.samples.slice(-8);
      added++;
    } else if (!hour.down) {
      hour.down = true;
      downs++;
    }
  }
  if (added) (doc.sampleSlots ??= {})[slot] = new Date().toISOString();
  if (JSON.stringify(doc) === previous) {
    log("No new observations. The published data and its timestamp stay as they are.");
    return true;
  }
  writeFileSync(dailyPath, JSON.stringify(doc, null, 1) + "\n");
  log(`Merged: +${added} samples, ${downs} DOWN flags into daily/${date}.json (hour ${hourStr})`);

  // Re-aggregate everything into wait-history.json
  const history = aggregate(wt, catalog);
  writeFileSync(join(wt, "wait-history.json"), JSON.stringify(history, null, 1) + "\n");
  log(`wait-history.json: ${Object.keys(history.rides).length} rides, ${history.daysCollected} day(s), range ${history.dateRange.join("..") || "-"}`);

  if (dryRun) { log("Dry run — no commit or push."); return true; }
  git(["add", "-A"], wt);
  git(["-c", "user.name=UJP Stats Bot", "-c", "user.email=stats-bot@users.noreply.github.com", "commit", "-m", `stats: collect ${date} ${hourStr}:xx JST`], wt);
  const pushed = spawnSync("git", ["push", "origin", "HEAD:refs/heads/" + DATA_BRANCH], { cwd: wt, stdio: "inherit" });
  if (pushed.error) throw pushed.error;
  if (pushed.status !== 0) return false;
  log("Pushed to stats-data, slot " + slot + ".");
  return true;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(e => { console.error("[collect] fatal:", e); process.exitCode = 1; });
}
