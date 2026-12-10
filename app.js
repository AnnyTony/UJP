"use strict";

const $ = id => document.getElementById(id);
const SRI = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
const LEAFLET_CDN = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js";
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const STORAGE_KEY = "ujp-usj:" + new URL(".", location.href).pathname + ":" + TRIP_DATE;
const PROGRESS_KEY = STORAGE_KEY + ":3.4";
const CALIBRATE = new URLSearchParams(location.search).get("calibrate") === "1";
const BY_ID = new Map(STOPS.map(stop => [stop.id, stop]));
const STOP_KEYS = new Set([...STOPS.map(stop => String(stop.id)), CHRISTMAS_VISIT.key, HARRY_EVENING_VISIT.key, NINTENDO_EVENING_VISIT.key]);
const REST_CHOICES = [0, 15, 30];
const PIN_EXTRAS = new Set(["hippogriff", "minionsWinter", "parade", "christmas"]);
const WAIT_CHART_MAX = 10;
const NINTENDO_LOCKED = "🔒 Chỉ dùng khi đang ở trong khu Nintendo";
const EXPRESS_DOWN_HELP = "Trò tạm ngưng thường mở lại trong ngày. Nếu trùng khung vé Express, hỏi nhân viên USJ về việc đi bù khi mở lại hoặc đổi trò. App kiểm tra lại mỗi 5 phút.";
const LABELS = {
  "express-timed": "Express hẹn giờ",
  "express-anytime": "Express linh hoạt",
  "non-express": "Không dùng Express",
  event: "Sự kiện"
};
const PLAN_TEXT = {
  A: "Giữ chỗ diễu hành sau bữa trưa. Minion → Hollywood → Gramercy → JAWS buổi tối.",
  B: "Show trong nhà ở Hollywood 13:50–14:50 → Minion 15:00 → JAWS nếu mở → show Giáng sinh."
};
const PLANNED_EVENTS = { parade: "14:00", christmas: "17:30" };
const VIEWS = ["map", "timeline", "prepare"];
const CLOCK = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Tokyo", hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit"
});
const DISTANCE_FORMAT = new Intl.NumberFormat("vi-VN");

let toastTimer;
let state = loadState();
let visits = [];
let nextStop = null;
let detail = null;
let detailTrigger = null;
let expressStop = null;
let currentView;
let installPrompt = null;
let offlineReady = false;
let displayedSchedule = "";
let preview = null;
let previewRest = 0;
let rescueOriginPicked = false;
let pendingImport = null;
let waitFilter = "route";

let map = null;
let leaflet = null;
let tileLayer = null;
let route = null;
let userDot = null;
let accuracyCircle = null;
let tileHasError = false;
let offlineMapLoaded = false;
const pins = new Map();
let mapFilter = "itinerary";
let amenityLayer = null;
let guidanceLine = null;
let guidanceMarker = null;
let guidance = null;
let amenityLayerKey = "";
let nearbySnapshot = "";
let mapResizeTimer;

let watchId = null;
let gpsSession = 0;
let gpsStatus = "off";
let gpsPosition = null;
let gpsError = "";

function blankState() {
  return {
    plan: "A", done: [], passed: {}, skipped: [], finished: {}, notes: {}, prepared: [], skipOllivanders: false,
    evening: "", parade: "", christmas: "", gate: "", adjustment: null
  };
}

function validTime(value) {
  return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : "";
}

function enteredTime(input) {
  const value = input.value.trim();
  const match = /^(\d{1,2}):?(\d{2})$/.exec(value);
  return match ? validTime(match[1].padStart(2, "0") + ":" + match[2]) : "";
}

function readProgress(stored) {
  const done = Array.isArray(stored.done) ? [...new Set(stored.done.filter(key => STOP_KEYS.has(key)))] : [];
  const skipped = Array.isArray(stored.skipped)
    ? [...new Set(stored.skipped.filter(key => STOP_KEYS.has(key) && !done.includes(key)))] : [];
  const finished = Object.fromEntries(done.flatMap(key => {
    const entry = stored.finished?.[key];
    if (!validTime(entry?.time)) return [];
    const wait = Number.isInteger(entry.wait) && entry.wait >= 0 && entry.wait <= 240 ? entry.wait : null;
    const standby = Number.isFinite(entry.standby) && entry.standby > 0 ? entry.standby : null;
    return [[key, { time: entry.time, wait, standby }]];
  }));
  const plan = stored.plan === "B" ? "B" : "A";
  const passed = Object.fromEntries(Object.entries(stored.passed ?? {}).filter(([key, source]) =>
    STOP_KEYS.has(key) && done.includes(source) && key !== source && !done.includes(key) && !skipped.includes(key)));
  return {
    plan, done, passed, skipped, finished, skipOllivanders: stored.skipOllivanders === true,
    evening: validTime(stored.evening), gate: validTime(stored.gate),
    parade: validTime(stored.parade), christmas: validTime(stored.christmas),
    adjustment: readAdjustment(stored.adjustment, plan)
  };
}

function readAdjustment(value, plan) {
  if (value?.plan !== plan || !Number.isInteger(value.start) || value.start < 0 || value.start >= 1440
      || !REST_CHOICES.includes(value.rest) || !Array.isArray(value.rows) || value.rows.length > STOP_KEYS.size) return null;
  const fields = ["arrival", "start", "end", "originalStart", "walk", "express", "dwell", "gateQueue", "gap", "late", "deadline", "earliest", "trim"];
  const rows = [];
  const used = new Set();
  for (const row of value.rows) {
    if (!STOP_KEYS.has(row?.key) || used.has(row.key) || typeof row.original !== "string" || row.original.length > 35
        || !Number.isInteger(row.arrival) || !Number.isInteger(row.originalStart)
        || (!row.excluded && (!Number.isInteger(row.start) || !Number.isInteger(row.end)))
        || fields.some(key => row[key] != null && (!Number.isInteger(row[key]) || row[key] < 0 || row[key] > 3000))) return null;
    used.add(row.key);
    const timing = Object.fromEntries(fields.filter(key => row[key] != null).map(key => [key, row[key]]));
    rows.push({ ...timing, key: row.key, original: row.original, excluded: row.excluded === true,
      anchor: row.anchor === true, reason: ["late", "closing", "wonderland"].includes(row.reason) ? row.reason : "",
      previousKey: STOP_KEYS.has(row.previousKey) ? row.previousKey : "",
      moved: row.moved === true, movedFor: STOP_KEYS.has(row.movedFor) ? row.movedFor : "" });
  }
  return {
    plan, start: value.start, rest: value.rest, rows, fromGPS: value.fromGPS === true,
    model: value.model === 4 ? 4 : 1, rescue: value.rescue === true,
    past: Array.isArray(value.past) ? [...new Set(value.past.filter(key => STOP_KEYS.has(key)))] : [],
    fromKey: STOP_KEYS.has(value.fromKey) ? value.fromKey : "",
    walk: Number.isInteger(value.walk) && value.walk >= 0 && value.walk <= 1500 ? value.walk : 0
  };
}

function loadState() {
  try {
    const stored = JSON.parse(localStorage.getItem(PROGRESS_KEY)
      ?? localStorage.getItem(STORAGE_KEY + ":3.3") ?? localStorage.getItem(STORAGE_KEY + ":3.2")
      ?? localStorage.getItem(STORAGE_KEY + ":3.1")
      ?? localStorage.getItem(STORAGE_KEY)) ?? {};
    return {
      ...readProgress(stored),
      notes: stored.notes && typeof stored.notes === "object" ? stored.notes : {},
      prepared: Array.isArray(stored.prepared) ? stored.prepared.filter(key => typeof key === "string") : []
    };
  } catch {
    return blankState();
  }
}

function saveState() {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(state));
  } catch {
    toast("Thiết bị chưa lưu được. Thay đổi chỉ giữ trong phiên này.");
  }
}

function eventTime(key) {
  if (state[key]) return { time: state[key], source: "Đã nhập tay" };
  const start = Live.showtimes(ATTRACTIONS[key], TRIP_DATE)[0];
  if (start) return { time: Live.jstTime(start), source: "Lịch 25/12 từ API" };
  return { time: PLANNED_EVENTS[key], source: "Dự kiến" };
}

function timeRange(start, minutes) {
  return start + "–" + Live.jstTime(atJapanTime(start) + minutes * 60000);
}

function originalRoute() {
  const scheduled = PLAN_ROUTES[state.plan].map(entry => {
    const base = BY_ID.get(entry?.locationId ?? entry);
    const stop = typeof entry === "number" ? base : { ...base, ...entry };
    const visit = { ...stop, ...stop.planOverrides?.[state.plan], key: stop.key ?? String(stop.id) };
    if (visit.id === 9) visit.time = timeRange(eventTime("parade").time, 40);
    if (visit.id === 11) visit.time = timeRange(eventTime("christmas").time, 30);
    if (visit.id === 5 && state.skipOllivanders) {
      visit.name = "Harry Potter (Forbidden Journey & Ăn trưa)";
      visit.dwellMinutes -= OLLIVANDERS_MINUTES;
      visit.minDwell -= OLLIVANDERS_MINUTES;
      visit.tips = visit.tipsWithoutOllivanders;
    }
    return visit;
  });
  const eveningStart = scheduled.findIndex(visit => visit.id === (state.plan === "A" ? 11 : 7));
  const evening = scheduled.splice(eveningStart);
  if (state.evening) {
    evening.push({ ...BY_ID.get(3), ...NINTENDO_EVENING_VISIT, time: state.evening });
  }
  evening.sort((a, b) => a.time.slice(0, 5).localeCompare(b.time.slice(0, 5)));
  return [...scheduled, ...evening].map((visit, index) => ({ ...visit, number: index + 1 }));
}

function routeVisits() {
  const original = originalRoute();
  if (!state.adjustment) return original;
  const byKey = new Map(original.map(visit => [visit.key, visit]));
  const active = state.adjustment.rows.flatMap(row => {
    const visit = byKey.get(row.key);
    if (!visit || isDone(visit) || isSkipped(visit)) return [];
    const time = row.excluded ? row.original : Schedule.clock(row.start) + "–" + Schedule.clock(row.end);
    return [{ ...visit, time, forecast: row }];
  });
  const activeKeys = new Set(active.map(visit => visit.key));
  const past = new Set(state.adjustment.past ?? []);
  const history = original.filter(visit => isDone(visit) || (past.has(visit.key) && !isSkipped(visit)))
    .map(visit => isDone(visit) ? visit : { ...visit, forecast: { reason: "past", excluded: true } });
  const ordered = [
    ...history, ...active,
    ...original.filter(visit => !isDone(visit) && !isSkipped(visit) && !past.has(visit.key) && !activeKeys.has(visit.key))
  ];
  for (const visit of original.filter(isSkipped)) ordered.splice(visit.number - 1, 0, visit);
  return ordered.map((visit, index) => ({ ...visit, number: index + 1 }));
}

