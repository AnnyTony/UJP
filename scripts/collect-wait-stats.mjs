// Collect USJ wait times (ThemeParks.wiki) and aggregate into stats/wait-history.json.
// Runs in GitHub Actions (schedule + workflow_dispatch + push to this script/workflow).
// Data lives on the orphan branch `stats-data` (never on main):
//   daily/YYYY-MM-DD.json  - raw valid samples per ride x JST hour (+ hadDown flag)
//   wait-history.json      - aggregated stats the UJP app lazy-loads
// Rules (plan-cuoi-tab-thong-ke.md):
//   - Only record waitTime when status === "OPERATING" and typeof waitTime === "number".
//     NEVER write 0 for DOWN / CLOSED / null / network error.
//   - Record hadDown=true when a ride returns status === "DOWN" at least once in that hour.
//   - Exit 0 on API failure (log it); the next run covers the gap.
//   - JST has no DST, so UTC+9 is exact.
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const API_URL = "https://api.themeparks.wiki/v1/entity/47f61fac-7586-41ac-ae80-61c9257cf33e/live";
const DATA_BRANCH = "stats-data";
const FIRST_SAMPLE_DAY = "2026-12-11";
const LAST_SAMPLE_DAY = "2026-12-24";
const CROWD_SAMPLE_KEYS = ["mario", "mine", "yoshi", "dream", "dinosaur"];
const NEAR_HOLIDAY = new Set(["2026-12-22", "2026-12-23", "2026-12-24"]);
const HOURS = Array.from({ length: 14 }, (_, i) => String(8 + i).padStart(2, "0")); // "08".."21"
const BLOCKS = { morning: ["08", "09"], midday: ["10", "11", "12", "13"], afternoon: ["14", "15", "16"], evening: ["17", "18", "19", "20", "21"] };

const repo = process.env.GITHUB_REPOSITORY || "AnnyTony/UJP";
const token = process.env.GITHUB_TOKEN || "";
const dryRun = process.argv.includes("--dry-run");

function log(...args) { console.log("[collect]", ...args); }
function run(cmd, cwd, opts = {}) {
  return execSync(cmd, { cwd, stdio: opts.quiet ? "pipe" : "inherit", encoding: "utf8" });
}
function jstNow() {
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000); // shift to JST, read UTC fields
  const date = now.toISOString().slice(0, 10);
  const hour = now.getUTCHours();
  const dayOfWeek = now.getUTCDay();
  return { date, hour, dayOfWeek };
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

// UUID -> app short key, parsed from stops.js ATTRACTIONS (same repo, main checkout).
function loadKeyMap() {
  const map = new Map();
  try {
    const src = readFileSync("stops.js", "utf8");
    const start = src.indexOf("const ATTRACTIONS = {");
    const end = src.indexOf("};", start);
    const block = src.slice(start, end);
    const re = /(\w+):\s*\{\s*name:\s*"([^"]+)",\s*id:\s*"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"/g;
    for (const m of block.matchAll(re)) map.set(m[3], m[1]);
  } catch (e) { log("key map parse skipped:", e.message); }
  return map;
}