function renderTimes() {
  if ($("evening-time") !== document.activeElement) $("evening-time").value = state.evening;
  $("clear-evening").disabled = !state.evening;
  for (const key of Object.keys(PLANNED_EVENTS)) {
    const value = eventTime(key);
    const input = $(key + "-time");
    if (input !== document.activeElement) input.value = value.time;
    setText(key + "-source", value.source);
    $("clear-" + key).disabled = !state[key];
  }
  displayedSchedule = eventTime("parade").time + "/" + eventTime("christmas").time;
}

function setText(id, value) {
  const element = $(id);
  if (element.textContent !== value) element.textContent = value;
}

function optionalText(id, value) {
  setText(id, value);
  $(id).hidden = !value;
}

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.classList.add("icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(svg.namespaceURI, "use");
  use.setAttribute("href", "#i-" + name);
  svg.append(use);
  return svg;
}

function element(tag, className, content) {
  const node = document.createElement(tag);
  node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function toast(message) {
  optionalText("toast", message);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 3300);
}

function isDone(visit) {
  return state.done.includes(visit.key) || isPassed(visit);
}

function isPassed(visit) {
  return Boolean(state.passed[visit.key]);
}

function isSkipped(visit) {
  return state.skipped.includes(visit.key);
}

function crowdLevel(minutes) {
  if (minutes < 30) return { label: "Thưa", tone: "low" };
  if (minutes < 60) return { label: "Vừa", tone: "medium" };
  if (minutes < 100) return { label: "Đông", tone: "high" };
  return { label: "Rất đông", tone: "peak" };
}

function crowdEstimate() {
  const waits = CROWD_SAMPLE.map(key => Live.wait(ATTRACTIONS[key]).minutes).filter(value => value !== null);
  if (!waits.length) return null;
  const average = Math.round(waits.reduce((total, wait) => total + wait, 0) / waits.length);
  const level = crowdLevel(average);
  return { ...level, text: level.label + " · Trung bình " + average + " phút, cao nhất " + Math.max(...waits) + " phút" };
}

function liveBadge(activity, compact = false) {
  const { minutes, status, label } = Live.wait(activity);
  const old = minutes !== null && !Live.isFresh();
  const count = minutes === null ? "" : (old ? "Đã lưu " : "") + minutes + " phút";
  const todaySlots = minutes === null ? Live.showtimes(activity, Live.jstDate()) : [];
  const next = todaySlots.find(start => start >= Date.now());
  const schedule = next ? "Suất tiếp " + Live.jstTime(next) + " giờ Nhật"
    : todaySlots.length ? "Đã hết suất hôm nay" : "";
  if (compact && minutes === null && !status && !schedule) return null;
  const availableLabel = status ? label : schedule ? "" : label;
  const parts = compact ? [activity.name, count, availableLabel, schedule]
    : [availableLabel, count && ("Hàng thường " + count.toLowerCase()), schedule];
  const badge = element("span", "live-badge", parts.filter(Boolean).join(" · "));
  badge.dataset.status = old ? "OLD" : status ?? "";
  if (minutes !== null) badge.append(" · ", crowdTag(minutes));
  return badge;
}

function crowdTag(minutes) {
  const level = crowdLevel(minutes);
  const tag = element("span", "crowd-tag", level.label);
  tag.dataset.tone = level.tone;
  return tag;
}

function expressBadge(visit, key, ratio, old) {
  const activity = ATTRACTIONS[key];
  const { status, minutes, label } = Live.wait(activity);
  const actual = Schedule.EXPRESS_SOURCE[visit.id] === key ? state.finished[visit.key]?.wait : null;
  const parts = [
    activity.name,
    actual != null ? "Chờ Express thực tế " + actual + " phút"
      : status === "OPERATING" || !status ? "Express ~" + Schedule.estimateExpress(minutes, ratio) + " phút (ước tính)" : "",
    minutes != null ? "Hàng thường " + minutes + " phút" + (old ? " (đã lưu)" : "") : "",
    label
  ];
  const badge = element("span", "live-badge express-wait", parts.filter(Boolean).join(" · "));
  badge.dataset.status = old && minutes != null ? "OLD" : status ?? "";
  if (minutes != null) badge.append(" · ", crowdTag(minutes));
  return badge;
}

function renderWaitChart() {
  const active = visits.filter(visit => !isSkipped(visit) && !visit.forecast?.excluded);
  const include = key => !PIN_EXTRAS.has(key) && !(state.skipOllivanders && key === "ollivanders");
  const routeRides = new Set(active.flatMap(visit => visit.activities ?? []).filter(include));
  const upcoming = new Set(active.filter(visit => !isDone(visit)).flatMap(visit => visit.activities ?? []).filter(include));
  const busy = waitFilter === "busy";
  const keys = busy ? Object.keys(ATTRACTIONS) : [...upcoming];
  const rows = keys.map(key => ({ key, activity: ATTRACTIONS[key], ...Live.wait(ATTRACTIONS[key]) }));
  const shown = busy
    ? rows.filter(row => row.minutes !== null).sort((a, b) => b.minutes - a.minutes
      || a.activity.name.localeCompare(b.activity.name, "vi")).slice(0, WAIT_CHART_MAX)
    : rows.filter(row => row.status);
  const chart = $("wait-chart");
  chart.hidden = !shown.length;
  chart.setAttribute("aria-label", busy ? "10 trò có giờ chờ lâu nhất" : "Giờ chờ theo thứ tự lịch trình");
  chart.replaceChildren(...shown.map(row => {
    const item = element("li", "wait-row");
    const header = element("div", "wait-row-label");
    header.append(element("strong", "", row.activity.name), element("span", "wait-row-minutes", row.minutes != null ? row.minutes + " phút" : "—"));
    item.append(header);
    const summary = element("div", "wait-row-summary");
    if (row.minutes != null) {
      const track = element("div", "wait-track");
      track.setAttribute("aria-hidden", "true");
      const fill = element("div", "wait-fill");
      fill.dataset.tone = crowdLevel(row.minutes).tone;
      fill.style.width = Math.min(row.minutes / 180 * 100, 100) + "%";
      track.append(fill);
      summary.append(track);
    }
    const level = row.minutes == null ? null : crowdLevel(row.minutes);
    const status = element("span", "wait-row-status", level ? row.label + " · " + level.label : row.label);
    status.dataset.tone = level?.tone ?? "down";
    summary.append(status);
    if (busy && !routeRides.has(row.key)) summary.append(element("span", "wait-outside", "Ngoài tuyến"));
    item.append(summary);
    return item;
  }));
}

function mapWait(visit) {
  const entries = (visit.activities ?? []).filter(key => !PIN_EXTRAS.has(key))
    .map(key => Live.wait(ATTRACTIONS[key]));
  const available = entries.filter(entry => entry.minutes != null);
  if (available.length) {
    const minutes = Math.max(...available.map(entry => entry.minutes));
    return { text: minutes + "′", detail: "Hàng thường " + minutes + " phút",
      tone: crowdLevel(minutes).tone };
  }
  if (entries.length && entries.every(entry => entry.status === "DOWN")) {
    return { text: "Dừng", detail: "Tạm dừng", tone: "down" };
  }
  return null;
}

function refreshPinWaits() {
  const old = !Live.isFresh();
  for (const visit of visits) {
    const node = pins.get(visit.key)?.marker.getElement();
    if (!node) continue;
    const badge = node.querySelector(".pin-wait");
    const wait = mapWait(visit);
    badge.hidden = !wait;
    if (wait) {
      badge.textContent = wait.text;
      badge.dataset.tone = wait.tone;
      badge.dataset.stale = String(old);
    }
    node.setAttribute("aria-label", "Điểm " + visit.number + " · " + visit.shortName
      + (wait ? " · " + wait.detail + (old ? " đã lưu" : "") : ""));
  }
}

function activityRow(key) {
  const activity = ATTRACTIONS[key];
  const item = element("li", "activity-item");
  const title = element("div", "activity-heading");
  title.append(element("strong", "", activity.name));
  if (key === "ollivanders" && state.skipOllivanders) {
    item.classList.add("activity-cut");
    title.append(element("span", "data-source", "Đã bỏ khỏi lịch"));
    const restore = element("button", "button", "Hoàn tác bỏ Ollivanders");
    restore.type = "button";
    restore.addEventListener("click", toggleOllivanders);
    item.append(title, restore);
    return item;
  }
  if (activity.id || activity.fallbackName) title.append(liveBadge(activity));
  item.append(title);
  if (activity.hint) item.append(element("p", "", activity.hint));

  const today = Live.jstDate();
  const tripTimes = Live.showtimes(activity, TRIP_DATE);
  const todayTimes = today === TRIP_DATE ? [] : Live.showtimes(activity, today);
  if (tripTimes.length) item.append(element("p", "showtimes", "Suất 25/12 · " + tripTimes.map(Live.jstTime).join(", ") + " giờ Nhật"));
  if (todayTimes.length) item.append(element("p", "showtimes", "Suất hôm nay (" + today.slice(8)
    + "/" + today.slice(5, 7) + ") · " + todayTimes.map(Live.jstTime).join(", ") + " giờ Nhật"));
  return item;
}

function renderAlternatives() {
  const groups = [
    { name: "Buổi sáng ở Wonderland", at: 2, activities: BY_ID.get(2).activities },
    { name: "Sau Forbidden Journey", at: 5, activities: ["ollivanders"] },
    { name: "Show trong nhà ở Hollywood", at: 10, activities: [...INDOOR_SHOWS, "cinema"] },
    { name: "Khi có khoảng trống", activities: ["minionsWinter", "rock", "discover"] }
  ];
  $("alternatives-list").replaceChildren(...groups.map(group => {
    const section = element("section", "activity-group");
    const visit = visits.find(item => item.id === group.at);
    const title = element("h3", "", group.name);
    if (visit) title.append(" ", element("span", "data-source", visit.time));
    const list = element("ul", "activity-list");
    list.append(...group.activities.map(activityRow));
    section.append(title, list);
    return section;
  }));
  $("skipped-rides").replaceChildren(...["dream", "dinosaur", "hippogriff"].map(activityRow));
  $("closed-rides").replaceChildren(activityRow("waterworld"));
}

function renderDetailLive() {
  const keys = detail?.activities ?? [];
  const crowd = crowdEstimate();
  $("detail-live").hidden = !detail || (!keys.length && !crowd);
  if ($("detail-live").hidden) return;
  setText("detail-live-summary", Live.summary() + " · Giờ chờ của hàng thường");
  optionalText("detail-crowd", crowd?.text ?? "");
  $("detail-activities").replaceChildren(...keys.map(activityRow));
}

function renderLive() {
  setText("live-summary", Live.summary());
  setText("alternatives-source", Live.summary() + " · Giờ chờ của hàng thường");
  optionalText("crowd-estimate", crowdEstimate()?.text ?? "");
  renderWaitChart();
  const ratio = Schedule.waitRatio(state.finished);
  const old = !Live.isFresh();
  for (const container of document.querySelectorAll(".timeline-live")) {
    const key = container.closest("[data-visit]").dataset.visit;
    const visit = visits.find(item => item.key === key);
    const rides = Schedule.EXPRESS_RIDES[visit.id];
    if (rides) {
      const badges = rides.map(item => expressBadge(visit, item, ratio, old));
      if (ticketWindow(visit) && rides.some(item => Live.wait(ATTRACTIONS[item]).status === "DOWN")) {
        badges.push(element("span", "express-downtime", EXPRESS_DOWN_HELP));
      }
      container.replaceChildren(...badges);
    } else container.replaceChildren(...visit.activities.map(item => liveBadge(ATTRACTIONS[item], true)).filter(Boolean));
  }
  refreshPinWaits();
  renderAlternatives();
  renderDetailLive();
}

function onLiveUpdate() {
  const schedule = eventTime("parade").time + "/" + eventTime("christmas").time;
  if (displayedSchedule !== schedule) renderRoute();
  else {
    renderTimes();
    renderLive();
    renderAdjustment();
    updateWalkingEstimate();
    renderNearby();
    renderGuidance();
  }
}

function renderPreparation() {
  const checks = [...document.querySelectorAll("[data-prepare]")];
  for (const input of checks) input.checked = state.prepared.includes(input.dataset.prepare);
  setText("prepare-count", "Đã chuẩn bị " + checks.filter(input => input.checked).length + "/" + checks.length + " mục");
}

function latestCompletion(route, start) {
  const applicable = route.filter(visit => state.done.includes(visit.key)
    && Schedule.minutes(state.finished[visit.key]?.time) <= start);
  applicable.sort((a, b) => Schedule.minutes(state.finished[a.key].time) - Schedule.minutes(state.finished[b.key].time)
    || state.done.indexOf(a.key) - state.done.indexOf(b.key));
  return applicable.at(-1) ?? route.filter(visit => state.done.includes(visit.key) && !state.finished[visit.key]).at(-1);
}

function gpsOrigin() {
  if (!gpsPosition || gpsPosition.accuracy > 100) return null;
  const location = { lat: gpsPosition.latitude, lng: gpsPosition.longitude };
  const walkNode = Walkways.nearest(location, 115);
  return walkNode ? { ...location, walkNode } : null;
}

function calculate(start, rest = 0, fromKey = "", rescue = false) {
  const route = originalRoute();
  const anchor = (fromKey && route.find(visit => visit.key === fromKey)) || latestCompletion(route, start);
  const gps = fromKey ? null : gpsOrigin();
  const origin = gps ?? anchor ?? route[0];
  const harry = route.find(visit => visit.id === 5 && !isDone(visit) && !isSkipped(visit));
  const atHarry = gps && harry && start >= Schedule.minutes(harry.time) && Walkways.distance(gps, harry) <= 90;
  const reference = state.adjustment?.plan === state.plan && visits.length ? visits : route;
  const cutoff = atHarry ? harry : anchor && (rescue || isDone(anchor)) ? anchor : null;
  const anchorIndex = cutoff ? reference.findIndex(visit => visit.key === cutoff.key) : -1;
  const past = anchorIndex < 0 ? [] : reference.slice(0, anchorIndex)
    .filter(visit => !isDone(visit) && !isSkipped(visit)).map(visit => visit.key);
  const upcoming = route.filter(visit => !isDone(visit) && !isSkipped(visit) && !past.includes(visit.key));
  const waits = Object.fromEntries(Object.values(Schedule.EXPRESS_SOURCE)
    .map(key => [key, Live.wait(ATTRACTIONS[key]).minutes]));
  const crowded = crowdedWalk();
  const currentStop = rescue && anchor && !isDone(anchor) && start >= Schedule.minutes(anchor.time) ? anchor : null;
  const result = Schedule.optimize(upcoming,
    { start, rest, origin, inProgress: currentStop?.key ?? (atHarry ? harry.key : "") },
    { waits, finished: state.finished, crowded, gateArrival: Schedule.minutes(state.gate) || null });
  return { plan: state.plan, model: 4, start, rest, fromKey: gps ? "" : origin.key, fromGPS: Boolean(gps), rescue,
    rows: result.rows, walk: result.walk, past };
}

function applyAdjustment(result) {
  state.adjustment = result;
  saveState();
  renderRoute();
}

function updateAdjustedRoute() {
  const current = state.adjustment;
  if (current) {
    const found = originalRoute().find(visit => visit.key === current.fromKey);
    const rescue = current.rescue && found && !isSkipped(found);
    const fromKey = found && (rescue || isDone(found) || found.id === 1) ? found.key : "";
    applyAdjustment(calculate(current.start, current.rest, fromKey, Boolean(rescue)));
  } else {
    saveState();
    renderRoute();
  }
}

function originName(result) {
  if (result.fromGPS) return "vị trí GPS";
  const from = visits.find(visit => visit.key === result.fromKey) ?? originalRoute().find(visit => visit.key === result.fromKey);
  return from ? "#" + from.number + " " + from.shortName : "cổng USJ";
}

function projectedText(visit) {
  const row = visit.forecast;
  if (!row) return "";
  if (row.reason === "past") return "Lượt trước điểm đã đến.";
  if (row.reason === "wonderland") {
    return "Dự kiến tới " + Schedule.clock(row.arrival) + ". Bỏ Wonderland và ra cổng Nintendo lúc 10:20.";
  }
  if (row.reason === "late") {
    return "Dự kiến tới " + Schedule.clock(row.arrival) + " · trễ " + row.late
      + " phút so với " + (visit.id === 9 ? "giờ giữ chỗ " + Schedule.clock(row.deadline) : "mốc");
  }
  if (row.reason === "closing") return "Không đủ thời gian trước giờ đóng cửa dự kiến 22:00.";
  const delta = row.start - row.originalStart;
  const change = delta ? (delta > 0 ? "Muộn hơn" : "Sớm hơn") + " giờ gốc " + Math.abs(delta) + " phút" : "Đúng giờ gốc";
  const parts = [row.trim ? "Đã rút ngắn " + row.trim + " phút để kịp mốc kế tiếp" : change];
  if (row.gap >= 20) parts.push("Tới " + Schedule.clock(row.arrival) + " · Dư " + row.gap
    + " phút (đến " + Schedule.clock(row.start) + ")");
  return parts.join(" · ");
}

function projectionReason(visit) {
  const row = visit.forecast;
  if (!row || row.excluded) return "";
  const messages = [];
  if (row.moved) {
    const anchor = visits.find(item => item.key === row.movedFor);
    messages.push(anchor ? "Đổi thứ tự để giữ mốc " + anchor.shortName + " " + (anchor.timedStart ?? anchor.time.slice(0, 5)) + "."
      : "Đổi thứ tự để kịp các mốc cố định còn lại.");
  } else if (row.start - row.originalStart > 15) {
    const previous = visits.find(item => item.key === row.previousKey);
    if (previous && previous.key !== visit.key) messages.push("Dời giờ theo lượt " + previous.shortName + " trước đó và lối đi bộ.");
    else messages.push("Dời giờ theo mốc bắt đầu tính lại.");
  }
  return messages.join(" ");
}

function ticketWindow(visit) {
  return visit.timedStart ? visit.timedStart + "–" + visit.timedEnd : "";
}

function forecastEnd(visit) {
  if (isDone(visit) || isSkipped(visit) || visit.forecast?.excluded) return "";
  if (Number.isFinite(visit.forecast?.end)) return Schedule.clock(visit.forecast.end);
  const baseEnd = Schedule.minutes(visit.time.split("–")[1]);
  return Number.isFinite(baseEnd) ? Schedule.clock(baseEnd) : "";
}

function visitStart(visit) {
  return visit && (Number.isFinite(visit.forecast?.start) ? Schedule.clock(visit.forecast.start) : visit.time.slice(0, 5));
}

function stopTip(visit) {
  if (!visit.tipTemplate || isDone(visit) || isSkipped(visit) || visit.forecast?.excluded) return visit.tips;
  const parade = visits.find(item => item.key === "9");
  const christmas = visits.find(item => item.key === CHRISTMAS_VISIT.key);
  const paradeTime = visitStart(parade) ?? eventTime("parade").time;
  const christmasTime = visitStart(christmas) ?? eventTime("christmas").time;
  const gateArrival = state.gate || (visit.forecast ? visitStart(visit) : "08:00–08:15");
  const info = {
    start: visitStart(visit), departure: forecastEnd(visit) || visitStart(visit),
    gateArrival, hotelLeave: Schedule.clock(Schedule.minutes(gateArrival) - 30),
    nintendoOpen: BY_ID.get(3).timedStart,
    paradeAdvice: showTip(parade, paradeTime, "diễu hành"),
    christmasAdvice: showTip(christmas, christmasTime, "suất Giáng sinh"),
    christmasAfterJaws: christmas?.number > visit.number ? showTip(christmas, christmasTime, "suất Giáng sinh") : ""
  };
  const schedule = visit.tipTemplate.replace(/\{(\w+)\}/g, (_, key) => info[key] ?? "").trim();
  return [schedule, visit.tips].filter(Boolean).join(" ");
}

function showTip(visit, time, label) {
  if (!visit || isDone(visit) || isSkipped(visit)) return "";
  const hold = Schedule.minutes(time) - 15;
  const arrival = visit.forecast?.earliest ?? visit.forecast?.arrival;
  if (visit.forecast?.reason === "late" || arrival > hold) {
    return "Dự kiến tới Gramercy lúc " + Schedule.clock(arrival) + ", sau giờ giữ chỗ "
      + Schedule.clock(hold) + " cho " + label + " " + time + ".";
  }
  return "Tới Gramercy trước " + Schedule.clock(hold) + " để giữ chỗ cho " + label + " " + time + ".";
}

function christmasBackup(row) {
  if (row?.reason !== "late") return null;
  const arrival = row.earliest ?? row.arrival;
  const later = Live.showtimes(ATTRACTIONS.christmas, TRIP_DATE)
    .map(epoch => Schedule.minutes(Live.jstTime(epoch)))
    .find(time => time > row.originalStart && time >= arrival);
  if (later != null) return { time: Schedule.clock(later), tentative: false };
  const publishedEvening = 19 * 60 + 30;
  const noTripTimes = Live.showtimes(ATTRACTIONS.christmas, TRIP_DATE).length === 0;
  return noTripTimes && publishedEvening > row.originalStart && publishedEvening >= arrival
    ? { time: "19:30", tentative: true } : null;
}