async function fetchLive() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await fetch(API_URL, { signal: ctrl.signal, headers: { "User-Agent": "UJP-stats-collector/1.0" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data.liveData ?? [];
  } finally { clearTimeout(timer); }
}

function readJson(path) {
  try { return JSON.parse(readFileSync(path, "utf8")); } catch { return null; }
}

// ---- aggregation: daily/*.json -> wait-history.json ----
function aggregate(dataDir) {
  const dailyDir = join(dataDir, "daily");
  const files = existsSync(dailyDir) ? readdirSync(dailyDir).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort() : [];
  const days = [];
  // ride uuid -> { name, key, hours: { hh: { perDay: [{date, median, weight, down, observed}] } } }
  const rides = new Map();
  let weekendHolidayDays = 0;
  for (const file of files) {
    const dateStr = file.slice(0, 10);
    const doc = readJson(join(dailyDir, file));
    if (!doc?.rides) continue;
    days.push(dateStr);
    const dow = new Date(dateStr + "T12:00:00+09:00").getUTCDay();
    const w = weightFor(dateStr, dow);
    if (w >= 2.0) weekendHolidayDays++;
    for (const [uuid, ride] of Object.entries(doc.rides)) {
      if (!rides.has(uuid)) rides.set(uuid, { name: ride.name ?? null, key: ride.key ?? null, hours: {} });
      const target = rides.get(uuid);
      if (ride.name && !target.name) target.name = ride.name;
      if (ride.key && !target.key) target.key = ride.key;
      for (const [hh, cell] of Object.entries(ride.hours ?? {})) {
        const samples = Array.isArray(cell.samples) ? cell.samples.filter(n => typeof n === "number") : [];
        const down = cell.down === true;
        if (!samples.length && !down) continue;
        (target.hours[hh] ??= []).push({ date: dateStr, median: samples.length ? median(samples) : null, weight: w, down, observed: true });
      }
    }
  }
  const out = {
    version: 1,
    updatedAt: new Date().toISOString(),
    dateRange: days.length ? [days[0], days[days.length - 1]] : [],
    daysCollected: days.length,
    weekendHolidayDays,
    parkCurve: {},
    rides: {},
  };
  const keyMap = loadKeyMap();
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
        days: withMedian.length, relRatio: 0, downRate: round2(downDays / entries.length),
      };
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
      blocks[name] = { wMedian: Math.round(bw), p75: Math.round(bp), golden: dayMedian ? bw / dayMedian <= 0.75 : false };
    }
    out.rides[uuid] = {
      key: ride.key ?? keyMap.get(uuid) ?? null,
      name: ride.name,
      dayMedian: Math.round(dayMedian),
      bestHour: hourKeys[0], worstHour: hourKeys[hourKeys.length - 1],
      blocks, hours,
    };
  }
  // park curve from the 5 CROWD_SAMPLE rides (by app key)
  const uuidByKey = new Map([...keyMap.entries()].map(([uuid, key]) => [key, uuid]));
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
  const { date, hour } = jstNow();
  const hourStr = String(hour).padStart(2, "0");
  log(`JST now: ${date} ${hourStr}:xx (run)`);
  if (date < FIRST_SAMPLE_DAY || date > LAST_SAMPLE_DAY) {
    log("Outside the sample dates (2026-12-11 to 2026-12-24 JST). Nothing to do.");
    return;
  }
  if (hour < 8 || hour > 21) { log("Outside collection window (08-21 JST). Nothing to do."); return; }

  let live;
  try { live = await fetchLive(); }
  catch (e) { log("API fetch failed:", e.message, "— exiting 0, next run covers the gap."); return; }
  log(`Live items: ${live.length}`);

  const keyMap = loadKeyMap();
  // Prepare a worktree of the data branch (create orphan branch on first run).
  const workDir = join(tmpdir(), `ujp-stats-${Date.now()}`);
  mkdirSync(workDir, { recursive: true });
  const repoRoot = process.cwd();
  run("git fetch origin stats-data || true", repoRoot, { quiet: true });
  let branchExists = false;
  try { execSync("git show-ref --verify refs/remotes/origin/stats-data", { cwd: repoRoot, stdio: "pipe" }); branchExists = true; } catch { branchExists = false; }
  const wt = join(workDir, "data");
  if (branchExists) {
    run(`git worktree add "${wt}" stats-data`, repoRoot);
  } else {
    run(`git worktree add --detach "${wt}"`, repoRoot);
    run("git checkout --orphan stats-data", wt);
    run("git rm -rf .", wt, { quiet: true });
    run(`git -C "${wt}" config user.name "UJP Stats Bot"`, repoRoot);
    run(`git -C "${wt}" config user.email "stats-bot@users.noreply.github.com"`, repoRoot);
    writeFileSync(join(wt, "README.md"), "# UJP wait-time stats\n\nAuto-collected by `.github/workflows/collect-wait-stats.yml` (Muse, Part 1 of the Statistics tab plan).\n\n- `daily/YYYY-MM-DD.json` — raw valid wait-time samples per ride x JST hour.\n- `wait-history.json` — aggregated stats read by the UJP app (lazy-load).\n\nNever edit by hand; the Action rewrites these files every 15 minutes during park hours (08:00-22:00 JST).\n");
  }
  run(`git -C "${wt}" config user.name "UJP Stats Bot"`, repoRoot);
  run(`git -C "${wt}" config user.email "stats-bot@users.noreply.github.com"`, repoRoot);

  // Merge today's samples into daily/<date>.json
  const dailyDir = join(wt, "daily");
  mkdirSync(dailyDir, { recursive: true });
  const dailyPath = join(dailyDir, `${date}.json`);
  const doc = readJson(dailyPath) ?? { date, rides: {} };
  doc.date = date;
  let added = 0, downs = 0;
  for (const item of live) {
    const uuid = item?.id;
    const name = item?.name;
    if (!uuid || !name) continue;
    const status = item.status;
    const isSample = status === "OPERATING" && typeof item.queue?.STANDBY?.waitTime === "number";
    const isDown = status === "DOWN";
    if (!isSample && !isDown) continue; // CLOSED / no queue / null waitTime: record nothing, never write 0
    const cell = (doc.rides[uuid] ??= { name, key: keyMap.get(uuid) ?? null, hours: {} });
    if (name) cell.name = name;
    if (keyMap.get(uuid)) cell.key = keyMap.get(uuid);
    const slot = (cell.hours[hourStr] ??= { samples: [], down: false });
    if (isSample) {
      slot.samples.push(item.queue.STANDBY.waitTime);
      if (slot.samples.length > 8) slot.samples = slot.samples.slice(-8); // cap: retries/manual runs must not grow the hour unboundedly
      added++;
    } else if (isDown) {
      slot.down = true;
      downs++;
    }
  }
  if (added || downs) writeFileSync(dailyPath, JSON.stringify(doc, null, 1) + "\n");
  log(`Merged: +${added} samples, ${downs} DOWN flags into daily/${date}.json (hour ${hourStr})`);

  // Re-aggregate everything into wait-history.json
  const history = aggregate(wt);
  writeFileSync(join(wt, "wait-history.json"), JSON.stringify(history, null, 1) + "\n");
  log(`wait-history.json: ${Object.keys(history.rides).length} rides, ${history.daysCollected} day(s), range ${history.dateRange.join("..") || "-"}`);

  if (dryRun) { log("Dry run — not committing."); run(`git worktree remove --force "${wt}"`, repoRoot); return; }
  const status = execSync(`git -C "${wt}" status --porcelain`, { encoding: "utf8" }).trim();
  if (!status) { log("No changes to commit."); run(`git worktree remove --force "${wt}"`, repoRoot); return; }
  run(`git -C "${wt}" add -A`, repoRoot);
  run(`git -C "${wt}" commit -m "stats: collect ${date} ${hourStr}:xx JST"`, repoRoot);
  run(`git -C "${wt}" push origin stats-data`, repoRoot);
  log("Pushed to stats-data.");
  run(`git worktree remove --force "${wt}"`, repoRoot);
}

main().catch(e => { console.error("[collect] fatal:", e); process.exit(0); }); // never fail the Action on collector errors