function renderAdjustment() {
  const result = state.adjustment;
  $("replan-banner").hidden = !result;
  if (!result) return;
  setText("replan-label", "Đã tính lại lúc " + Schedule.clock(result.start) + " từ " + originName(result));
  setText("replan-summary", "Giờ sau đây là ước tính · Đi bộ " + result.walk + " phút"
    + (result.rest ? " · Nghỉ thêm " + result.rest + " phút" : ""));
  const parade = result.rows.find(row => row.key === "9" && row.reason === "late");
  const christmas = result.rows.find(row => row.key === CHRISTMAS_VISIT.key && row.reason === "late");
  const backup = christmasBackup(christmas);
  const other = result.rows.find(row => row.reason === "late" && row !== parade && row !== christmas);
  const harry = result.rows.find(row => row.key === "5" && !row.excluded);
  const paradeOnTime = result.rows.find(row => row.key === "9" && !row.excluded);
  const triage = Boolean(parade && harry && !state.skipOllivanders);
  optionalText("ollivanders-cut", state.skipOllivanders ? "Hoàn tác bỏ Ollivanders" : triage
    ? "Bỏ Ollivanders (−" + OLLIVANDERS_MINUTES + " phút)" : "");
  const text = [];
  if (parade) {
    const arrival = parade.earliest ?? parade.arrival;
    const late = arrival - parade.deadline;
    text.push(late > 0 ? "Đi thẳng tới diễu hành dự kiến lúc " + Schedule.clock(arrival) + " (trễ "
      + late + " phút so với giờ giữ chỗ " + Schedule.clock(parade.deadline) + ")."
      : "Có thể đi thẳng tới diễu hành lúc " + Schedule.clock(arrival) + " nếu rút bớt điểm linh hoạt.");
    if (!triage && result.rows.some(row => row.anchor && !row.excluded && row.id === 8)) text.push("Ưu tiên mốc vé Express tiếp theo.");
  }
  if (state.skipOllivanders && paradeOnTime) {
    text.push("Đã bỏ Ollivanders. Dự kiến tới Gramercy " + Schedule.clock(paradeOnTime.arrival)
      + ", kịp giữ chỗ lúc " + Schedule.clock(paradeOnTime.deadline) + ".");
  }
  if (christmas) {
    text.push("Dự kiến tới sau giờ show Giáng sinh.");
    if (backup?.tentative) text.push("Kiểm tra lại suất dự kiến " + backup.time + " trong app USJ.");
  }
  if (other) {
    const name = originalRoute().find(visit => visit.key === other.key)?.shortName;
    text.push(name + " có thể trễ " + other.late + " phút so với khung vé.");
  }
  optionalText("replan-alert", text.join(" "));
  const alternative = $("christmas-alternative");
  optionalText("christmas-alternative", backup ? "Dùng suất " + backup.time : "");
  alternative.dataset.time = backup?.time ?? "";
}

function rescueCandidates() {
  const latest = latestCompletion(visits, 1439);
  return visits.slice(latest ? visits.indexOf(latest) : 0).filter(visit => !isSkipped(visit)
    && visit.forecast?.reason !== "past" && (!isDone(visit) || visit === latest));
}

function defaultRescueOrigin(start, candidates) {
  const gps = gpsOrigin();
  if (gps && candidates.length) {
    return candidates.reduce((closest, visit) =>
      Walkways.path(gps, visit).meters < Walkways.path(gps, closest).meters ? visit : closest).key;
  }
  const byTime = visit => Schedule.minutes(visitStart(visit));
  const scheduled = [...candidates].sort((a, b) => byTime(a) - byTime(b));
  const current = scheduled.findLast(visit => byTime(visit) <= start
    && start <= (Schedule.minutes(forecastEnd(visit)) || byTime(visit) + 25));
  return (current ?? scheduled.find(visit => byTime(visit) >= start) ?? scheduled.at(-1))?.key ?? "";
}

function renderPreview() {
  const time = enteredTime($("replan-time"));
  const start = Schedule.minutes(time);
  const select = $("replan-origin");
  if (time && !rescueOriginPicked) select.value = defaultRescueOrigin(start, rescueCandidates());
  preview = time && select.value ? calculate(start, previewRest, select.value, true) : null;
  if (!preview) {
    setText("replan-preview", "Chọn giờ bắt đầu tính theo giờ Nhật.");
    return;
  }
  const anchor = preview.rows.find(row => row.anchor);
  const missed = preview.rows.find(row => row.reason === "late" || row.reason === "closing");
  const name = originalRoute().find(visit => visit.key === (missed ?? anchor)?.key)?.shortName;
  const message = missed ? name + " · Dự kiến trễ " + missed.late + " phút."
    : anchor ? "Kịp mốc " + name + " · Dự kiến tới " + Schedule.clock(anchor.arrival) + "."
    : "Không còn mốc cố định trong lịch.";
  setText("replan-preview", message);
  $("replan-preview").dataset.risk = String(Boolean(missed));
}

function card(visit, compact) {
  const done = isDone(visit);
  const button = element("button", (compact ? "next-stop-button " : "timeline-button ") + visit.type);
  button.type = "button";
  button.dataset.visit = visit.key;
  button.classList.toggle("is-next", visit.key === nextStop?.key);
  button.classList.toggle("is-done", done);
  button.classList.toggle("is-skipped", isSkipped(visit));
  button.classList.toggle("is-projected-late", Boolean(visit.forecast?.excluded));
  if (visit.key === nextStop?.key) button.setAttribute("aria-current", "step");

  const number = element("span", "stop-number", visit.number);
  number.setAttribute("aria-hidden", "true");
  const copy = element("span", "stop-copy");
  const title = element("strong", "", compact ? visit.shortName : visit.name);
  const window = ticketWindow(visit);
  const meta = element("span", "stop-meta", window ? "Khung vé " + window : visit.time);
  if (!compact) {
    meta.append(" · ", element("b", "", LABELS[visit.type]));
    if (done) meta.append(isPassed(visit) ? " · Đã qua" : " · Đã xong" + (state.finished[visit.key]?.time ? " lúc " + state.finished[visit.key].time : ""));
    if (isSkipped(visit)) meta.append(" · Đã bỏ qua");
  }
  copy.append(title, meta);
  const end = window && forecastEnd(visit);
  if (end) copy.append(element("span", "stop-meta ticket-estimate", "Dự kiến xong " + end));
  if (visit.forecast) copy.append(element("span", "stop-meta forecast-meta", projectedText(visit)));
  const reason = projectionReason(visit);
  if (reason) copy.append(element("span", "stop-meta forecast-meta", reason));
  if (!compact && (Schedule.EXPRESS_RIDES[visit.id] || (visit.type === "non-express" && visit.activities?.length))) {
    const live = element("span", "stop-meta timeline-live");
    copy.append(live);
  }
  button.append(number, copy, icon("chevron"));
  button.addEventListener("click", () => openDetail(visit, button));
  return button;
}

function renderRoute() {
  visits = routeVisits();
  const latest = latestCompletion(visits, 1439);
  const lastIndex = latest ? visits.indexOf(latest) : -1;
  nextStop = visits.slice(lastIndex + 1).find(visit => !isDone(visit) && !isSkipped(visit) && !visit.forecast?.excluded) ?? null;
  const completed = visits.filter(isDone).length;
  const activeCount = visits.filter(visit => !isSkipped(visit)).length;
  const mapCount = visits.filter(visit => !isSkipped(visit) && !visit.forecast?.excluded).length;
  const timeline = $("timeline-list");
  timeline.replaceChildren(...visits.map(visit => {
    const item = document.createElement("li");
    item.append(card(visit, false));
    return item;
  }));
  const noNext = completed === activeCount ? "Đã hoàn thành lịch trình." : "Không còn điểm tiếp theo. Mở Lịch trình để xem lại.";
  $("next-stop").replaceChildren(nextStop ? card(nextStop, true) : element("p", "", noNext));
  setText("progress-count", completed + "/" + activeCount + " lượt");
  $("progress-track").setAttribute("aria-valuenow", completed);
  $("progress-track").setAttribute("aria-valuemax", Math.max(1, activeCount));
  $("progress-fill").style.width = (activeCount ? completed / activeCount * 100 : 0) + "%";
  setText("map-summary", "Tuyến " + state.plan + " · " + mapCount + " ghim");
  setText("timeline-summary", "Phương án " + state.plan + " · " + visits.length + " lượt ghé · Giờ Nhật");
  setText("plan-description", PLAN_TEXT[state.plan]);
  document.querySelectorAll("[data-plan]").forEach(button => {
    button.setAttribute("aria-pressed", button.dataset.plan === state.plan);
  });
  renderTimes();

  setText("bar-next-name", nextStop ? "Tới #" + nextStop.number + " " + nextStop.shortName : "Hết lịch");
  const startTime = nextStop?.time.split(/\s*[–—]\s*/)[0];
  setText("bar-next-time", startTime ? "(" + startTime + ")" : "");
  $("bar-next").title = nextStop ? nextStop.name + " · " + nextStop.time : "Hết lịch";
  setText("bar-done", "Xong " + completed + "/" + activeCount);
  setText("bar-plan", "Phương án " + state.plan);
  $("quick-complete").hidden = !nextStop || Live.jstDate() !== TRIP_DATE;
  updateWalkingEstimate();
  renderNearby();
  refreshMap();
  if (detail) {
    detail = visits.find(visit => visit.key === detail.key) ?? detail;
    setText("detail-number", String(detail.number));
    setText("detail-name", detail.name);
    renderStopActions();
    renderDetailNearby();
  }
  renderAdjustment();
  renderPreparation();
  renderLive();
  tick();
}

function openDetail(visit, trigger) {
  detail = visit;
  detailTrigger = trigger;
  $("detail-number").className = "stop-number " + visit.type;
  $("detail-badge").className = "badge " + visit.type;
  setText("detail-number", String(visit.number));
  setText("detail-name", visit.name);
  setText("detail-badge", LABELS[visit.type]);
  setText("detail-landmarks", visit.landmarks);
  $("complete-form").hidden = true;
  renderStopActions();
  renderDetailNearby();
  $("detail-note").value = state.notes[visit.key] ?? "";
  $("detail-map-link").href = "https://www.google.com/maps/search/?api=1&query=" + visit.lat + "," + visit.lng;
  renderDetailLive();
  $("stop-dialog").showModal();
  $("detail-scroll").scrollTop = 0;
}

function renderStopActions() {
  const gate = detail.id === 1;
  $("detail-gate").hidden = !gate || isDone(detail) || isSkipped(detail);
  $("gate-arrival").value = state.gate || "08:00";
  $("gate-default").disabled = !state.gate;
  setText("detail-tips", stopTip(detail));
  const finished = state.finished[detail.key];
  const skipped = state.skipped.includes(detail.key);
  const done = isDone(detail);
  const window = ticketWindow(detail);
  const end = window && forecastEnd(detail);
  optionalText("detail-time", window ? "Khung vé " + window + " giờ Nhật" : done || skipped ? "" : detail.time);
  optionalText("detail-express", end ? "Dự kiến xong " + end : "");
  const completion = finished ? " lúc " + finished.time + " giờ Nhật" : "";
  const actualWait = finished?.wait != null ? " · Chờ Express thực tế " + finished.wait + " phút" : "";
  const status = skipped ? "Đã bỏ qua" : isPassed(detail) ? "Đã qua điểm này" : done ? "Đã xong" + completion + actualWait
    : [projectedText(detail), projectionReason(detail)].filter(Boolean).join(" · ");
  optionalText("detail-forecast", status);
  $("detail-forecast").classList.toggle("completion-state", done);
  $("complete-stop").hidden = skipped;
  $("skip-stop").hidden = isDone(detail);
  setText("complete-stop", isPassed(detail) ? "Hoàn tác đã qua" : done ? "Hoàn tác đã xong" : "Đã xong lúc…");
  setText("skip-stop", skipped ? "Khôi phục điểm này" : "Bỏ qua điểm này");
}

function bindDetailDismissal() {
  const dialog = $("stop-dialog");
  const content = $("detail-scroll");
  const header = $("detail-drag");
  let touchStart = null;
  let backdropPress = false;

  function resetSwipe() {
    touchStart = null;
    dialog.style.removeProperty("--swipe-offset");
  }

  function onBackdrop(event) {
    if (event.target !== dialog) return false;
    const box = dialog.getBoundingClientRect();
    return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
  }

  dialog.addEventListener("pointerdown", event => { backdropPress = onBackdrop(event); });
  dialog.addEventListener("click", event => {
    if (backdropPress && onBackdrop(event)) dialog.close();
    backdropPress = false;
  });
  dialog.addEventListener("close", resetSwipe);
  dialog.addEventListener("touchstart", event => {
    resetSwipe();
    const target = event.target;
    if (event.touches.length !== 1 || !content.contains(target)
        || target.closest("button, a, input, select, textarea, label, [contenteditable]")) return;
    const fromHeader = header.contains(target);
    if (!fromHeader && content.scrollTop > 0) return;
    const touch = event.touches[0];
    touchStart = { id: touch.identifier, x: touch.clientX, y: touch.clientY, fromHeader };
  }, { passive: true });

  dialog.addEventListener("touchmove", event => {
    if (!touchStart) return;
    const touch = event.touches[0];
    if (event.touches.length !== 1 || touch.identifier !== touchStart.id) return resetSwipe();
    const dx = touch.clientX - touchStart.x;
    const dy = touch.clientY - touchStart.y;
    if (dy < -6 || (Math.abs(dx) > 10 && Math.abs(dx) > dy) || (!touchStart.fromHeader && content.scrollTop > 0)) {
      resetSwipe();
    } else if (dy > 8 && dy > Math.abs(dx)) {
      if (event.cancelable) event.preventDefault();
      touchStart.dragging = true;
      dialog.style.setProperty("--swipe-offset", Math.min(145, dy * 0.65) + "px");
    }
  }, { passive: false });

  dialog.addEventListener("touchend", event => {
    const touch = Array.from(event.changedTouches).find(item => item.identifier === touchStart?.id);
    if (touchStart?.dragging && (touchStart.fromHeader || content.scrollTop <= 0)
        && touch && touch.clientY - touchStart.y >= 70
        && touch.clientY - touchStart.y > Math.abs(touch.clientX - touchStart.x) * 1.2) {
      if (event.cancelable) event.preventDefault();
      dialog.close();
    }
    resetSwipe();
  });
  dialog.addEventListener("touchcancel", resetSwipe);
}

function closeDetail() {
  if (!detail) return;
  const key = detail.key;
  const triggerClass = detailTrigger?.classList.contains("next-stop-button") ? ".next-stop-button" : ".timeline-button";
  const sameCard = [...document.querySelectorAll(triggerClass)].find(button => button.dataset.visit === key);
  const fallback = currentView === "map" ? $("next-stop").firstElementChild : $("tab-timeline");
  const target = detailTrigger?.isConnected ? detailTrigger : sameCard ?? fallback;
  target?.focus({ preventScroll: true });
  detail = null;
  detailTrigger = null;
}

function showView(view, fromTab = false) {
  currentView = view;
  for (const name of VIEWS) {
    $(name + "-view").hidden = view !== name;
    $("tab-" + name).setAttribute("aria-pressed", view === name);
  }
  if (view === "map") requestAnimationFrame(refreshMapSize);
  if (fromTab && matchMedia("(max-width: 780px)").matches) {
    scrollBelowTabs(document.querySelector(".workspace"));
  }
}

function scrollBelowTabs(target) {
  target.style.scrollMarginTop = "calc(" + Math.ceil($("view-tools").offsetHeight + 4)
    + "px + env(safe-area-inset-top, 0px))";
  target.scrollIntoView({ block: "start" });
}

function atJapanTime(hhmm) {
  return Date.parse(TRIP_DATE + "T" + hhmm + ":00+09:00");
}

function durationText(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  if (days) return "Còn " + days + " ngày " + hours + " giờ";
  if (hours) return "Còn " + hours + " giờ " + (minutes % 60) + " phút";
  if (minutes) return minutes + " phút " + String(seconds % 60).padStart(2, "0") + " giây";
  return seconds + " giây";
}

function updateExpress(now) {
  const upcoming = visits.filter(visit => visit.timedStart && !isDone(visit) && !isSkipped(visit))
    .map(visit => ({ visit, start: atJapanTime(visit.timedStart), end: atJapanTime(visit.timedEnd) }))
    .filter(slot => now < slot.end)
    .sort((a, b) => a.start - b.start);
  const active = upcoming.find(slot => slot.start <= now);
  const future = upcoming.find(slot => slot.start > now);
  const featured = future ?? active;
  expressStop = featured?.visit ?? null;
  optionalText("express-link", expressStop ? "#" + expressStop.number + " " + expressStop.shortName : "");
  setText("express-time", expressStop
    ? "Khung vé " + ticketWindow(expressStop) + " giờ Nhật"
    : "Đã hết khung Express hẹn giờ.");
  optionalText("active-express", active && future
    ? "Đang mở #" + active.visit.number + " " + active.visit.shortName + " đến " + active.visit.timedEnd
    : "");

  if (featured) {
    const remaining = future ? future.start - now : active.end - now;
    $("countdown").dataset.level = countdownLevel(remaining);
    optionalText("countdown", future ? durationText(remaining) : "Đang mở");
  } else {
    $("countdown").hidden = true;
  }
}

function countdownLevel(remaining) {
  return remaining < 15 * 60000 ? "urgent" : remaining < 30 * 60000 ? "warning" : "normal";
}

function updateParade(now) {
  const visit = visits.find(item => item.id === 9);
  const startTime = visit?.time.slice(0, 5);
  const sawParade = !visit || isDone(visit) || isSkipped(visit);
  const remaining = atJapanTime(startTime) - now;
  const showAlert = !sawParade && remaining <= 30 * 60000 && remaining > -40 * 60000;
  $("parade-alert").hidden = !showAlert;
  if (!showAlert) return;

  let message = "Ra Gramercy giữ chỗ diễu hành " + startTime + ".";
  if (remaining <= 0) message = "Diễu hành đang diễn ra tại trục New York.";
  else if (remaining <= 15 * 60000) message = "Đã giữ chỗ chưa? Diễu hành lúc " + startTime + ".";
  else if (remaining <= 25 * 60000) message = "Rời Harry Potter, ra Gramercy giữ chỗ trước "
    + Live.jstTime(atJapanTime(startTime) - 15 * 60000) + ".";
  setText("parade-message", message);
  setText("parade-countdown", remaining > 0 ? durationText(remaining) : "Đang diễn ra");
  $("parade-countdown").dataset.level = countdownLevel(remaining);
}

function tick() {
  const now = new Date();
  const jst = CLOCK.format(now);
  setText("jst-clock", jst);
  $("jst-clock").dateTime = now.toISOString();
  setText("bar-clock", "Giờ Nhật " + jst.slice(0, 5));
  updateExpress(now.getTime());
  updateParade(now.getTime());
}

function loadScript(url, { integrity, timeout } = {}) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    let timer;
    const finish = callback => {
      clearTimeout(timer);
      script.remove();
      callback();
    };
    if (integrity) {
      script.integrity = integrity;
      script.crossOrigin = "anonymous";
    }
    script.onload = () => finish(resolve);
    script.onerror = () => finish(reject);
    script.src = url;
    if (timeout) timer = setTimeout(() => finish(reject), timeout);
    document.head.append(script);
  });
}

async function initializeMap() {
  try {
    if (!window.L && navigator.onLine) {
      try {
        await loadScript(LEAFLET_CDN, { integrity: SRI, timeout: 1800 });
      } catch {
        // Dùng đúng phiên bản đi kèm nếu CDN chậm hoặc mất mạng.
      }
    }
    if (!window.L) await loadScript("./vendor/leaflet.js");
    const L = leaflet = window.L;
    map = L.map("map", {
      maxZoom: 19, minZoom: 15, maxBounds: OFFLINE_MAP_BOUNDS, maxBoundsViscosity: 0.9, zoomControl: false
    }).setView(MAP_CENTER, 16);
    map.attributionControl.setPrefix(false);
    L.control.zoom({ position: "topright", zoomInTitle: "Phóng to", zoomOutTitle: "Thu nhỏ" }).addTo(map);
    const osmCredit = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>';
    map.createPane("offline-basemap").style.zIndex = "190";
    L.imageOverlay("./map/usj.webp", OFFLINE_MAP_BOUNDS, {
      pane: "offline-basemap",
      alt: "Nền bản đồ khu vực Universal Studios Japan",
      attribution: '<span class="map-attribution">' + osmCredit
        + '<a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a>'
        + '<a href="https://openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a></span>'
    }).on("load", () => {
      offlineMapLoaded = true;
      queueMapSizeRefresh();
      updateTileNotice();
    }).addTo(map);
    tileLayer = L.tileLayer(TILE_URL, {
      maxZoom: 19,
      keepBuffer: 1,
      referrerPolicy: "strict-origin-when-cross-origin"
    }).on("loading", () => { tileHasError = false; })
      .on("tileerror", () => { tileHasError = true; updateTileNotice(); })
      .on("load", updateTileNotice);
    if (navigator.onLine) tileLayer.addTo(map);
    route = L.polyline([], { color: "#771b34", weight: 4, opacity: .84, dashArray: "6 10", interactive: false }).addTo(map);
    amenityLayer = L.layerGroup().addTo(map);
    guidanceLine = L.polyline([], { color: "#1173ba", weight: 5, opacity: .94, dashArray: "8 8", interactive: false }).addTo(map);
    $("copy-stops").hidden = !CALIBRATE;
    refreshMap();
    $("map-loading").remove();
    if ("ResizeObserver" in window) new ResizeObserver(queueMapSizeRefresh).observe($("map"));
    requestAnimationFrame(refreshMapSize);
    updateTileNotice();
    updateUserLocation();
  } catch (error) {
    console.warn("Lỗi mở bản đồ", error);
    const message = "Chưa tải được bản đồ. Mở Lịch trình để xem các điểm dừng và chỉ đường.";
    $("map").replaceChildren(element("p", "map-message", message));
  }
}

function queueMapSizeRefresh() {
  clearTimeout(mapResizeTimer);
  mapResizeTimer = setTimeout(refreshMapSize, 100);
}

function refreshMapSize() {
  const frame = $("map");
  if (!map || !frame.clientWidth || !frame.clientHeight) return;
  map.invalidateSize({ animate: false, debounceMoveend: true });
  boundOfflineMap();
}

function openPin(key) {
  const visit = visits.find(item => item.key === key);
  if (visit) openDetail(visit, pins.get(key)?.marker.getElement());
}

function refreshMap() {
  if (!route) return;
  const visible = visits.filter(visit => !isSkipped(visit) && !visit.forecast?.excluded);
  const upcoming = state.adjustment ? visible.filter(visit => !isDone(visit)) : visible;
  if (state.adjustment && upcoming.length) {
    const from = state.adjustment.fromGPS ? gpsOrigin() : visits.find(visit => visit.key === state.adjustment.fromKey);
    if (from) upcoming.unshift(from);
  }
  route.setLatLngs(upcoming.slice(1).map((visit, index) => Walkways.path(upcoming[index], visit).points));
  const itinerary = mapFilter === "itinerary" ? visible : [];
  setText("map-summary", mapFilter === "itinerary" ? "Tuyến " + state.plan + " · " + visible.length + " ghim"
    : mapFilter === "wc" ? "WC trong công viên" : "Quán ăn trong công viên");
  const activeKeys = new Set(itinerary.map(visit => visit.key));
  for (const [key, { marker }] of pins) {
    if (activeKeys.has(key)) continue;
    marker.remove();
    pins.delete(key);
  }
  for (const visit of itinerary) {
    const locationId = visit.locationId ?? visit.id;
    const samePlace = visible.filter(item => (item.locationId ?? item.id) === locationId);
    const offset = (samePlace.indexOf(visit) - (samePlace.length - 1) / 2) * 44;
    const iconKey = [visit.number, visit.type, offset].join(":");
    const position = [visit.lat, visit.lng];
    let pin = pins.get(visit.key);
    if (!pin || pin.iconKey !== iconKey) {
      const icon = leaflet.divIcon({
        className: "pin-hit " + visit.type,
        html: '<span class="pin" aria-hidden="true">' + visit.number + '<span class="pin-chevron">›</span></span><span class="pin-wait" aria-hidden="true" hidden></span>',
        iconSize: [44, 44], iconAnchor: [22 - offset, 22]
      });
      if (pin) pin.marker.setIcon(icon);
      else {
        const marker = leaflet.marker(position, { draggable: CALIBRATE, icon }).addTo(map);
        marker.on("click", () => openPin(visit.key));
        marker.on("dragend", () => {
          const stop = BY_ID.get(locationId);
          const point = marker.getLatLng();
          stop.lat = Number(point.lat.toFixed(6));
          stop.lng = Number(point.lng.toFixed(6));
          delete stop.walkNode;
          renderRoute();
        });
        pin = { marker };
        pins.set(visit.key, pin);
      }
      pin.iconKey = iconKey;
    }
    const isNext = visit.key === nextStop?.key;
    pin.marker.setLatLng(position).setZIndexOffset(isNext ? 250 : 0);
    const node = pin.marker.getElement();
    node.classList.toggle("is-next", isNext);
    node.classList.toggle("is-done", isDone(visit));
    node.onkeydown = event => {
      if (event.key === " ") {
        event.preventDefault();
        openPin(visit.key);
      }
    };
  }
  refreshPinWaits();
  refreshAmenities();
  renderGuidance();
}

function boundOfflineMap() {
  if (!map.getSize().x) return;
  // Giữ toàn bộ khung nhìn trong ảnh nền cả khi desktop hiển thị bản đồ rộng.
  map.setMinZoom(Math.max(15, map.getBoundsZoom(OFFLINE_MAP_BOUNDS, true)));
  map.panInsideBounds(OFFLINE_MAP_BOUNDS, { animate: false });
}

function updateTileNotice() {
  let message = "";
  if (!navigator.onLine || tileHasError) {
    message = offlineMapLoaded ? "Đang dùng nền USJ đã lưu" : "Chưa tải được nền bản đồ";
  }
  optionalText("map-background-status", message);
}

async function copyStops() {
  const json = JSON.stringify(STOPS, null, 2);
  try {
    await navigator.clipboard.writeText(json);
    toast("Đã sao chép JSON của stops.js.");
  } catch {
    $("export-json").value = json;
    $("export-dialog").showModal();
    $("export-json").focus();
    $("export-json").select();
  }
}

function updateWalkingEstimate() {
  const origin = gpsOrigin();
  if (!origin || !nextStop) {
    optionalText("distance", "");
    return;
  }
  const meters = Walkways.path(origin, nextStop).meters;
  const distance = DISTANCE_FORMAT.format(Math.round(meters));
  const minutes = Walkways.minutes(origin, nextStop, crowdedWalk());
  optionalText("distance", distance + " m theo lối đi · " + walkingLabel(minutes) + " đi bộ");
}

function crowdedWalk() {
  return ["high", "peak"].includes(crowdEstimate()?.tone);
}

function walkingLabel(minutes) {
  return minutes ? minutes + " phút" : "Dưới 1 phút";
}

function nearbyOrigin() {
  const gps = gpsOrigin();
  if (gps) return { ...gps, name: "vị trí GPS", restrictedArea: Walkways.inNintendo(gps) ? "nintendo" : "" };
  const completed = latestCompletion(visits, 1439);
  const tripIsToday = Live.jstDate() === TRIP_DATE;
  const now = Schedule.minutes(Live.jstTime(Date.now()));
  const nextStart = Schedule.minutes(visitStart(nextStop));
  const nextIsNow = tripIsToday && now >= nextStart && now <= nextStart + 60;
  const stop = (nextIsNow ? nextStop : completed ?? nextStop) ?? BY_ID.get(1);
  return { ...stop, name: stop.shortName };
}

function accessibleAmenity(place, origin) {
  return !place.restrictedArea || place.restrictedArea === origin.restrictedArea;
}

function nearbyPlaces(kind, origin, { limit = 3, preferMeal = false } = {}) {
  const crowded = crowdedWalk();
  const time = Schedule.minutes(Live.jstTime(Date.now()));
  const desiredFood = time < 11 * 60 ? "snack" : (time >= 690 && time < 840) || time >= 1020 ? "meal" : "";
  return AMENITIES.filter(place => place.kind === kind && accessibleAmenity(place, origin)).map(place => {
    const meters = Walkways.path(origin, place).meters;
    const minutes = Walkways.minutes(origin, place, crowded);
    const foodPenalty = preferMeal && desiredFood && place.food !== desiredFood ? 2 : 0;
    const outdoors = kind === "food" && state.plan === "B" && !place.indoor;
    return { place, meters, minutes, score: minutes + foodPenalty, outdoors };
  }).sort((a, b) => Number(a.outdoors) - Number(b.outdoors) || a.score - b.score || a.meters - b.meters).slice(0, limit);
}

function renderNearby() {
  if (!$("nearby-dialog").open) return;
  const origin = nearbyOrigin();
  const kinds = ["wc", "food"];
  const matches = kinds.map(kind => nearbyPlaces(kind, origin, { preferMeal: kind === "food" }));
  const snapshot = JSON.stringify([origin.name, ...matches.map(items => items.map(item => [item.place.id, item.minutes]))]);
  if (nearbySnapshot === snapshot) return;
  nearbySnapshot = snapshot;
  setText("nearby-origin", "Từ " + origin.name + " · Ước tính theo lối đi bộ");
  matches.forEach((items, index) => {
    $("nearby-" + kinds[index]).replaceChildren(...items.map(({ place, minutes }) => {
      const row = element("li", "nearby-row");
      const info = element("div", "nearby-info");
      const meta = [place.area, walkingLabel(minutes) + " đi bộ"];
      if (place.kind === "food") meta.push(place.type, place.indoor ? "Trong nhà ấm" : "Quầy ngoài trời");
      info.append(element("strong", "", place.name), element("span", "data-source", meta.join(" · ")),
        element("span", "nearby-note", place.note));
      const button = element("button", "button", "Dẫn đường");
      button.type = "button";
      button.setAttribute("aria-label", "Dẫn đường tới " + place.name);
      button.addEventListener("click", () => startGuidance(place));
      row.append(info, button);
      return row;
    }));
  });
}

function renderDetailNearby() {
  const list = $("detail-nearby");
  list.replaceChildren();
  for (const [kind, label] of [["wc", "WC gần nhất"], ["food", state.plan === "B" ? "Quán ăn gần đây" : "Quán ăn gần nhất"]]) {
    const result = nearbyPlaces(kind, detail, { limit: 1 })[0];
    if (!result) continue;
    const { place, minutes } = result;
    const button = element("button", "button detail-nearby-link");
    button.type = "button";
    button.append(element("small", "", label),
      element("strong", "", place.name + " · " + walkingLabel(minutes)));
    button.addEventListener("click", () => startGuidance(place, detail));
    list.append(button);
  }
}

function amenityIcon(place, selected = false) {
  return leaflet.divIcon({
    className: "amenity-marker " + place.kind + (selected ? " is-selected" : ""),
    html: place.kind === "wc" ? '<span aria-hidden="true">WC</span>' : '<span aria-hidden="true">🍴</span>',
    iconSize: [38, 38], iconAnchor: [19, 19]
  });
}

function refreshAmenities() {
  const origin = nearbyOrigin();
  const layerKey = [mapFilter, origin.restrictedArea, guidance?.place.id].join(":");
  if (amenityLayerKey === layerKey) return;
  amenityLayerKey = layerKey;
  amenityLayer.clearLayers();
  if (mapFilter === "itinerary") return;
  for (const place of AMENITIES) {
    if (place.kind !== mapFilter || place.id === guidance?.place.id) continue;
    const marker = leaflet.marker([place.lat, place.lng], {
      icon: amenityIcon(place), opacity: accessibleAmenity(place, origin) ? 1 : 0.55
    }).addTo(amenityLayer);
    const locked = !accessibleAmenity(place, origin);
    const label = place.name + (locked ? " · " + NINTENDO_LOCKED : "");
    marker.getElement().setAttribute("aria-label", label);
    marker.bindTooltip(label);
    marker.on("click", () => {
      if (locked) toast(NINTENDO_LOCKED);
      else startGuidance(place);
    });
    marker.getElement().addEventListener("keydown", event => {
      if (event.key !== " ") return;
      event.preventDefault();
      marker.fire("click");
    });
  }
}

function startGuidance(place, origin = null) {
  if (!accessibleAmenity(place, origin ?? nearbyOrigin())) return;
  if ($("nearby-dialog").open) $("nearby-dialog").close();
  if ($("stop-dialog").open) $("stop-dialog").close();
  guidance = { place, origin };
  showView("map");
  renderGuidance();
  requestAnimationFrame(() => {
    renderGuidance(true);
    if (matchMedia("(max-width: 780px)").matches) scrollBelowTabs($("map-view"));
    $("map-directions").focus({ preventScroll: true });
  });
}

function renderGuidance(reframe = false) {
  if (!map || !guidanceLine) return;
  const origin = guidance?.origin ?? nearbyOrigin();
  if (guidance && !accessibleAmenity(guidance.place, origin)) guidance = null;
  $("map-directions").hidden = !guidance;
  route.setStyle({ opacity: guidance ? .19 : .84 });
  if (!guidance) {
    guidanceLine.setLatLngs([]);
    guidanceMarker?.remove();
    guidanceMarker = null;
    return;
  }
  const { place } = guidance;
  const { points } = Walkways.path(origin, place);
  guidanceLine.setLatLngs(points);
  if (!guidanceMarker || guidanceMarker.options.title !== place.name) {
    guidanceMarker?.remove();
    guidanceMarker = leaflet.marker([place.lat, place.lng], {
      icon: amenityIcon(place, true), zIndexOffset: 450, title: place.name, keyboard: false
    }).addTo(map);
  }
  setText("map-destination", place.name + " · " + walkingLabel(Walkways.minutes(origin, place, crowdedWalk())));
  setText("map-walk-origin", "Từ " + origin.name + (origin.name === place.area ? "" : " · " + place.area));
  $("map-google-directions").href = "https://www.google.com/maps/dir/?api=1&destination="
    + encodeURIComponent(place.lat + "," + place.lng) + "&travelmode=walking";
  if (reframe) {
    map.fitBounds([...points, [place.lat, place.lng]], {
      paddingTopLeft: [34, 56], paddingBottomRight: [46, 64],
      maxZoom: navigator.onLine && !tileHasError ? 18 : 17, animate: false
    });
    refreshAmenities();
  }
}

function updateUserLocation() {
  if (!map) return;
  const L = leaflet;
  if (gpsPosition) {
    const coordinates = [gpsPosition.latitude, gpsPosition.longitude];
    if (!userDot) {
      accuracyCircle = L.circle(coordinates, {
        radius: gpsPosition.accuracy, color: "#2365b1", weight: 1, fillOpacity: .13, interactive: false
      }).addTo(map);
      userDot = L.marker(coordinates, {
        interactive: false, keyboard: false, zIndexOffset: 500,
        icon: L.divIcon({ className: "gps-dot-container", html: '<span class="gps-dot"></span>', iconSize: [16, 16] })
      }).addTo(map);
    }
    userDot.setLatLng(coordinates);
    accuracyCircle.setLatLng(coordinates).setRadius(gpsPosition.accuracy);
  } else if (userDot) {
    userDot.remove();
    accuracyCircle.remove();
    userDot = accuracyCircle = null;
  }
}

function renderGps() {
  const watching = watchId !== null || gpsStatus === "waiting";
  $("gps-toggle").setAttribute("aria-pressed", watching);
  $("gps-toggle").querySelector("span").textContent = watching ? "Tắt GPS" : "Bật GPS";
  $("recenter").disabled = !gpsPosition;
  let message = gpsError;
  let barLabel = gpsStatus === "off" ? "OFF" : gpsStatus === "error" ? "ERR" : "Đang dò";
  if (gpsPosition) {
    const { latitude, longitude, accuracy } = gpsPosition;
    $("bar-gps").title = latitude.toFixed(4) + ", " + longitude.toFixed(4);
    barLabel = "±" + Math.ceil(accuracy) + " m";
    message = accuracy > 100
      ? "Tín hiệu GPS yếu (±" + Math.ceil(accuracy) + " m). Ra chỗ thoáng để định vị tốt hơn."
      : "GPS đang bật · Sai số ±" + Math.ceil(accuracy) + " m.";
  } else if (gpsStatus === "waiting") {
    message = "Đang tìm vị trí GPS…";
  }
  if (!gpsPosition) $("bar-gps").removeAttribute("title");
  setText("bar-gps", "GPS " + (barLabel === "OFF" ? "tắt" : barLabel === "ERR" ? "lỗi" : barLabel));
  $("gps-message").dataset.error = String(gpsStatus === "error" || gpsPosition?.accuracy > 100);
  optionalText("gps-message", message);
  updateUserLocation();
  updateWalkingEstimate();
  renderNearby();
  refreshMap();
}

function clearGpsWatch() {
  gpsSession += 1;
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  gpsPosition = null;
}

function toggleGps() {
  if (watchId !== null || gpsStatus === "waiting") {
    clearGpsWatch();
    gpsStatus = "off";
    gpsError = "";
    renderGps();
    return;
  }
  if (!window.isSecureContext || !navigator.geolocation) {
    gpsStatus = "error";
    gpsError = "Thiết bị cần hỗ trợ định vị và mở app qua HTTPS để dùng GPS.";
    renderGps();
    return;
  }
  const messages = {
    1: "Chưa được cấp quyền GPS. Cho phép định vị trong cài đặt trang rồi thử lại.",
    2: "Chưa xác định được vị trí. Thử ra chỗ thoáng hoặc gần cửa sổ.",
    3: "GPS mất quá lâu để bắt tín hiệu. Thử ra chỗ thoáng."
  };
  const session = ++gpsSession;
  gpsStatus = "waiting";
  gpsError = "";
  renderGps();
  try {
    watchId = navigator.geolocation.watchPosition(
      ({ coords }) => {
        if (session !== gpsSession) return;
        if (![coords.latitude, coords.longitude, coords.accuracy].every(Number.isFinite)) return;
        gpsPosition = coords;
        gpsStatus = "active";
        gpsError = "";
        renderGps();
      },
      error => {
        if (session !== gpsSession) return;
        gpsPosition = null;
        if (error.code === 1) clearGpsWatch();
        gpsStatus = "error";
        gpsError = messages[error.code] ?? "Không thể đọc vị trí GPS.";
        renderGps();
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
  } catch {
    clearGpsWatch();
    gpsStatus = "error";
    gpsError = "Không thể bắt đầu định vị trên thiết bị này.";
    renderGps();
  }
}

function updateConnection() {
  const online = navigator.onLine;
  $("connection").dataset.online = String(online);
  optionalText("connection", online ? (offlineReady ? "Dùng được khi mất mạng" : "") : "Đang mất mạng");
  updateTileNotice();
}

function assignTime(key, value) {
  state[key] = validTime(value);
  $(key + "-time").value = key === "evening" ? state.evening : eventTime(key).time;
  updateAdjustedRoute();
}

function assignGate(value) {
  state.gate = validTime(value);
  applyAdjustment(calculate(Schedule.minutes(state.gate || "08:00"), 0, "1"));
}

function completeAction() {
  if (!detail) return;
  if (isDone(detail)) {
    for (const [key, by] of Object.entries(state.passed)) {
      if (key === detail.key || by === detail.key) delete state.passed[key];
    }
    state.done = state.done.filter(key => key !== detail.key);
    delete state.finished[detail.key];
    updateAdjustedRoute();
    return;
  }
  const activity = ATTRACTIONS[Schedule.EXPRESS_SOURCE[detail.id]];
  $("complete-time").value = Live.jstTime(Date.now());
  $("complete-time").setCustomValidity("");
  $("complete-passed").checked = true;
  $("complete-wait").value = "";
  $("express-wait-field").hidden = !activity;
  setText("express-wait-source", activity ? activity.name : "");
  $("complete-form").hidden = false;
  $("complete-time").scrollIntoView({ block: "nearest" });
}

function saveCompletion(event) {
  event.preventDefault();
  const input = $("complete-time");
  const time = enteredTime(input);
  if (!time) {
    input.setCustomValidity("Nhập giờ 24 tiếng, ví dụ 11:00 hoặc 1100.");
    input.reportValidity();
    return;
  }
  if (!detail) return;
  recordCompletion(detail, time, $("complete-wait").valueAsNumber, $("complete-passed").checked);
  $("stop-dialog").close();
}

function recordCompletion(visit, time, wait, markPassed = true) {
  if (markPassed) {
    const before = visits.slice(0, visits.findIndex(item => item.key === visit.key));
    for (const previous of before.filter(item => !isDone(item) && !isSkipped(item))) {
      state.passed[previous.key] = visit.key;
    }
  }
  delete state.passed[visit.key];
  const activity = ATTRACTIONS[Schedule.EXPRESS_SOURCE[visit.id]];
  state.finished[visit.key] = {
    time, wait: activity && Number.isInteger(wait) && wait >= 0 && wait <= 240 ? wait : null,
    standby: activity ? Live.wait(activity).minutes : null
  };
  if (!state.done.includes(visit.key)) state.done.push(visit.key);
  state.skipped = state.skipped.filter(key => key !== visit.key);
  applyAdjustment(calculate(Schedule.minutes(time), 0, visit.key));
  toast("Đã lưu giờ xong và tính lại lịch.");
}

function toggleSkip() {
  if (!detail) return;
  const restore = isSkipped(detail);
  state.skipped = state.skipped.filter(key => key !== detail.key);
  if (!restore) state.skipped.push(detail.key);
  const time = Live.jstDate() === TRIP_DATE ? Live.jstTime(Date.now()) : state.gate || "08:00";
  if (state.adjustment) updateAdjustedRoute();
  else applyAdjustment(calculate(Schedule.minutes(time)));
  $("stop-dialog").close();
  toast(restore ? "Đã khôi phục điểm dừng." : "Đã bỏ qua. Có thể khôi phục từ Lịch trình.");
}

function chooseRest(minutes) {
  previewRest = minutes;
  for (const button of document.querySelectorAll("[data-rest]")) {
    button.setAttribute("aria-pressed", Number(button.dataset.rest) === minutes);
  }
  renderPreview();
}

function toggleOllivanders() {
  state.skipOllivanders = !state.skipOllivanders;
  updateAdjustedRoute();
}

function chooseMapFilter(filter) {
  mapFilter = filter;
  for (const option of document.querySelectorAll("[data-map-filter]")) {
    option.setAttribute("aria-pressed", option.dataset.mapFilter === filter);
  }
  refreshMap();
}

function showWholeRoute() {
  if (!map) return;
  chooseMapFilter("itinerary");
  const points = [...pins.values()].map(pin => pin.marker.getLatLng());
  if (points.length) map.fitBounds(points, {
    paddingTopLeft: [24, 58], paddingBottomRight: [32, 60], maxZoom: 17, animate: false
  });
}

function fillCompleteTime(time) {
  $("complete-time").value = time;
  $("complete-time").setCustomValidity("");
}

async function shareSchedule() {
  const payload = JSON.stringify({ trip: TRIP_DATE, v: 1, ...readProgress(state) });
  const bytes = new TextEncoder().encode(payload);
  const url = new URL(".", location.href);
  url.hash = "s=" + btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  if (navigator.share) {
    try {
      await navigator.share({ title: "Giáng sinh ở USJ", url: url.href });
      return;
    } catch (error) {
      if (error.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url.href);
    toast("Đã chép link lịch để gửi sang máy kia.");
  } catch {
    $("share-url").value = url.href;
    $("share-dialog").showModal();
    $("share-url").select();
  }
}

function applyImported() {
  if (!pendingImport) return;
  state = { ...state, ...pendingImport };
  pendingImport = null;
  refreshLegacyAdjustment();
  saveState();
  renderRoute();
  toast("Đã mở lịch từ link.");
}

function refreshLegacyAdjustment() {
  const previous = state.adjustment;
  if (!previous || previous.model === 4 || !previous.fromKey) return false;
  visits = previous.rows.length ? routeVisits() : originalRoute();
  state.adjustment = calculate(previous.start, previous.rest, previous.fromKey);
  return true;
}

function readSharedLink() {
  const fragment = location.hash;
  if (!fragment.startsWith("#s=")) return;
  history.replaceState(history.state, "", location.pathname + location.search);
  try {
    if (fragment.length > 24000) throw new Error("Link quá dài");
    const encoded = fragment.slice(3).replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (data.trip !== TRIP_DATE || data.v !== 1 || !["A", "B"].includes(data.plan)) throw new Error("Sai lịch");
    pendingImport = readProgress(data);
    const changed = state.done.length || state.skipped.length || state.adjustment || state.plan === "B" || state.skipOllivanders
      || state.parade || state.christmas || state.evening || state.gate;
    if (changed) $("import-dialog").showModal();
    else applyImported();
  } catch {
    toast("Link lịch không hợp lệ.");
  }
}

function resetDay() {
  clearGpsWatch();
  gpsStatus = "off";
  gpsError = "";
  guidance = null;
  state = blankState();
  saveState();
  $("reset-dialog").close();
  renderGps();
  renderRoute();
  toast("Đã đặt lại lịch trình.");
}

function bindEvents() {
  for (const view of VIEWS) $("tab-" + view).addEventListener("click", () => showView(view, true));
  for (const button of document.querySelectorAll("[data-wait-filter]")) {
    button.addEventListener("click", () => {
      waitFilter = button.dataset.waitFilter;
      for (const option of document.querySelectorAll("[data-wait-filter]")) {
        option.setAttribute("aria-pressed", option === button);
      }
      renderWaitChart();
    });
  }
  for (const button of document.querySelectorAll("[data-map-filter]")) {
    button.addEventListener("click", () => chooseMapFilter(button.dataset.mapFilter));
  }
  $("open-nearby").addEventListener("click", () => {
    $("nearby-dialog").showModal();
    renderNearby();
    $("nearby-dialog").querySelector(".nearby-scroll").scrollTop = 0;
  });
  for (const id of ["close-nearby", "close-nearby-dock"]) {
    $(id).addEventListener("click", () => $("nearby-dialog").close());
  }
  $("nearby-dialog").addEventListener("click", event => {
    if (event.target === $("nearby-dialog")) $("nearby-dialog").close();
  });
  $("closest-wc").addEventListener("click", () => {
    const closest = nearbyPlaces("wc", nearbyOrigin(), { limit: 1 })[0];
    if (closest) startGuidance(closest.place);
  });
  $("clear-directions").addEventListener("click", () => {
    guidance = null;
    renderGuidance();
    refreshAmenities();
    $("closest-wc").focus({ preventScroll: true });
  });
  $("whole-route").addEventListener("click", showWholeRoute);
  document.querySelectorAll("[data-plan]").forEach(button => button.addEventListener("click", () => {
    if (state.plan === button.dataset.plan) return;
    state.plan = button.dataset.plan;
    updateAdjustedRoute();
  }));
  for (const key of ["evening", ...Object.keys(PLANNED_EVENTS)]) {
    $(key + "-time").addEventListener("change", event => assignTime(key, event.target.value));
    $(key + "-time").addEventListener("blur", renderTimes);
    $("clear-" + key).addEventListener("click", () => {
      assignTime(key, "");
      $(key + "-time").focus();
    });
  }
  for (const input of document.querySelectorAll("[data-prepare]")) {
    input.addEventListener("change", () => {
      const keys = new Set(state.prepared);
      if (input.checked) keys.add(input.dataset.prepare);
      else keys.delete(input.dataset.prepare);
      state.prepared = [...keys];
      saveState();
      renderPreparation();
    });
  }

  $("express-link").addEventListener("click", () => {
    if (expressStop) openDetail(expressStop, $("express-link"));
  });
  $("close-detail").addEventListener("click", () => $("stop-dialog").close());
  $("close-detail-dock").addEventListener("click", () => $("stop-dialog").close());
  $("stop-dialog").addEventListener("close", closeDetail);
  bindDetailDismissal();
  $("complete-stop").addEventListener("click", completeAction);
  $("quick-complete").addEventListener("click", () => {
    if (nextStop) recordCompletion(nextStop, Live.jstTime(Date.now()));
  });
  $("complete-form").addEventListener("submit", saveCompletion);
  $("complete-time").addEventListener("input", event => event.currentTarget.setCustomValidity(""));
  $("complete-time").addEventListener("blur", event => {
    const time = enteredTime(event.currentTarget);
    if (time) fillCompleteTime(time);
  });
  $("complete-now").addEventListener("click", () => fillCompleteTime(Live.jstTime(Date.now())));
  $("complete-estimate").addEventListener("click", () => {
    if (detail) fillCompleteTime(forecastEnd(detail) || visitStart(detail));
  });
  for (const button of document.querySelectorAll("[data-time-step]")) {
    button.addEventListener("click", () => {
      const time = enteredTime($("complete-time")) || Live.jstTime(Date.now());
      const minute = Schedule.minutes(time) + Number(button.dataset.timeStep);
      fillCompleteTime(Schedule.clock(minute));
    });
  }
  $("cancel-completion").addEventListener("click", () => {
    $("complete-form").hidden = true;
    $("complete-stop").focus();
  });
  $("skip-stop").addEventListener("click", toggleSkip);
  $("gate-arrival").addEventListener("change", event => assignGate(event.target.value));
  $("gate-default").addEventListener("click", () => assignGate(""));
  $("replan").addEventListener("click", () => {
    $("replan-time").value = Live.jstTime(Date.now());
    rescueOriginPicked = false;
    $("replan-origin").replaceChildren(...rescueCandidates().map(visit => {
      const option = element("option", "", "#" + visit.number + " " + visit.shortName);
      option.value = visit.key;
      return option;
    }));
    chooseRest(0);
    $("replan-dialog").showModal();
  });
  $("replan-time").addEventListener("input", renderPreview);
  $("replan-origin").addEventListener("change", () => {
    rescueOriginPicked = true;
    renderPreview();
  });
  for (const button of document.querySelectorAll("[data-rest]")) {
    button.addEventListener("click", () => chooseRest(Number(button.dataset.rest)));
  }
  $("replan-form").addEventListener("submit", event => {
    event.preventDefault();
    renderPreview();
    if (!preview) return;
    applyAdjustment(preview);
    $("replan-dialog").close();
  });
  $("restore-baseline").addEventListener("click", () => {
    state.adjustment = null;
    saveState();
    renderRoute();
  });
  $("ollivanders-cut").addEventListener("click", toggleOllivanders);
  $("christmas-alternative").addEventListener("click", event => assignTime("christmas", event.currentTarget.dataset.time));
  $("share-schedule").addEventListener("click", shareSchedule);
  $("apply-import").addEventListener("click", () => {
    applyImported();
    $("import-dialog").close();
  });
  $("import-dialog").addEventListener("close", () => { pendingImport = null; });
  window.addEventListener("hashchange", readSharedLink);
  $("pwa-update").addEventListener("click", () => location.reload());
  $("detail-note").addEventListener("input", event => {
    if (!detail) return;
    if (event.target.value) state.notes[detail.key] = event.target.value;
    else delete state.notes[detail.key];
    saveState();
  });

  $("copy-stops").addEventListener("click", copyStops);
  $("reset").addEventListener("click", () => $("reset-dialog").showModal());
  $("cancel-reset").addEventListener("click", () => $("reset-dialog").close());
  $("confirm-reset").addEventListener("click", resetDay);
  $("gps-toggle").addEventListener("click", toggleGps);
  $("recenter").addEventListener("click", () => {
    if (map && gpsPosition) map.setView([gpsPosition.latitude, gpsPosition.longitude], Math.max(map.getZoom(), 17));
  });

  window.addEventListener("offline", () => {
    tileLayer?.remove();
    updateConnection();
  });
  window.addEventListener("online", () => {
    tileLayer?.addTo(map);
    updateConnection();
  });
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    $("install").hidden = false;
  });
  $("install").addEventListener("click", async () => {
    const prompt = installPrompt;
    installPrompt = null;
    $("install").hidden = true;
    if (prompt) await prompt.prompt().catch(() => {});
  });
  window.addEventListener("appinstalled", () => { $("install").hidden = true; });
  // Không để lần quay lại qua bfcache khôi phục một đồng hồ hay trạng thái GPS cũ.
  window.addEventListener("pagehide", () => {
    clearGpsWatch();
    gpsStatus = "off";
    gpsError = "";
  });
  window.addEventListener("load", queueMapSizeRefresh);
  window.addEventListener("pageshow", () => { tick(); renderGps(); queueMapSizeRefresh(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
}

async function registerOffline() {
  if (!("serviceWorker" in navigator) || !["https:", "http:"].includes(location.protocol)) return;
  const worker = navigator.serviceWorker;
  let hadController = Boolean(worker.controller);
  worker.addEventListener("controllerchange", () => {
    if (hadController && worker.controller) $("pwa-update").hidden = false;
    hadController = Boolean(worker.controller);
  });
  try {
    const registration = await worker.register("./sw.js", { updateViaCache: "none" });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && navigator.onLine) registration.update().catch(() => {});
    });
    await worker.ready;
    offlineReady = true;
    updateConnection();
  } catch (error) {
    console.warn("Chưa lưu được dữ liệu ngoại tuyến", error);
  }
}

bindEvents();
showView("map");
if (refreshLegacyAdjustment()) saveState();
renderRoute();
renderGps();
updateConnection();
setInterval(tick, 1000);
initializeMap();
registerOffline();
Live.start(onLiveUpdate);
readSharedLink();
