"use strict";

const $ = id => document.getElementById(id);
const SRI = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
const LEAFLET_CDN = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js";
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const STORAGE_KEY = "ujp-usj:" + new URL(".", location.href).pathname + ":" + TRIP_DATE;
const PROGRESS_KEY = STORAGE_KEY + ":3.9.7";
const SCHEDULE_MODEL = 11;
const CALIBRATE = new URLSearchParams(location.search).get("calibrate") === "1";
const BY_ID = new Map(STOPS.map(stop => [stop.id, stop]));
const EXTRA_PLACES = new Map([
  ...Object.entries(OUTDOOR_SHOWS).map(([id, place]) => [id, { ...place, scheduled: true }]),
  ...Object.entries(LIGHT_RIDES),
  ...Object.entries(WISHLIST).filter(([id, place]) => place.walkNode && !Object.hasOwn(OUTDOOR_SHOWS, id)).map(([id, place]) => [id, {
    ...place, wishlistOnly: true, dwell: place.dwell ?? 25
  }]),
  ...AMENITIES.map(place => [place.id, { ...place, dwell: place.kind === "wc" ? 7 : 15 }])
].map(([id, place]) => {
  const [lat, lng] = WALKWAY_NODES[place.walkNode];
  const key = "extra:" + id;
  return [key, { lat, lng, name: ATTRACTIONS[id]?.name ?? place.name, ...place, key, activity: ATTRACTIONS[id] ? id : "" }];
}));
const STOP_KEYS = new Set([...STOPS.map(stop => String(stop.id)), CHRISTMAS_VISIT.key, HARRY_EVENING_VISIT.key,
  NINTENDO_EVENING_VISIT.key, ...EXTRA_PLACES.keys()]);
const REST_CHOICES = [0, 15, 30];
const PIN_EXTRAS = new Set(["hippogriff", "minionsWinter", "parade", "christmas"]);
const ACTIVITY_KINDS = { ride: "Trò chơi", show: "Show diễn", meet: "Gặp gỡ", walk: "Tham quan" };
const SHOW_KEYS = new Set([...Object.keys(OUTDOOR_SHOWS), ...INDOOR_SHOWS, "waterworld", "parade", "christmas", "cinema"]);
const MEET_KEYS = new Set(["dinosaurMeet", "minionsWinter", ...Object.keys(ATTRACTIONS).filter(key => ATTRACTIONS[key].kind === "meet")]);
// Thời lượng công bố trên trang trò chơi USJ cho những suất API chỉ có giờ bắt đầu.
const INDOOR_SHOW_MINUTES = { sing: 20, george: 20, monsters: 30 };
const OUTSIDE_RIDES = new Set(["dream", "dinosaur"]);
const EXPRESS_KEYS = new Set(Object.values(Schedule.EXPRESS_RIDES).flat());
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
  B: "Một show ngắn ở Hollywood nếu kịp → vé Minion → JAWS nếu mở → show Giáng sinh."
};
const PLANNED_EVENTS = { parade: "14:00", christmas: "17:30" };
const VIEWS = ["map", "timeline", "prepare", "stats"];
const CLOCK = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Tokyo", hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit"
});
const DISTANCE_FORMAT = new Intl.NumberFormat("vi-VN");
const CROWD_LEVELS = [
  { upper: 30, label: "Thưa", tone: "low", range: "Dưới 30′" },
  { upper: 60, label: "Vừa", tone: "medium", range: "30–59′" },
  { upper: 100, label: "Đông", tone: "high", range: "60–99′" },
  { upper: Infinity, label: "Rất đông", tone: "peak", range: "Từ 100′" }
];

let toastTimer;
let undoToast;
const displacedRides = new Map();
let state = loadState();
let visits = [];
let nextStop = null;
let detail = null;
let detailTrigger = null;
let detailActivity = "";
let pendingCompletion = null;
let pendingRescue = null;
let pendingSkip = "";
let waitShowAll = false;
let waitTimingRows = [];
let waitScheduleKey = "";
let waitClockMinute = -1;
let expressStop = null;
let urgentExpressStop = null;
let queueAlert = null;
let lastAdviceMinute = "";
let currentView;
let installPrompt = null;
let offlineReady = false;
let baselineDraft;
let liveSnapshot;
let liveProposal;
let liveNotice = "";
let liveUndo;
let changedVisits = new Set();
let timelineBlocks = [];
let hasAutoScrolledTimeline = false;
let gapTarget = "";
let gapUpdatedMinute = -1;
let gapGpsNode;
let preview = null;
let previewRest = 0;
let rescueOriginPicked = false;
let useCurrentQuickTime = false;
let recordingArrival = false;
let pendingImport = null;
let waitFilter = "route";

let map = null;
let leaflet = null;
let tileLayer = null;
const loadedTiles = new Map();
let liveBaseVisible = false;
let mapInMotion = false;
let route = null;
let routeCasing = null;
let userHasPanned = false;
let userDot = null;
let accuracyCircle = null;
let offlineMapLoaded = false;
let offlineMapError = false;
let mapLibraryError = false;
const pins = new Map();
let mapFilter = "itinerary";
let amenityLayer = null;
let amenityDestination = null;
let guidanceLine = null;
let guidanceMarkers = null;
let guidance = null;
let amenityLayerKey = "";
let nearbySnapshot = "";
let mapResizeTimer;
let mapDrawn = false;
let mapDrawVersion = 0;
let baseOverlay = null;

let watchId = null;
let gpsSession = 0;
let gpsStatus = "off";
let gpsPosition = null;
let gpsError = "";

function blankState() {
  return {
    progressModel: 2, plan: "A", done: [], passed: {}, skipped: [], arrived: {}, queuedAt: {}, finished: {}, notes: {}, prepared: [], skipOllivanders: false,
    evening: "", parade: "", christmas: "", gate: "", gateOpen: "", simulatedTime: "",
    adjustment: null, rescueRestore: null, baselineSchedule: null, insertedStops: [], deferredRides: [], pickedRides: [], urgentRides: [], unpickedRides: [], playedRides: []
  };
}

function validTime(value) {
  return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : "";
}

function knownVisit(key) {
  const extra = EXTRA_PLACES.get(key);
  if (extra) return { ...extra, shortName: extra.name };
  const special = [CHRISTMAS_VISIT, HARRY_EVENING_VISIT, NINTENDO_EVENING_VISIT].find(visit => visit.key === key);
  const base = BY_ID.get(special?.locationId ?? Number(key));
  return base ? { ...base, ...special, key } : null;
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
  const passed = Object.fromEntries(Object.entries(stored.progressModel === 2 ? stored.passed ?? {} : {}).filter(([key, source]) =>
    STOP_KEYS.has(key) && done.includes(source) && key !== source && !done.includes(key) && !skipped.includes(key)));
  const arrived = Object.fromEntries(Object.entries(stored.arrived ?? {}).filter(([key, time]) =>
    STOP_KEYS.has(key) && validTime(time) && (!finished[key] || time <= finished[key].time)));
  const queuedAt = Object.fromEntries(Object.entries(stored.queuedAt ?? {}).filter(([key, record]) =>
    Schedule.NINTENDO_KEYS.includes(key) && validTime(record?.time) && typeof record.day === "string"));
  const rides = (list, accept) => Array.isArray(list)
    ? [...new Set(list.filter(key => Object.hasOwn(WISHLIST, key) && accept(WISHLIST[key])))] : [];
  const unpickedRides = rides(stored.unpickedRides, place => place.parentStopId && !place.locked);
  const insertedStops = readInserted(stored.insertedStops);
  const insertedActivities = new Set(insertedStops.map(item => EXTRA_PLACES.get(item.key).activity));
  // Liên kết và dữ liệu cũ chỉ có mốc hoàn thành chặng.
  const played = Array.isArray(stored.playedRides) ? stored.playedRides : done.flatMap(key => {
    const visit = knownVisit(key);
    if (visit?.activity) return [visit.activity];
    const activities = visit?.planOverrides?.[plan]?.activities ?? visit?.activities ?? [];
    return activities.filter(activity => !unpickedRides.includes(activity) && !insertedActivities.has(activity)
      && !(activity === "ollivanders" && stored.skipOllivanders) && !stored.deferredRides?.includes?.(activity));
  });
  return {
    progressModel: 2, plan, done, passed, skipped, arrived, queuedAt, finished, skipOllivanders: stored.skipOllivanders === true,
    evening: validTime(stored.evening), gate: validTime(stored.gate), gateOpen: validTime(stored.gateOpen),
    insertedStops,
    pickedRides: rides(stored.pickedRides, place => !place.parentStopId),
    urgentRides: rides(stored.urgentRides, place => !place.parentStopId).filter(key => stored.pickedRides?.includes?.(key)),
    unpickedRides,
    playedRides: [...new Set(played.filter(key => trackableRide(key) && !(key === "ollivanders" && stored.skipOllivanders)))],
    deferredRides: Array.isArray(stored.deferredRides) ? stored.deferredRides.filter(key => Object.hasOwn(ATTRACTIONS, key)) : [],
    parade: validTime(stored.parade), christmas: validTime(stored.christmas),
    adjustment: readAdjustment(stored.adjustment, plan),
    baselineSchedule: readAdjustment(stored.baselineSchedule, plan)
  };
}

function readInserted(value) {
  if (!Array.isArray(value)) return [];
  const result = new Map();
  for (const item of value) {
    const place = EXTRA_PLACES.get(item?.key);
    if (!place || (item.before !== "" && (!STOP_KEYS.has(item.before) || EXTRA_PLACES.has(item.before)))
        || !Number.isInteger(item.dwell) || item.dwell < 1 || item.dwell > 90
        || !Number.isInteger(item.wait) || item.wait < 0 || item.wait > 1440
        || (place.scheduled && item.slot != null && (!Number.isInteger(item.slot) || item.slot < 0 || item.slot >= 1440))) continue;
    result.set(item.key, { key: item.key, before: item.before, slot: place.scheduled ? item.slot ?? null : null,
      wait: item.wait, dwell: item.dwell, urgent: item.urgent === true });
  }
  return [...result.values()].slice(0, 12);
}

function readAdjustment(value, plan) {
  if (value?.plan !== plan || !Number.isInteger(value.start) || value.start < 0 || value.start >= 1440
      || !REST_CHOICES.includes(value.rest) || !Array.isArray(value.rows) || value.rows.length > STOP_KEYS.size) return null;
  const fields = ["arrival", "start", "end", "originalStart", "walk", "express", "standby", "dwell", "gateQueue",
    "gap", "late", "deadline", "meetBy", "earliest", "trim", "showStart", "anchorStart"];
  const rows = [];
  const used = new Set();
  for (const row of value.rows) {
    if (!STOP_KEYS.has(row?.key) || used.has(row.key)
        || !Number.isInteger(row.arrival) || !Number.isInteger(row.originalStart)
        || (!row.excluded && (!Number.isInteger(row.start) || !Number.isInteger(row.end)))
        || fields.some(key => row[key] != null && (!Number.isInteger(row[key]) || row[key] < 0 || row[key] > 3000))) return null;
    used.add(row.key);
    const timing = Object.fromEntries(fields.filter(key => row[key] != null).map(key => [key, row[key]]));
    rows.push({ ...timing, key: row.key, excluded: row.excluded === true,
      indoorKey: INDOOR_SHOWS.includes(row.indoorKey) ? row.indoorKey : "",
      meters: Number.isInteger(row.meters) && row.meters >= 0 && row.meters <= 10000 ? row.meters : undefined,
      showKey: Object.hasOwn(OUTDOOR_SHOWS, row.showKey) ? row.showKey : "",
      anchor: row.anchor === true, reason: ["late", "closing", "wonderland", "window"].includes(row.reason) ? row.reason : "",
      previousKey: STOP_KEYS.has(row.previousKey) ? row.previousKey : "",
      moved: row.moved === true, movedFor: STOP_KEYS.has(row.movedFor) ? row.movedFor : "" });
  }
  return {
    plan, start: value.start, rest: value.rest, rows, fromGPS: value.fromGPS === true,
    model: value.model === SCHEDULE_MODEL ? SCHEDULE_MODEL : 1, rescue: value.rescue === true,
    fromKey: STOP_KEYS.has(value.fromKey) ? value.fromKey : "",
    unplaced: Object.fromEntries(Object.entries(value.unplaced ?? {}).filter(([key, reason]) =>
      EXTRA_PLACES.has(key) && typeof reason === "string" && reason.length <= 240)),
    walk: Number.isInteger(value.walk) && value.walk >= 0 && value.walk <= 1500 ? value.walk : 0
  };
}

function loadState() {
  try {
    const stored = JSON.parse(localStorage.getItem(PROGRESS_KEY)
      ?? localStorage.getItem(STORAGE_KEY + ":3.9.5")
      ?? localStorage.getItem(STORAGE_KEY + ":3.9.4")
      ?? localStorage.getItem(STORAGE_KEY + ":3.9.2")
      ?? localStorage.getItem(STORAGE_KEY + ":3.9.1")
      ?? localStorage.getItem(STORAGE_KEY + ":3.9") ?? localStorage.getItem(STORAGE_KEY + ":3.7") ?? localStorage.getItem(STORAGE_KEY + ":3.6")
      ?? localStorage.getItem(STORAGE_KEY + ":3.5.1")
      ?? localStorage.getItem(STORAGE_KEY + ":3.5") ?? localStorage.getItem(STORAGE_KEY + ":3.4")
      ?? localStorage.getItem(STORAGE_KEY + ":3.3") ?? localStorage.getItem(STORAGE_KEY + ":3.2")
      ?? localStorage.getItem(STORAGE_KEY + ":3.1")
      ?? localStorage.getItem(STORAGE_KEY)) ?? {};
    return {
      ...readProgress(stored),
      simulatedTime: validTime(stored.simulatedTime),
      rescueRestore: stored.rescueRestore?.plan === stored.plan && typeof stored.rescueRestore?.inputs === "string"
        ? { plan: stored.plan, inputs: stored.rescueRestore.inputs, adjustment: readAdjustment(stored.rescueRestore.adjustment, stored.plan) }
        : null,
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

function gateMinute() {
  const time = state.arrived["1"] || state.gate;
  return time ? Schedule.minutes(time) : PARK_TIMES.defaultArrival;
}

function openingMinute() {
  return Schedule.minutes(state.gateOpen || Live.opening(TRIP_DATE)) || PARK_TIMES.publishedOpen;
}

function showSlots() {
  const today = Live.jstDate();
  return Object.fromEntries(Object.entries(OUTDOOR_SHOWS).map(([key, def]) => {
    const todayOrTrip = Live.performances(ATTRACTIONS[key], TRIP_DATE);
    const performances = todayOrTrip.length || today === TRIP_DATE
      ? todayOrTrip : Live.performances(ATTRACTIONS[key], today);
    const place = EXTRA_PLACES.get("extra:" + key);
    return [key, performances.map(({ start, end }) => ({
      key, place, start: Schedule.minutes(Live.jstTime(start)), reference: !todayOrTrip.length && today !== TRIP_DATE,
      dwell: Number.isFinite(end) && end > start ? Math.ceil((end - start) / 60000) : def.dwell
    }))];
  }));
}

function ollivandersStop() {
  return state.plan === "A" ? HARRY_EVENING_VISIT.key : "5";
}

function planShortShow(visit) {
  const choices = visit.activities.filter(key => !visit.deferred?.includes(key) && !visit.playedHere?.includes(key))
    .map(key => ({ key, live: Live.wait(ATTRACTIONS[key]), duration: INDOOR_SHOW_MINUTES[key] }))
    .filter(({ live }) => !["DOWN", "REFURBISHMENT"].includes(live.status)
      && !(live.status === "CLOSED" && Live.isFresh() && Live.jstDate() === TRIP_DATE));
  const duration = choice => choice.duration + (choice.live.minutes ?? visit.defaultWait);
  const show = choices.sort((a, b) => Number(a.live.minutes === null) - Number(b.live.minutes === null)
    || duration(a) - duration(b))[0];
  visit.indoorKey = show?.key ?? "";
  visit.waitsFor = show ? [show.key] : [];
  visit.originalWaitsFor = null;
  visit.dwellMinutes = visit.minDwell = show?.duration ?? 0;
  if (!show) visit.defaultWait = 0;
}

function planningRoute(baseline = false, currentKey = "") {
  const inserted = new Set(baseline ? [] : state.insertedStops.map(item => EXTRA_PLACES.get(item.key).activity));
  const selected = new Set(baseline ? [] : state.pickedRides);
  const scheduled = PLAN_ROUTES[state.plan].map(entry => {
    const base = BY_ID.get(entry?.locationId ?? entry);
    const stop = typeof entry === "number" ? base : { ...base, ...entry };
    const visit = { ...stop, ...stop.planOverrides?.[state.plan], key: stop.key ?? String(stop.id) };
    if (state.plan === "B") visit.softShows = [];
    if (visit.softShows) visit.softShows = visit.softShows.filter(key => !selected.has(key) && !inserted.has(key));
    if (visit.event) visit.eventStart = Schedule.minutes(eventTime(visit.event).time);
    if (!baseline && visit.activities?.includes("ollivanders") && (state.skipOllivanders || inserted.has("ollivanders"))) {
      visit.name = visit.id === 5 ? BY_ID.get(5).name : "Harry Potter — Ngắm lâu đài lên đèn";
      visit.dwellMinutes -= OLLIVANDERS_MINUTES;
      visit.minDwell -= OLLIVANDERS_MINUTES;
      visit.activities = visit.activities.filter(key => key !== "ollivanders");
      visit.tips = visit.id === 5 ? BY_ID.get(5).tips : CASTLE_TIPS;
    }
    if (!baseline) {
      const disabled = (visit.activities ?? []).filter(key => state.unpickedRides.includes(key) && key !== "ollivanders");
      const group = (visit.activities ?? []).filter(trackableRide);
      const playedHere = visit.key === currentKey && group.length > 1
        ? group.filter(key => state.playedRides.includes(key) && !inserted.has(key)) : [];
      const playedNow = playedHere.filter(key => !disabled.includes(key) && !(key === "ollivanders" && state.skipOllivanders));
      const dwell = key => ATTRACTIONS[key].dwell ?? RIDE_DETAILS[key]?.dwell ?? WISHLIST[key]?.dwell ?? 0;
      visit.playedDwell = playedNow.reduce((total, key) => total + dwell(key), 0);
      const reduceKeys = new Set([...disabled, ...playedNow]);
      const reduction = disabled.reduce((total, key) => total + dwell(key), visit.playedDwell);
      if (reduction) {
        visit.childDwellCut = reduction;
        visit.originalWaitsFor = visit.waitsFor;
        visit.originalDefaultWait = visit.defaultWait;
      }
      visit.dwellMinutes = Math.max(0, visit.dwellMinutes - reduction);
      if (visit.minDwell != null) visit.minDwell = Math.max(0, visit.minDwell - reduction);
      visit.activities = visit.activities?.filter(key => !inserted.has(key) && !disabled.includes(key)) ?? [];
      visit.waitsFor = visit.waitsFor?.filter(key => !reduceKeys.has(key));
      if (visit.waitsFor && !visit.waitsFor.length && reduceKeys.size) visit.defaultWait = 0;
      visit.deferred = visit.activities?.filter(key => state.deferredRides.includes(key)) ?? [];
      visit.playedHere = playedHere;
      if (visit.deferred.length) {
        if (visit.id !== 2 && visit.id !== 10) {
          visit.dwellMinutes = Math.max(visit.id === 5 ? 20 : 10, visit.dwellMinutes - 15 * visit.deferred.length);
        }
        visit.waitsFor = visit.waitsFor?.filter(key => !visit.deferred.includes(key));
      }
    }
    if (visit.oneShow) planShortShow(visit);
    return visit;
  });
  if (state.evening) {
    const start = Schedule.minutes(state.evening);
    const index = scheduled.findIndex(visit => visit.id > 5
      && (visit.eventStart ?? Schedule.minutes(visit.timedStart)) > start);
    scheduled.splice(index < 0 ? scheduled.length : index, 0,
      { ...BY_ID.get(3), ...NINTENDO_EVENING_VISIT, eventStart: start });
  }
  if (baseline) return scheduled;
  const anchors = new Set(scheduled.filter(visit => !isDone(visit) && !isSkipped(visit) && !state.passed[visit.key]).map(visit => visit.key));
  const insertedVisits = state.insertedStops.map(item => {
    const place = EXTRA_PLACES.get(item.key);
    const fixed = anchors.has(item.before) && (!place.scheduled || item.slot != null);
    return { ...extraVisit(place, fixed ? item : { ...item, slot: null }), before: fixed ? item.before : "", floating: !fixed };
  });
  return [...scheduled.flatMap(visit => [...insertedVisits.filter(item => item.before === visit.key), visit]),
    ...insertedVisits.filter(item => item.floating)];
}

function extraVisit(place, item, wishlist = false) {
  const liveWait = place.activity ? Live.wait(ATTRACTIONS[place.activity]).minutes : null;
  const planned = WISHLIST[place.activity];
  return { ...place, id: place.key, shortName: place.name, type: place.scheduled ? "event" : "non-express", wishlist,
    extra: true, showExtra: place.scheduled, eventStart: item.slot, dwellMinutes: item.dwell, urgent: item.urgent === true,
    extraWait: place.scheduled ? 0 : liveWait ?? item.wait, activities: place.activity ? [place.activity] : [],
    landmarks: place.area ?? planned?.area ?? "Xem ghim trên bản đồ công viên.", tips: place.note ?? planned?.description ?? "" };
}

function wishlistVisits() {
  const manual = new Set(state.insertedStops.map(item => item.key));
  const keys = new Set([...state.pickedRides.map(key => "extra:" + key), ...state.done.filter(key => {
    const place = EXTRA_PLACES.get(key);
    return place && WISHLIST[place.activity] && !WISHLIST[place.activity].parentStopId;
  })]);
  return [...keys].filter(key => !manual.has(key)).map(key => {
    const place = EXTRA_PLACES.get(key);
    return extraVisit(place, { slot: null, dwell: place.dwell, wait: place.defaultWait ?? 0,
      urgent: state.urgentRides.includes(place.activity) }, true);
  });
}

function solve(route, request, { shows = showSlots(), ...options } = {}) {
  return Schedule.optimize(route, request, {
    waits: Object.fromEntries(Object.entries(ATTRACTIONS).map(([key, attraction]) => [key, Live.wait(attraction).minutes])),
    finished: state.finished, crowded: walkFactor(), gateArrival: gateMinute(), gateOpen: openingMinute(),
    shows, ...options
  });
}

function makeBaseline() {
  const route = planningRoute(true);
  const start = gateMinute();
  const result = solve(route, { start, rest: 0, origin: route[0] });
  for (const row of result.rows) row.originalStart = row.start ?? row.anchorStart ?? row.arrival;
  return { plan: state.plan, model: SCHEDULE_MODEL, start, rest: 0, fromKey: "1", rows: result.rows, walk: result.walk };
}

function baselineSchedule() {
  return state.baselineSchedule ?? (baselineDraft ??= makeBaseline());
}

function originalRoute(currentKey = "") {
  const baseline = baselineSchedule();
  return [...planningRoute(false, currentKey), ...wishlistVisits()].map((visit, index) => {
    const row = baseline.rows.find(item => item.key === visit.key);
    const start = visit.eventStart ?? row?.start ?? (visit.timedStart ? Schedule.minutes(visit.timedStart) : row?.arrival)
      ?? (visit.extra ? undefined : baseline.start);
    const end = Number.isFinite(visit.eventStart) ? start + visit.dwellMinutes
      : row?.end ?? Math.min(PARK_TIMES.last, start + visit.dwellMinutes);
    return { ...visit, time: Number.isFinite(start) ? scheduleRange(start, end) : "", forecastStart: start,
      baselineEnd: row?.end, number: index + 1 };
  });
}

function scheduleRange(start, end) {
  return Schedule.clock(start) + "–" + Schedule.clock(Math.max(start, end));
}

function routeVisits() {
  const original = originalRoute();
  const schedule = state.adjustment ?? baselineSchedule();
  const byKey = new Map(original.map(visit => [visit.key, visit]));
  const scheduled = schedule.rows.flatMap(row => {
    const visit = byKey.get(row.key);
    if (!visit || isDone(visit) || isSkipped(visit)) return [];
    const time = row.excluded || Number.isFinite(visit.eventStart) ? visit.time : scheduleRange(row.start, row.end);
    if (visit.oneShow) {
      visit.activities = row.indoorKey ? [row.indoorKey] : [];
      visit.name = "Hollywood — " + (row.indoorKey ? ATTRACTIONS[row.indoorKey].name : "Nghỉ chân trước khi đi tiếp");
      if (!row.indoorKey) visit.tips = "Không có suất nào vừa lịch. Nghỉ chân rồi đi tiếp để giữ giờ vé.";
    }
    return [{ ...visit, time, forecast: row }];
  });
  const scheduledKeys = new Set(scheduled.map(visit => visit.key));
  const ordered = scheduled.slice();
  for (const visit of original) {
    if (scheduledKeys.has(visit.key) || (visit.wishlist && !isDone(visit) && !isSkipped(visit) && !state.passed[visit.key])) continue;
    const savedSlot = visit.showExtra ? state.insertedStops.find(item => item.key === visit.key)?.slot : null;
    const entry = Number.isFinite(savedSlot) && isDone(visit) ? { ...visit, time: scheduleRange(savedSlot, savedSlot + visit.dwellMinutes) } : visit;
    if (entry.oneShow && isDone(entry)) entry.activities = entry.activities.filter(key => state.playedRides.includes(key));
    const finish = Schedule.minutes(state.finished[visit.key]?.time);
    const at = Number.isFinite(finish) ? finish : Schedule.minutes(entry.time);
    const index = Number.isFinite(at) ? ordered.findIndex(current =>
      (current.forecast?.start ?? current.forecast?.anchorStart ?? current.forecast?.arrival
        ?? Schedule.minutes(state.finished[current.key]?.time ?? current.time)) > at) : -1;
    ordered.splice(index < 0 ? ordered.length : index, 0, entry);
  }
  const minute = progressMinute(schedule);
  return ordered.map((visit, index) => ({ ...visit, number: index + 1, missed: displayedMissedReason(visit, minute) }));
}

function renderTimes() {
  if ($("evening-time") !== document.activeElement) $("evening-time").value = state.evening;
  $("clear-evening").disabled = !state.evening;
  $("parade-time-field").hidden = state.plan === "B";
  optionalText("evening-confirm", timeConfirmation(state.evening));
  for (const key of Object.keys(PLANNED_EVENTS)) {
    const value = eventTime(key);
    const input = $(key + "-time");
    if (input !== document.activeElement) input.value = value.time;
    setText(key + "-source", value.source);
    optionalText(key + "-confirm", timeConfirmation(value.time));
    $("clear-" + key).disabled = !state[key];
  }
  renderGate();
}

function timeConfirmation(time) {
  if (!time) return "";
  const [hour, minute] = time.split(":").map(Number);
  const period = hour === 0 ? "đêm" : hour < 12 ? "sáng" : hour < 13 ? "trưa" : hour < 18 ? "chiều" : "tối";
  return time + " (" + (hour % 12 || 12) + " giờ" + (minute ? " " + minute : "") + " " + period + ")";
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

function toast(message, undo, dialog) {
  const displaced = [...displacedRides.values()];
  displacedRides.clear();
  if (displaced.length) message = [message, ...displaced].filter(Boolean).join(" ");
  const notice = $("toast");
  if (dialog?.open) dialog.append(notice);
  else if (notice.parentNode !== document.body) document.body.append(notice);
  setText("toast-message", message);
  $("toast").hidden = !message;
  $("toast-undo").hidden = !undo;
  undoToast = undo;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $("toast").hidden = true;
    undoToast = null;
  }, displaced.length ? 7500 : undo ? 5000 : 3300);
}

function isDone(visit) {
  return state.done.includes(visit.key);
}

function isPassed(visit) {
  return !isDone(visit) && !isSkipped(visit) && Boolean(state.passed[visit.key] || visit.missed);
}

function isSkipped(visit) {
  return state.skipped.includes(visit.key);
}

function isPending(visit) {
  return !isDone(visit) && !isSkipped(visit) && !isPassed(visit);
}

function actionableVisit(visit) {
  return isPending(visit) && Boolean(visit.time) && (!visit.forecast?.excluded
    || (visit.event && Number.isFinite(visit.eventStart)));
}

function progressMinute(schedule = state.adjustment ?? baselineSchedule()) {
  const clock = state.simulatedTime || Live.jstDate() === TRIP_DATE ? clockMinute() : 0;
  const recorded = Object.values(state.finished).map(item => Schedule.minutes(item.time)).filter(Number.isFinite);
  return Math.max(schedule.start, clock, ...recorded);
}

function displayedMissedReason(visit, minute) {
  // Khi đang thử lịch trước ngày đi, đối chiếu suất diễn với đồng hồ đang hiển thị.
  // Chỉ đổi trạng thái trên màn hình, giữ mốc đã ghi và giờ vé của lịch 25/12.
  const rehearsal = !state.simulatedTime && Live.jstDate() < TRIP_DATE
    && (state.done.length > 0 || useCurrentQuickTime);
  if (rehearsal && (visit.event || visit.showExtra)) minute = Math.max(minute, clockMinute());
  return missedReason(visit, minute);
}

function missedReason(visit, minute) {
  if (isDone(visit) || isSkipped(visit)) return "";
  const slot = visit.eventStart ?? (visit.showExtra ? visit.forecast?.anchorStart : undefined);
  if (Number.isFinite(slot)) {
    return minute >= slot + visit.dwellMinutes ? "Đã lỡ suất " + Schedule.clock(slot) : "";
  }
  if (state.arrived[visit.key]) return "";
  const close = Schedule.minutes(visit.timedEnd);
  if (Number.isFinite(close)) return minute > close ? "Khung vé đã qua · " + ticketWindow(visit) : "";
  if (visit.extra || visit.event) return "";
  const end = visit.forecast?.end ?? visit.baselineEnd;
  if (end <= minute) return "Đã qua";
  return "";
}

function passedLabel(visit) {
  return visit.missed || "Đã qua";
}

function crowdLevel(minutes) {
  return CROWD_LEVELS.find(level => minutes < level.upper) ?? CROWD_LEVELS.at(-1);
}

function crowdEstimate() {
  const waits = CROWD_SAMPLE.map(key => Live.wait(ATTRACTIONS[key]).minutes).filter(value => value !== null);
  if (!waits.length) return null;
  const average = Math.round(waits.reduce((total, wait) => total + wait, 0) / waits.length);
  const level = crowdLevel(average);
  return { ...level, text: level.label + " · Trung bình " + average + " phút, cao nhất " + Math.max(...waits) + " phút" };
}

function liveBadge(key, compact = false) {
  const activity = ATTRACTIONS[key];
  const { minutes, status, label, old, next } = describeRide(key);
  const count = minutes === null ? "" : minutes + " phút";
  const schedule = minutes === null && next != null ? "Suất tiếp " + Live.jstTime(next) + " giờ Nhật" : "";
  if (compact && minutes === null && !status && !schedule) return null;
  const availableLabel = status ? label : schedule ? "" : label;
  const parts = compact ? [activity.name, count, availableLabel, schedule]
    : [availableLabel, count && ("Hàng thường " + count), schedule];
  if (old && (status || schedule)) parts.push("Đã lưu");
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

function expressBadge(visit, key, old) {
  const activity = ATTRACTIONS[key];
  const { status, minutes, label } = Live.describe(activity);
  const actual = Schedule.EXPRESS_SOURCE[visit.id] === key ? state.finished[visit.key]?.wait : null;
  const parts = [
    activity.name,
    actual != null ? "Chờ Express thực tế " + actual + " phút"
      : key === "jaws" ? "Hỏi nhân viên về Choice B cho Red Alert"
        : minutes != null ? "Express ước tính " + Schedule.expressLabel(Schedule.expressQueueRange(minutes)) : "",
    minutes != null ? "Hàng thường " + minutes + " phút" + (old ? " (đã lưu)" : "") : "",
    label
  ];
  const badge = element("span", "live-badge express-wait", parts.filter(Boolean).join(" · "));
  badge.dataset.status = old && minutes != null ? "OLD" : status ?? "";
  if (minutes != null) badge.append(" · ", crowdTag(minutes));
  return badge;
}

function trackableRide(key) {
  return Object.hasOwn(ATTRACTIONS, key) && !["hippogriff", "parade", "christmas"].includes(key);
}

function getProgressStats(route, progress) {
  const result = new Map();
  let doneStops = 0;
  let passedStops = 0;
  for (const visit of route) {
    if (progress.done.includes(visit.key)) doneStops++;
    else if (!progress.skipped.includes(visit.key) && (progress.passed[visit.key] || visit.missed)) passedStops++;
    if (progress.skipped.includes(visit.key)) continue;
    for (const key of visit.activities ?? []) {
      if (key === "ollivanders" && progress.skipOllivanders) continue;
      if (trackableRide(key) && (!OUTSIDE_RIDES.has(key) || visit.extra) && !result.has(key)) result.set(key, visit);
    }
  }
  const playedRides = [...result.keys()].filter(key => progress.playedRides.includes(key)).length;
  const remainingRides = [...result].filter(([key, visit]) => !progress.playedRides.includes(key)
    && !(progress.passed[visit.key] || visit.missed)).length;
  return { totalStops: route.length, doneStops, passedStops, totalRides: result.size, playedRides, remainingRides,
    pastRides: result.size - playedRides - remainingRides, rideVisits: result };
}

function rideInfo(key) {
  const { description, thrill } = { ...WISHLIST[key], ...ATTRACTIONS[key], ...RIDE_DETAILS[key] };
  const intensity = thrill === true ? "Mạnh" : thrill ?? "Nhẹ";
  return { description, intensity };
}

function setPlayedRide(key, checked) {
  state.playedRides = checked ? [...new Set([...state.playedRides, key])] : state.playedRides.filter(ride => ride !== key);
  const current = nextStop;
  const group = (current?.activities ?? []).filter(trackableRide);
  if (group.length > 1 && group.includes(key)) {
    const previous = state.adjustment ?? baselineSchedule();
    const order = visits.map(visit => visit.key);
    applyAdjustment(calculate(previous.start, previous.rest, previous.fromKey, previous.rescue, { order, keepOrder: true }));
  } else {
    saveState();
    renderWaitChart();
    refreshTripAdvice();
    updateExpress(Date.now());
    renderDetailLive();
    if ($("ride-dialog").open) $("ride-info").replaceChildren(activityRow(key));
    if ($("wishlist-dialog").open) renderWishlist();
  }
}

function playedToggle(key) {
  const control = element("label", "played-toggle");
  const input = element("input", "");
  const name = "Đã chơi " + ATTRACTIONS[key].name;
  input.type = "checkbox";
  input.checked = state.playedRides.includes(key);
  input.disabled = key === "ollivanders" && state.skipOllivanders;
  input.dataset.playedRide = key;
  input.setAttribute("aria-label", name);
  control.title = name;
  control.append(input);
  control.addEventListener("click", event => event.stopPropagation());
  input.addEventListener("change", () => {
    const dialog = input.closest("dialog");
    setPlayedRide(key, input.checked);
    if (input.checked) toast("Đã đánh dấu đã chơi " + ATTRACTIONS[key].name, () => {
      setPlayedRide(key, false);
      return "Đã hoàn tác đánh dấu đã chơi.";
    }, dialog);
  });
  return control;
}

function renderWaitChart() {
  const { rideVisits, playedRides: played, totalRides, remainingRides, pastRides } = getProgressStats(visits, state);
  const busy = waitFilter === "busy";
  const meets = waitFilter === "meets";
  const history = waitFilter === "played";
  const routeFilter = !busy && !meets && !history;
  const keys = meets ? [...MEET_KEYS] : history ? state.playedRides : [...rideVisits.keys()].filter(key => !state.playedRides.includes(key));
  const rows = busy ? Live.rankableWaits().map(entry => entry.key
    ? { key: entry.key, activity: ATTRACTIONS[entry.key], visit: rideVisits.get(entry.key), ...describeRide(entry.key), minutes: entry.minutes }
    : { key: "live:" + entry.id, activity: entry, minutes: entry.minutes, status: "OPERATING", label: entry.old ? "Đã lưu" : "Đang mở", external: true })
    : keys.map(key => ({ key, activity: ATTRACTIONS[key], visit: rideVisits.get(key), ...describeRide(key) }));
  const shown = busy
    ? rows.filter(row => row.minutes !== null).sort((a, b) => b.minutes - a.minutes
      || a.activity.name.localeCompare(b.activity.name, "vi")).slice(0, waitShowAll ? undefined : WAIT_CHART_MAX)
    : routeFilter ? rows.sort((a, b) => Number(isPassed(a.visit)) - Number(isPassed(b.visit))) : rows;
  waitTimingRows = [];
  const focus = document.activeElement;
  const focusKey = focus.dataset.playedRide ?? focus.dataset.openRide;
  setText("wait-progress", "Đã chơi " + played + "/" + totalRides + " trò · còn " + remainingRides + " ở chặng sắp tới"
    + (pastRides ? " (" + pastRides + " trò ở chặng đã qua)" : ""));
  optionalText("wait-empty", shown.length ? "" : history ? "Chưa có trò đã chơi." : busy ? "Chưa có số phút chờ để xếp hạng." : "Không còn trò trong tuyến để đi.");
  const chart = $("wait-chart");
  $("wait-ranking").hidden = !busy;
  setText("wait-ranking-title", waitShowAll ? "Tất cả trò có số phút chờ" : "Top 10 trò chờ lâu nhất");
  setText("wait-all", waitShowAll ? "Xem Top 10" : "Xem tất cả");
  $("wait-all").setAttribute("aria-pressed", String(waitShowAll));
  chart.hidden = !shown.length;
  chart.setAttribute("aria-label", busy ? (waitShowAll ? "Tất cả trò có số phút chờ" : "10 trò có giờ chờ lâu nhất") : meets ? "Gặp gỡ nhân vật"
    : history ? "Trò đã chơi" : "Giờ chờ theo thứ tự lịch trình");
  chart.replaceChildren(...shown.flatMap((row, index) => {
    const item = element("li", "wait-row");
    const button = element("button", "wait-row-open");
    button.type = "button";
    button.dataset.openRide = row.key;
    const checked = state.playedRides.includes(row.key);
    const past = routeFilter && isPassed(row.visit);
    item.classList.toggle("is-played", checked);
    item.classList.toggle("is-past", past);
    button.addEventListener("click", () => row.external ? openLiveRide(row.activity) : openRide(row.key, row.visit, button));
    const header = element("span", "wait-row-label");
    const title = element("strong", "", row.activity.name);
    header.append(title);
    const kind = row.external ? "Ngoài danh mục" : activityKind(row.key);
    const context = row.visit ? ["#" + row.visit.number + " " + row.visit.shortName] : row.external ? [] : ["Ngoài tuyến"];
    context.push(kind === "Trò chơi" ? rideInfo(row.key).intensity : kind);
    const meta = element("span", "wait-ride-stop");
    meta.append(element("span", "", context.join(" · ")));
    const level = row.minutes == null ? null : crowdLevel(row.minutes);
    const minutes = element("span", "wait-metrics");
    if (row.minutes != null || (!SHOW_KEYS.has(row.key) && !MEET_KEYS.has(row.key) && !row.activity.noQueue)) {
      const normal = waitMetric("Hàng thường", row.minutes == null ? "—" : row.minutes + " phút", "wait-normal");
      normal.dataset.tone = level?.tone ?? "empty";
      minutes.append(normal);
      const express = row.visit && EXPRESS_KEYS.has(row.key) && (!row.status || row.status === "OPERATING");
      minutes.append(express && row.key === "jaws" ? waitMetric("Choice B", "Hỏi nhân viên", "wait-express") : express
        ? waitMetric("Express (ước tính)", Schedule.expressLabel(Schedule.expressQueueRange(row.minutes)), "wait-express")
        : waitMetric("Express", "—", "wait-express-empty"));
    }
    const statusText = row.label === "Đang mở" ? "Đang mở" : row.label;
    const status = element("span", "wait-row-status", row.listLabel || (row.status || row.next != null ? statusText : "Chưa có số liệu"));
    status.dataset.status = statusText === "Đang mở" ? "open" : row.status ?? "unknown";
    if (row.reason) status.title = row.reason;
    meta.append(status);
    header.append(meta);
    button.append(header);
    if (minutes.childElementCount) button.append(minutes);
    const shows = SHOW_KEYS.has(row.key) || MEET_KEYS.has(row.key);
    if (!row.external && (shows || Schedule.timedTicket(row.visit, row.key))) {
      const timing = element("span", "wait-row-timing");
      timing.hidden = true;
      const clock = element("time", "");
      const clockKind = element("span", "wait-timing-caption");
      const current = element("span", "wait-timing-clock");
      current.append(icon("clock"), clock, clockKind);
      const label = element("strong", "");
      const detail = element("span", "wait-timing-caption");
      const schedule = element("span", "wait-timing-window");
      schedule.append(label, detail);
      timing.append(current, schedule);
      waitTimingRows.push({ row, timing, clock, clockKind, label, detail, shows, status, initialStatus: status.textContent });
      button.append(timing);
    }
    const prediction = element("span", "wait-prediction");
    prediction.hidden = true;
    button.append(prediction);
    if (!row.external && trackableRide(row.key)) item.append(playedToggle(row.key));
    else item.classList.add("wait-readonly");
    item.append(button);
    const firstPast = past && (!index || !isPassed(shown[index - 1].visit));
    return firstPast ? [element("li", "wait-group-title", "Chặng đã qua"), item] : [item];
  }));
  updateWaitSchedule();
  renderWaitPredictions();
  if (focusKey && !focus.isConnected) {
    const replacement = [...chart.querySelectorAll("[data-played-ride], [data-open-ride]")]
      .find(node => focus.dataset.playedRide ? node.dataset.playedRide === focusKey : node.dataset.openRide === focusKey);
    (replacement ?? document.querySelector('[data-wait-filter="' + waitFilter + '"]'))?.focus({ preventScroll: true });
  }
}

function renderWaitPredictions() {
  if (currentView === "stats") return;
  const fields = [...$("wait-chart").querySelectorAll(".wait-prediction")];
  const keyOf = field => field.parentElement.dataset.openRide;
  const lines = WaitStats.predictions(new Set(fields.map(keyOf)));
  let pending = [];
  for (const field of fields) {
    const variants = lines.get(keyOf(field));
    field.hidden = !variants?.length;
    field.textContent = variants?.[0] ?? "";
    field.title = field.textContent;
    if (!field.hidden) {
      field.setAttribute("aria-label", field.textContent);
      pending.push({ field, variants });
    }
  }
  // Đo theo phông chữ thực tế, đọc cả nhóm trước khi đổi sang câu ngắn hơn.
  for (let i = 1; pending.length; i++) {
    pending = pending.filter(({ field, variants }) => i < variants.length && field.scrollWidth > field.clientWidth);
    for (const { field, variants } of pending) field.textContent = variants[i];
  }
}

function waitMetric(label, value, className) {
  const item = element("span", "wait-metric " + className);
  item.append(element("span", "", label), element("strong", "", value));
  return item;
}

function visitTimeSlot(visit) {
  if (visit.timedStart && visit.timedEnd) return {
    type: "ticket", start: atJapanTime(visit.timedStart), end: atJapanTime(visit.timedEnd) + 60000
  };
  const time = visit.eventStart ?? (visit.showExtra ? visit.forecast?.anchorStart : undefined);
  if (!Number.isFinite(time)) return null;
  return { type: "show", start: atJapanTime(Schedule.clock(time)), end: atJapanTime(Schedule.clock(time + visit.dwellMinutes)) };
}

function waitSlotDetails(slot, now, date) {
  const slotDate = Live.jstDate(slot.start);
  const day = slotDate === date ? "" : slotDate.slice(8) + "/" + slotDate.slice(5, 7);
  const start = Live.jstTime(slot.start);
  if (slot.type === "planned") return { label: "Dự kiến " + start, detail: day, phase: "upcoming" };

  const ticket = slot.type === "ticket";
  const label = ticket ? "Vé " + start + "–" + Live.jstTime(slot.end - 60000) : "Diễn " + start;
  if (now < slot.start) return { label, detail: day || "Chưa tới giờ", phase: "upcoming" };
  if (now < slot.end) return { label, detail: ticket ? "Trong khung vé" : "Đang diễn", phase: "active" };
  const ended = ticket ? "Đã qua khung vé" : (slot.end > slot.start ? "Đã qua giờ diễn" : "Đã tới giờ diễn");
  return { label, detail: day ? day + " · " + ended : ended, phase: "past" };
}

function waitShowDetails(row, now) {
  const duration = showDuration(row.key);
  const { latest, current, next, remaining } = Live.performanceDay(row.activity, now, duration);
  if (!latest && !next) return null;
  const nextTime = next ? "Suất kế " + Live.jstTime(next.start) : "";
  const status = remaining ? "Còn " + remaining + " suất" : current ? "Suất cuối" : "Hết suất hôm nay";
  if (current) {
    const interrupted = ["CLOSED", "DOWN", "REFURBISHMENT"].includes(row.status);
    const activity = interrupted ? "Theo lịch" : current.estimated ? "Có thể đang diễn" : "Đang diễn";
    return { status, phase: "active", label: "Suất " + Live.jstTime(current.start),
      detail: [activity, nextTime].filter(Boolean).join(" · ") };
  }
  if (next) return { status, phase: "upcoming", label: nextTime, detail: "Chưa tới giờ" };
  const hasDuration = latest.end > latest.start || duration > 0;
  return { status, phase: "past", label: "Suất cuối " + Live.jstTime(latest.start),
    detail: hasDuration ? "Đã qua giờ diễn" : "Đã qua giờ bắt đầu" };
}

function agendaSlots(now) {
  const fixed = [];
  const planned = [];
  for (const visit of visits) {
    if (!isPending(visit)) continue;
    const slot = visitTimeSlot(visit);
    if (slot) {
      if (slot.end > now) fixed.push({ ...slot, visit });
      continue;
    }
    if (visit.forecast?.excluded || !Number.isFinite(visit.forecast?.start)) continue;
    const start = atJapanTime(Schedule.clock(visit.forecast.start));
    if (start > now) planned.push({ type: "planned", start, visit });
  }
  const byStart = (a, b) => a.start - b.start;
  const next = fixed.sort(byStart).slice(0, 3);
  next.push(...planned.sort(byStart).slice(0, 3 - next.length));
  return next.sort(byStart);
}

function updateWaitSchedule(epoch = Date.now(), clockOnly = false) {
  const now = state.simulatedTime ? atJapanTime(state.simulatedTime) : epoch;
  const minute = Math.floor(now / 60000);
  if (clockOnly && waitClockMinute === minute) return;
  waitClockMinute = minute;
  const date = Live.jstDate(now);
  const time = Live.jstTime(now);
  const dateTime = new Date(now).toISOString();
  const slots = agendaSlots(now);
  const list = $("wait-milestones");
  const keys = slots.map(slot => [slot.visit.key, slot.type, slot.start, slot.end, slot.visit.shortName].join(":")).join("|");
  if (keys !== waitScheduleKey) {
    waitScheduleKey = keys;
    list.replaceChildren(...slots.map(slot => {
      const step = element("li", "wait-milestone");
      step.dataset.kind = slot.type;
      const mark = element("span", "wait-time-icon");
      mark.setAttribute("aria-hidden", "true");
      mark.append(icon(slot.type === "ticket" ? "ticket" : slot.type === "show" ? "spark" : "pin"));
      const button = routeAction("", () => {
        const visit = visits.find(item => item.key === slot.visit.key);
        if (visit) openDetail(visit, button);
      });
      button.className = "wait-milestone-link";
      button.append(element("strong", "", slot.visit.shortName), element("span", "wait-milestone-time"));
      step.append(mark, button);
      return step;
    }));
  }
  list.hidden = !slots.length;
  $("wait-clock-kind").textContent = state.simulatedTime ? "Giả lập:" : "Giờ hiện tại:";
  setText("wait-clock", time);
  $("wait-clock").dateTime = dateTime;
  [...list.children].forEach((item, index) => {
    const { label, detail, phase } = waitSlotDetails(slots[index], now, date);
    const target = item.querySelector(".wait-milestone-time");
    const text = detail ? label + " · " + detail : label;
    if (target.textContent !== text) target.textContent = text;
    item.dataset.phase = phase;
  });
  for (const { row, timing, clock, clockKind, label, detail, shows, status, initialStatus } of waitTimingRows) {
    const entry = row.visit?.event || row.visit?.showExtra ? row.visit : Schedule.timedTicket(row.visit, row.key);
    const slot = entry ? visitTimeSlot(entry) : null;
    const show = shows && (!slot || (slot.type === "show" && Live.jstDate(slot.start) === date)) ? waitShowDetails(row, now) : null;
    if (shows) {
      const interrupted = row.status === "DOWN" || row.status === "REFURBISHMENT";
      const closed = row.status === "CLOSED" && initialStatus !== "Đã hết suất hôm nay";
      status.textContent = interrupted ? initialStatus : show?.status ?? (closed ? initialStatus : "Chưa có giờ suất");
      status.dataset.phase = interrupted ? "" : show?.phase ?? "";
    }
    const display = show ?? (slot ? waitSlotDetails(slot, now, date) : null);
    timing.hidden = !display;
    if (!display) continue;
    timing.dataset.phase = display.phase;
    clock.dateTime = dateTime;
    clock.textContent = time;
    clockKind.textContent = state.simulatedTime ? "Giả lập" : "Giờ Nhật";
    label.textContent = display.label;
    detail.textContent = display.detail;
  }
}

function renderWaitScale() {
  $("wait-scale").replaceChildren(...CROWD_LEVELS.map(level => {
    const item = element("li", "", level.range + " · " + level.label);
    item.dataset.tone = level.tone;
    return item;
  }));
}

function openLiveRide(activity) {
  setText("ride-name", activity.name);
  const timing = activity.old ? "Hàng thường đã lưu: " : "Hàng thường hiện tại: ";
  $("ride-info").replaceChildren(element("li", "activity-item", timing + activity.minutes + " phút. Chưa có trong danh mục lịch trình."));
  $("ride-guide").hidden = true;
  $("ride-insert").hidden = true;
  $("ride-dialog").showModal();
}

function setWaitFilter(filter, draw = true) {
  waitFilter = filter;
  waitShowAll = false;
  for (const option of document.querySelectorAll("[data-wait-filter]")) {
    option.setAttribute("aria-pressed", String(option.dataset.waitFilter === filter));
  }
  if (draw) renderWaitChart();
}

function activityKind(key) {
  return ACTIVITY_KINDS[ATTRACTIONS[key]?.kind ?? (MEET_KEYS.has(key) ? "meet" : SHOW_KEYS.has(key) ? "show" : "ride")];
}

function describeRide(key) {
  return Live.describe(ATTRACTIONS[key], Date.now(), SHOW_KEYS.has(key), showDuration(key));
}

function showDuration(key) {
  return INDOOR_SHOW_MINUTES[key] ?? OUTDOOR_SHOWS[key]?.dwell ?? 0;
}

function openRide(key, visit, trigger) {
  if (visit && !visit.wishlist) {
    openDetail(visit, trigger, key);
    return;
  }
  const place = EXTRA_PLACES.get("extra:" + key) ?? visits.find(stop => stop.activities?.includes(key))
    ?? originalRoute().find(stop => stop.activities?.includes(key));
  const dialog = $("ride-dialog");
  setText("ride-name", ATTRACTIONS[key].name);
  $("ride-info").replaceChildren(activityRow(key));
  $("ride-guide").hidden = !place;
  $("ride-guide").onclick = () => {
    dialog.close();
    startGuidance(place);
  };
  renderRideInsert(key);
  dialog.showModal();
}

function renderRideInsert(key) {
  const button = $("ride-insert");
  const config = WISHLIST[key];
  const place = EXTRA_PLACES.get("extra:" + key);
  const picked = state.pickedRides.includes(key);
  const placed = visits.find(visit => visit.key === place?.key && !visit.forecast?.excluded && !isSkipped(visit));
  button.hidden = !place || !config || Boolean(config.locked || config.parentStopId) || state.playedRides.includes(key);
  button.disabled = !picked && Boolean(place?.restrictedArea && !accessibleAmenity(place, nearbyOrigin()));
  button.textContent = picked ? (placed ? "Đã có trong lịch · Gỡ" : "Đã lưu · Gỡ") : "+ Thêm vào lịch";
  button.onclick = () => {
    if (picked) {
      changeWishlist(key, false);
      renderRideInsert(key);
      toast("Đã gỡ " + ATTRACTIONS[key].name + ".", undefined, $("ride-dialog"));
      return;
    }
    const previous = state.adjustment ?? baselineSchedule();
    const anchor = completedAnchor(visits);
    state.pickedRides.push(key);
    state.urgentRides.push(key);
    state.skipped = state.skipped.filter(stop => stop !== place.key);
    const result = calculate(progressMinute(previous), 0, anchor?.key ?? previous.fromKey, false, {
      order: visits.map(visit => visit.key), keepOrder: true, originOverride: gpsOrigin()
    });
    applyAdjustment(result);
    const row = result.rows.find(item => item.key === place.key && !item.excluded);
    const reason = result.unplaced[place.key] ?? "Chưa xếp vừa khung giờ còn lại.";
    renderRideInsert(key);
    toast(row ? "Đã thêm " + place.name + " lúc " + Schedule.clock(row.start) + "."
      : reason.replace(/\.$/, "") + " — đã lưu vào mục Chưa xếp vừa.", undefined, $("ride-dialog"));
  };
}

function nextShow(key) {
  if (!SHOW_KEYS.has(key)) return null;
  const actualDate = Live.jstDate();
  const now = Date.now();
  const activity = ATTRACTIONS[key];
  const today = Live.showtimes(activity, actualDate).find(time => time >= now);
  if (today) return { time: Live.jstTime(today), day: "" };
  if (actualDate >= TRIP_DATE) return null;
  const trip = Live.showtimes(activity, TRIP_DATE)[0];
  return trip ? { time: Live.jstTime(trip), day: " ngày 25/12" } : null;
}

function mapWait(visit) {
  const entries = (visit.activities ?? []).filter(key => !PIN_EXTRAS.has(key))
    .map(key => Live.describe(ATTRACTIONS[key]));
  const available = entries.filter(entry => entry.minutes != null);
  if (available.length) {
    const minutes = Math.max(...available.map(entry => entry.minutes));
    return { text: minutes + "′", detail: "Hàng thường " + minutes + " phút",
      tone: crowdLevel(minutes).tone };
  }
  if (entries.length && entries.every(entry => entry.short)) {
    const state = entries.find(entry => entry.status === "DOWN") ?? entries[0];
    return { text: state.short, detail: [state.label, state.reason].filter(Boolean).join(" · "), tone: "down" };
  }
  return null;
}

function refreshPinWaits() {
  const old = !Live.isFresh();
  for (const visit of visits) {
    const node = pins.get(visit.key)?.marker.getElement();
    if (!node) continue;
    const badge = node.querySelector(".pin-wait");
    const timeBadge = node.querySelector(".pin-show");
    const wait = mapWait(visit);
    badge.hidden = !wait;
    if (wait) {
      badge.textContent = wait.text;
      badge.title = wait.detail;
      badge.dataset.tone = wait.tone;
      badge.dataset.stale = String(old);
    }
    const show = (visit.activities ?? []).map(nextShow).filter(Boolean)
      .sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time))[0];
    timeBadge.hidden = !show;
    if (show) {
      timeBadge.textContent = show.time;
      timeBadge.dataset.stale = String(old);
    }
    const label = "Điểm " + visit.number + " · " + visit.shortName
      + (wait ? " · " + wait.detail : "")
      + (show ? " · Suất tiếp " + show.time + show.day : "")
      + (old && (wait || show) ? " · Dữ liệu đã lưu" : "");
    node.setAttribute("aria-label", label);
    node.title = label;
  }
}

function activityRow(key, open = false) {
  const activity = ATTRACTIONS[key];
  const item = element("li", "activity-item");
  const title = element("div", "activity-heading");
  const { description, intensity } = rideInfo(key);
  const name = open ? routeAction(activity.name, event => openRide(key,
    visits.find(visit => visit.activities?.includes(key)), event.currentTarget)) : element("strong", "", activity.name);
  if (open) name.className = "activity-title-button";
  title.append(name, element("span", "activity-kind", activityKind(key)),
    element("span", "activity-kind", intensity));
  if (key === "ollivanders" && state.skipOllivanders) {
    item.classList.add("activity-cut");
    title.append(element("span", "data-source", "Đã bỏ khỏi lịch"));
    const restore = element("button", "button", "Hoàn tác bỏ Ollivanders");
    restore.type = "button";
    restore.addEventListener("click", toggleOllivanders);
    item.append(title, restore);
    return item;
  }
  if (activity.id || activity.fallbackName) title.append(liveBadge(key));
  if (open && !WISHLIST[key]?.locked && visits.some(visit => visit.activities?.includes(key) && !isSkipped(visit) && !visit.forecast?.excluded)) {
    title.append(element("span", "activity-kind activity-in-route", "Đã có trong lịch"));
  }
  const config = WISHLIST[key];
  if (config?.thrill === true) title.append(element("span", "ride-caution ride-danger", "Mạo hiểm"));
  if (config?.caution) title.append(element("span", "ride-caution", config.caution));
  if (!Schedule.NINTENDO_KEYS.includes(key) && (config?.restrictedArea === "nintendo"
      || EXTRA_PLACES.get("extra:" + key)?.restrictedArea === "nintendo")) {
    title.append(element("span", "ride-caution", NINTENDO_LOCKED));
  }
  item.append(title);
  if (description) item.append(element("p", "", description));
  if (activity.hint && activity.hint !== description) item.append(element("p", "", activity.hint));
  if (trackableRide(key) && detailActivity === key) {
    const played = playedToggle(key);
    played.append(element("span", "", "Đã chơi"));
    item.append(played);
  }

  const today = Live.jstDate();
  const tripTimes = Live.showtimes(activity, TRIP_DATE);
  const todayTimes = today === TRIP_DATE ? [] : Live.showtimes(activity, today);
  const next = nextShow(key);
  if (next?.day) item.append(element("p", "showtimes", "Suất tiếp " + next.time + next.day + " giờ Nhật"
    + (Live.isFresh() ? "" : " · Dữ liệu đã lưu")));
  const { reason } = describeRide(key);
  if (reason) item.append(element("p", "", reason));
  if (tripTimes.length) item.append(element("p", "showtimes", "Suất 25/12 · " + tripTimes.map(Live.jstTime).join(", ") + " giờ Nhật"));
  if (todayTimes.length) item.append(element("p", "showtimes", "Suất hôm nay (" + today.slice(8)
    + "/" + today.slice(5, 7) + ") · " + todayTimes.map(Live.jstTime).join(", ") + " giờ Nhật"));
  return item;
}

function renderAlternatives() {
  const groups = [
    { name: "Buổi sáng ở Wonderland", at: 2, activities: BY_ID.get(2).activities },
    { name: state.plan === "A" ? "Lượt tối ở Hogsmeade" : "Sau Forbidden Journey",
      at: state.plan === "A" ? HARRY_EVENING_VISIT.id : 5, activities: ["ollivanders"] },
    { name: "Show trong nhà ở Hollywood", at: 10, activities: [...INDOOR_SHOWS, "cinema"] },
    { name: "Show ngoài trời khi có khoảng trống", activities: Object.keys(OUTDOOR_SHOWS) }
  ];
  $("alternatives-list").replaceChildren(...groups.map(group => {
    const section = element("section", "activity-group");
    const visit = visits.find(item => item.id === group.at);
    const title = element("h3", "", group.name);
    if (visit) title.append(" ", element("span", "data-source", visit.time));
    const list = element("ul", "activity-list");
    list.append(...group.activities.map(key => activityRow(key, true)));
    section.append(title, list);
    return section;
  }));
  $("skipped-rides").replaceChildren(...["dream", "dinosaur", "jurassicRide", "hippogriff"].map(key => activityRow(key, true)));
  $("closed-rides").replaceChildren(activityRow("waterworld"));
}

function renderDetailLive() {
  const keys = detailActivity ? (detail?.activities ?? []).filter(key => key !== detailActivity) : detail?.activities ?? [];
  renderDetailActivity();
  const crowd = crowdEstimate();
  $("detail-live").hidden = !detail || (!keys.length && !crowd);
  if ($("detail-live").hidden) return;
  setText("detail-live-summary", Live.summary() + " · Giờ chờ của hàng thường");
  optionalText("detail-crowd", crowd?.text ?? "");
  $("detail-activities").replaceChildren(...keys.map(key => activityRow(key)));
}

function renderDetailActivity() {
  const panel = $("detail-ride");
  panel.hidden = !detailActivity;
  if (!detailActivity) return;
  const focused = panel.contains(document.activeElement);
  panel.replaceChildren(activityRow(detailActivity));
  if (focused) panel.querySelector("input")?.focus({ preventScroll: true });
}

function renderLive() {
  setText("live-summary", Live.summary({ label: true }));
  setText("alternatives-source", Live.summary() + " · Giờ chờ của hàng thường");
  optionalText("crowd-estimate", crowdEstimate()?.text ?? "");
  renderWaitChart();
  const old = !Live.isFresh();
  for (const container of document.querySelectorAll(".timeline-live")) {
    const key = container.closest("[data-visit]").dataset.visit;
    const visit = visits.find(item => item.key === key);
    const rides = Schedule.EXPRESS_RIDES[visit.id];
    if (rides) {
      const badges = rides.map(item => expressBadge(visit, item, old));
      if (visit.id === 8 && rides.some(item => Live.wait(ATTRACTIONS[item]).status === "DOWN")) {
        badges.push(element("span", "express-downtime", EXPRESS_DOWN_HELP));
      }
      container.replaceChildren(...badges);
    } else container.replaceChildren(...visit.activities.map(item => liveBadge(item, true)).filter(Boolean));
  }
  refreshTripAdvice();
  refreshPinWaits();
  renderAlternatives();
  renderDetailLive();
  if ($("wishlist-dialog").open) renderWishlist();
  WaitStats.update();
}

function liveInputs() {
  const keys = new Set(visits.filter(isPending)
    .flatMap(visit => visit.oneShow ? INDOOR_SHOWS : visit.activities ?? []).concat(CROWD_SAMPLE, state.pickedRides));
  return {
    fetched: Live.fetchedAt(), rides: Object.fromEntries([...keys].map(key => [key, Live.wait(ATTRACTIONS[key])])),
    walkFactor: walkFactor(),
    anchors: [eventTime("parade").time, eventTime("christmas").time, openingMinute()].join("|"),
    shows: JSON.stringify(Object.values(showSlots()).map(slots => slots.map(slot => [slot.start, slot.dwell])))
  };
}

function activeKeys(rows) {
  return rows.filter(row => !row.excluded).map(row => row.key).join("|");
}

function liveReforecast(previous, current) {
  const activity = Object.entries(current.rides);
  const down = activity.filter(([key, ride]) => ride.status === "DOWN" && previous.rides[key]?.status !== "DOWN"
    && !state.deferredRides.includes(key) && visits.some(visit => isPending(visit) && visit.activities?.includes(key)))
    .map(([key]) => key);
  const changedWait = activity.find(([key, ride]) => ride.minutes != null
    && Math.abs(ride.minutes - (previous.rides[key]?.minutes ?? 15)) > (state.pickedRides.includes(key) ? 5 : 30));
  const availability = activity.find(([key, ride]) => state.pickedRides.includes(key)
    && ride.status !== previous.rides[key]?.status);
  if (liveProposal?.down.length && !liveProposal.down.some(key => current.rides[key]?.status === "DOWN")) liveProposal = null;
  if (!down.length && !changedWait && !availability && current.anchors === previous.anchors
      && current.shows === previous.shows && current.walkFactor === previous.walkFactor) return false;
  const prior = state.adjustment ?? baselineSchedule();
  const order = visits.filter(isPending).map(visit => visit.key);
  const fromKey = prior.fromKey;
  const start = !state.simulatedTime && Live.jstDate() === TRIP_DATE && nextStop?.id !== 1
    ? Math.max(prior.start, clockMinute()) : prior.start;
  const options = { order, lockKey: nextStop?.key, originOverride: Live.jstDate() === TRIP_DATE ? gpsOrigin() : null };
  const proposed = calculate(start, prior.rest, fromKey, prior.rescue, options);
  const kept = calculate(start, prior.rest, fromKey, prior.rescue, { ...options, keepOrder: true });
  const currentlyActive = visits.filter(visit => order.includes(visit.key) && !visit.forecast?.excluded).map(visit => visit.key).join("|");
  if (down.length || activeKeys(proposed.rows) !== currentlyActive || activeKeys(kept.rows) !== currentlyActive) {
    const reason = down.length ? down.map(key => ATTRACTIONS[key].name).join(", ") + " tạm dừng."
      : changedWait ? ATTRACTIONS[changedWait[0]].name + " thay đổi giờ chờ."
        : availability ? ATTRACTIONS[availability[0]].name + " thay đổi trạng thái."
          : current.walkFactor !== previous.walkFactor ? "Mức đông công viên thay đổi thời gian đi bộ."
        : "Có thay đổi giờ mở cổng hoặc giờ diễn.";
    liveProposal = { down, reason, proposed, options };
    return false;
  }
  if (liveProposal) return false;
  publishLiveUpdate(prior, kept, current.fetched);
  return true;
}

function publishLiveUpdate(previous, result, fetchedAt) {
  changedVisits = new Set(result.rows.filter(row => {
    const old = previous.rows.find(item => item.key === row.key);
    return old && (old.start !== row.start || old.end !== row.end || old.excluded !== row.excluded);
  }).map(row => row.key));
  liveNotice = "Đã cập nhật theo dữ liệu mới lúc " + Live.jstTime(fetchedAt || Date.now()) + " giờ Nhật.";
  applyAdjustment(result, true);
}

function onLiveUpdate() {
  updateConnection();
  const current = liveInputs();
  const previous = liveSnapshot ?? current;
  if (Live.isFresh() && (previous.fetched !== current.fetched || previous.anchors !== current.anchors)) {
    liveSnapshot = current;
    if (liveReforecast(previous, current)) return;
  }
  renderTimes();
  renderLive();
  renderAdjustment();
  renderLiveProposal();
  updateWalkingEstimate();
  renderNearby();
  renderGuidance();
  if ($("gap-dialog").open) renderGap();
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

function completedAnchor(route, minute = 1439) {
  const known = new Map(route.map(visit => [visit.key, visit]));
  const candidates = state.done.map(key => known.get(key) ?? knownVisit(key)).filter(Boolean);
  return latestCompletion(candidates, minute);
}

function gpsLocation(coords) {
  return coords ? { lat: coords.latitude, lng: coords.longitude } : null;
}

function gpsOrigin(coords = gpsPosition) {
  const location = gpsLocation(coords);
  if (!location || !Number.isFinite(coords.accuracy) || coords.accuracy < 0 || coords.accuracy > 100 || !Walkways.inPark(location)) return null;
  const walkNode = Walkways.nearest(location, 115);
  return walkNode ? { ...location, walkNode, fromGPS: true } : null;
}

function calculate(start, rest = 0, fromKey = "", rescue = false, { order, keepOrder, lockKey, originOverride } = {}) {
  const route = originalRoute(nextStop?.key);
  const latest = completedAnchor(route, start);
  const anchor = (fromKey && (route.find(visit => visit.key === fromKey) ?? knownVisit(fromKey))) || latest;
  const gps = originOverride ?? (fromKey ? null : gpsOrigin());
  const origin = gps ?? anchor ?? route[0];
  const currentStop = rescue && anchor && !isDone(anchor) && !isSkipped(anchor) && start >= anchor.forecastStart
    && (!missedReason(anchor, start) || (Number.isFinite(anchor.baselineEnd) && !anchor.timedEnd && !anchor.event))
    ? anchor : null;
  const upcoming = route.filter(visit => !isDone(visit) && !isSkipped(visit) && !state.passed[visit.key]
    && (visit.key === currentStop?.key || !missedReason(visit, start)));
  if (order) {
    const orderIndex = new Map(order.map((key, index) => [key, index]));
    upcoming.sort((a, b) => (orderIndex.get(a.key) ?? 1000) - (orderIndex.get(b.key) ?? 1000));
  }
  const windows = Schedule.reservedWindows(route.filter(visit => !isDone(visit) && !isSkipped(visit) && !visit.extra));
  const request = { start, rest, origin, inProgress: currentStop?.key ?? "", windows };
  const slots = showSlots();
  const candidates = [];
  const unavailable = {};
  const main = [];
  for (const visit of upcoming) {
    const floated = visit.floating || (visit.extra && visit.before && !upcoming.some(stop => stop.key === visit.before));
    if ((!visit.wishlist && !floated) || visit.key === request.inProgress) {
      main.push(visit);
      continue;
    }
    const activity = visit.activity;
    const status = activity ? Live.wait(ATTRACTIONS[activity]).status : "";
    if (state.deferredRides.includes(activity) || status === "REFURBISHMENT" || status === "DOWN"
        || (status === "CLOSED" && Live.isFresh() && Live.jstDate() === TRIP_DATE && !visit.scheduled)) {
      unavailable[visit.key] = status === "CLOSED" ? "Trò đang đóng cửa." : "Trò đang tạm dừng hoặc bảo trì.";
      continue;
    }
    const exactSlots = visit.scheduled ? (slots[activity] ?? []).filter(slot => !slot.reference) : undefined;
    const forecast = visit.wishlist && nextStop?.key === lockKey && visit.key === lockKey ? nextStop.forecast : null;
    const lockedSlot = exactSlots?.find(slot => slot.start === forecast?.start);
    if (forecast && (!visit.scheduled || lockedSlot)) {
      main.push(lockedSlot ? { ...visit, eventStart: lockedSlot.start, dwellMinutes: lockedSlot.dwell } : visit);
      continue;
    }
    candidates.push({ ...visit, slots: exactSlots, wait: visit.extraWait, dwell: visit.dwellMinutes,
      indoor: Boolean(visit.indoor) });
  }
  const base = solve(main, request, { keepOrder: keepOrder || main.some(visit => visit.extra), lockKey, shows: slots });
  const result = Schedule.planWishlist(base, main, request, candidates, {
    opening: openingMinute(), crowded: walkFactor(), rain: state.plan === "B"
  });
  if (gps) {
    const first = result.rows.find(row => !row.excluded);
    const place = route.find(visit => visit.key === first?.key);
    if (place && !first.previousKey) first.meters = Math.round(Walkways.pathMeters(gps, place));
  }
  const conflicts = Object.fromEntries(result.rows.filter(row => row.reason === "window")
    .map(row => [row.key, "Chưa xếp vừa vì trùng khung vé hoặc giờ diễn."]));
  return { plan: state.plan, model: SCHEDULE_MODEL, start, rest, fromKey: anchor?.key ?? (gps ? "" : origin.key), fromGPS: Boolean(gps), rescue,
    rows: result.rows, walk: result.walk, unplaced: { ...result.unplaced, ...unavailable, ...conflicts } };
}

function applyAdjustment(result, live = false) {
  const placed = new Set(result.rows.filter(row => !row.excluded).map(row => row.key));
  for (const visit of visits) {
    const reason = result.unplaced?.[visit.key];
    if (!visit.wishlist || !isPending(visit) || !visit.forecast || visit.forecast.excluded || placed.has(visit.key)
        || !reason || !state.pickedRides.includes(visit.activity)) continue;
    const explanation = reason.charAt(0).toLowerCase() + reason.slice(1);
    displacedRides.set(visit.key, "Đã gỡ " + visit.name + " khỏi lịch: " + explanation);
  }
  if (displacedRides.size) queueMicrotask(() => {
    if (displacedRides.size) toast("", undefined, [...document.querySelectorAll("dialog[open]")].at(-1));
  });
  liveProposal = null;
  if (!live) {
    liveUndo = null;
    liveNotice = "";
    changedVisits.clear();
  }
  state.baselineSchedule ??= baselineSchedule();
  state.adjustment = result;
  saveState();
  renderRoute();
}

function updateAdjustedRoute() {
  liveProposal = null;
  liveNotice = "";
  changedVisits.clear();
  const current = state.adjustment;
  if (current) {
    const found = originalRoute().find(visit => visit.key === current.fromKey);
    const rescue = current.rescue && found && !isSkipped(found);
    const fromKey = found && (rescue || isDone(found) || found.id === 1) ? found.key : "";
    applyAdjustment(calculate(current.start, current.rest, fromKey, Boolean(rescue)));
  } else if (state.done.length || state.skipped.length || state.insertedStops.length || state.skipOllivanders
      || state.pickedRides.length || state.unpickedRides.length) {
    const previous = latestCompletion(visits, 1439);
    applyAdjustment(calculate(Schedule.minutes(state.finished[previous?.key]?.time) || gateMinute(), 0, previous?.key));
  } else {
    baselineDraft = null;
    saveState();
    renderRoute();
  }
}

function originName(result) {
  if (result.fromGPS) return "vị trí GPS";
  const from = visits.find(visit => visit.key === result.fromKey) ?? originalRoute().find(visit => visit.key === result.fromKey);
  return from ? "#" + from.number + " " + from.shortName : knownVisit(result.fromKey)?.shortName ?? "cổng USJ";
}

function projectedText(visit) {
  const row = visit.forecast;
  if (!row) return "";
  if (row.reason === "wonderland") {
    return "Dự kiến tới " + Schedule.clock(row.arrival) + ". Bỏ Wonderland và đi thẳng tới cổng Nintendo.";
  }
  if (row.reason === "late") {
    if (visit.timedEnd) return "Có nguy cơ lỡ vé " + ticketWindow(visit) + " · Dự kiến tới " + Schedule.clock(row.arrival);
    return "Dự kiến tới " + Schedule.clock(row.arrival) + " · trễ " + row.late
      + " phút so với " + (visit.event === "parade" ? "giờ giữ chỗ " : "mốc ") + Schedule.clock(row.deadline);
  }
  if (row.reason === "closing") return "Không đủ thời gian trước giờ đóng cửa dự kiến 22:00.";
  if (row.reason === "window") return "Chưa xếp vừa vì trùng khung vé hoặc giờ diễn.";
  if (visit.extra) return "Đã chèn vào lịch" + (row.anchor ? " · Suất " + Schedule.clock(row.start) : "");
  const delta = row.start - row.originalStart;
  const change = delta ? (delta > 0 ? "Muộn hơn" : "Sớm hơn") + " dự kiến lúc " + Schedule.clock(row.originalStart) : "Theo giờ dự kiến";
  const parts = [row.trim ? "Đã rút ngắn " + row.trim + " phút để kịp mốc kế tiếp" : change];
  if (visit.timedEnd && !state.arrived[visit.key] && row.deadline - row.arrival < 5) {
    parts.unshift("Sát giờ đóng vé " + visit.timedEnd + " · Dự kiến tới " + Schedule.clock(row.arrival));
  }
  if (visit.event === "parade") {
    const spare = row.meetBy - row.arrival;
    parts.push("Tới " + Schedule.clock(row.arrival) + (spare > 0 ? " · Dư " + spare + " phút trước giờ giữ chỗ "
      : " · Giờ giữ chỗ ") + Schedule.clock(row.meetBy));
  } else if (visit.id === 8 && state.plan === "B") parts.push("Tới " + Schedule.clock(row.arrival)
    + " · Còn " + (row.deadline - row.arrival) + " phút trước khi đóng vé");
  else if (row.gap >= 20) parts.push("Tới " + Schedule.clock(row.arrival) + " · Dư " + row.gap
    + " phút (đến " + Schedule.clock(row.start) + ")");
  return parts.join(" · ");
}

function projectionReason(visit) {
  const row = visit.forecast;
  if (!row || row.excluded || visit.extra) return "";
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
  if (!isPending(visit) || visit.forecast?.excluded) return "";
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
  const paradeTime = eventTime("parade").time;
  const christmasTime = eventTime("christmas").time;
  const gateArrival = Schedule.clock(gateMinute());
  const nintendoLeave = visit.key === "2" ? Schedule.leaveBy(visit, BY_ID.get(3), nintendoTarget(), 0, walkFactor()).leave : null;
  const info = {
    start: visitStart(visit), departure: nintendoLeave == null ? forecastEnd(visit) || visitStart(visit) : Schedule.clock(nintendoLeave),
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
  if (!visit || !isPending(visit)) return "";
  const hold = Schedule.minutes(time) - 15;
  const arrival = visit.forecast?.arrival;
  if (visit.forecast?.reason === "late" || arrival > hold) {
    return "Dự kiến tới Gramercy lúc " + Schedule.clock(arrival) + ", sau giờ giữ chỗ "
      + Schedule.clock(hold) + " cho " + label + " " + time + ".";
  }
  return "Giữ chỗ tại Gramercy lúc " + Schedule.clock(hold) + " cho " + label + " " + time + ".";
}

function christmasBackup(row) {
  if (row?.reason !== "late") return null;
  const arrival = row.earliest ?? row.arrival;
  const later = Live.showtimes(ATTRACTIONS.christmas, TRIP_DATE)
    .map(epoch => Schedule.minutes(Live.jstTime(epoch)))
    .find(time => time > row.anchorStart && time >= arrival);
  if (later != null) return { time: Schedule.clock(later), tentative: false };
  const publishedEvening = 19 * 60 + 30;
  const noTripTimes = Live.showtimes(ATTRACTIONS.christmas, TRIP_DATE).length === 0;
  return noTripTimes && publishedEvening > row.anchorStart && publishedEvening >= arrival
    ? { time: "19:30", tentative: true } : null;
}

function ollivandersAction() {
  if (state.skipOllivanders) return "Hoàn tác bỏ Ollivanders";
  const visit = visits.find(item => item.key === ollivandersStop());
  if (visit && isPending(visit) && visit.activities.includes("ollivanders") && !state.playedRides.includes("ollivanders")) {
    return "Bỏ Ollivanders (−" + OLLIVANDERS_MINUTES + " phút)";
  }
  return "";
}

function renderAdjustment() {
  const result = state.adjustment ?? baselineSchedule();
  $("restore-baseline").hidden = !state.adjustment && !state.simulatedTime && !state.rescueRestore;
  setText("replan-label", state.adjustment ? "Lịch tính từ " + originName(result) + " (" + Schedule.clock(result.start) + ")"
    : "Giờ dự kiến");
  setText("replan-summary", "Giờ sau đây là ước tính · Đi bộ " + result.walk + " phút"
    + (result.rest ? " · Nghỉ thêm " + result.rest + " phút" : ""));
  const lateEvent = key => visits.some(visit => visit.key === key && isPending(visit))
    ? result.rows.find(row => row.key === key && row.reason === "late") : null;
  const parade = lateEvent("9");
  const christmas = lateEvent(CHRISTMAS_VISIT.key);
  const backup = christmasBackup(christmas);
  const other = visits.find(visit => isPending(visit) && visit.forecast?.reason === "late" && visit.timedEnd);
  optionalText("ollivanders-cut", state.skipOllivanders ? ollivandersAction() : "");
  const text = [];
  if (parade) {
    const arrival = parade.earliest ?? parade.arrival;
    const late = arrival - parade.deadline;
    text.push(late > 0 ? "Đi thẳng tới diễu hành dự kiến lúc " + Schedule.clock(arrival) + " (trễ "
      + late + " phút so với giờ giữ chỗ " + Schedule.clock(parade.deadline) + ")."
      : "Có thể đi thẳng tới diễu hành lúc " + Schedule.clock(arrival) + " nếu rút bớt điểm linh hoạt.");
    if (result.rows.some(row => row.key === "8" && !row.excluded)) text.push("Ưu tiên mốc vé Express tiếp theo.");
  }
  if (christmas) {
    text.push("Dự kiến tới sau giờ show Giáng sinh.");
    if (backup?.tentative) text.push("Kiểm tra lại suất dự kiến " + backup.time + " trong app USJ.");
  }
  if (other) {
    const { arrival, late } = other.forecast;
    text.push(other.shortName + " dự kiến tới " + Schedule.clock(arrival) + ", trễ " + late
      + " phút so với giờ đóng vé " + other.timedEnd + ".");
  }
  optionalText("replan-alert", text.join(" "));
  const alternative = $("christmas-alternative");
  optionalText("christmas-alternative", backup ? "Dùng suất " + backup.time : "");
  alternative.dataset.time = backup?.time ?? "";
  $("replan-banner").hidden = !state.adjustment && !state.simulatedTime && !state.rescueRestore && !text.length;
}

function rescueCandidates() {
  const latest = latestCompletion(visits, 1439);
  return visits.filter(visit => visit === latest || (isPending(visit) && visit.time));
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

function rescueInputs() {
  const { adjustment, baselineSchedule, ...progress } = readProgress(state);
  return JSON.stringify(progress);
}

function applyRescue({ result, simulatedTime }) {
  state.rescueRestore ??= { plan: state.plan, inputs: rescueInputs(), adjustment: state.adjustment };
  state.simulatedTime = simulatedTime;
  applyAdjustment(result);
  $("replan-dialog").close();
}

function submitRescue(event) {
  event.preventDefault();
  renderPreview();
  if (!preview) return;
  const request = { result: preview, simulatedTime: $("simulation-toggle").checked ? enteredTime($("replan-time")) : "" };
  const upcoming = new Map(preview.rows.map(row => [row.key, row]));
  const windows = visits.filter(visit => {
    if (!visit.timedEnd || !isPending(visit) || state.arrived[visit.key]) return false;
    const closes = Schedule.minutes(visit.timedEnd);
    const row = upcoming.get(visit.key);
    return preview.start > closes || (row?.excluded && row.arrival > closes
      && !(visit.forecast?.excluded && visit.forecast.arrival > closes));
  });
  if (!windows.length) {
    applyRescue(request);
    return;
  }
  pendingRescue = request;
  askExpress("Lịch tính từ " + Schedule.clock(preview.start) + " sẽ làm lỡ các khung vé sau.",
    windows.map(visit => visit.shortName + " · " + ticketWindow(visit)), "Vẫn áp dụng lịch mới");
}

function restoreBeforeRescue() {
  const previous = state.rescueRestore;
  state.rescueRestore = null;
  state.simulatedTime = "";
  state.adjustment = previous?.adjustment ?? null;
  liveProposal = null;
  liveNotice = "";
  changedVisits.clear();
  if (previous?.inputs === rescueInputs()) {
    refreshLegacyAdjustment();
    saveState();
    renderRoute();
  } else {
    state.adjustment = null;
    updateAdjustedRoute();
  }
  liveSnapshot = liveInputs();
}

function card(visit, compact) {
  const done = isDone(visit);
  const passed = isPassed(visit);
  const finish = state.finished[visit.key]?.time;
  const button = element("button", (compact ? "next-stop-button " : "timeline-button ") + visit.type);
  button.type = "button";
  button.dataset.visit = visit.key;
  button.classList.toggle("is-next", visit.key === nextStop?.key);
  button.classList.toggle("is-done", done);
  button.classList.toggle("is-skipped", isSkipped(visit));
  button.classList.toggle("is-passed", passed);
  button.classList.toggle("is-projected-late", Boolean(visit.forecast?.excluded));
  button.classList.toggle("is-live-changed", changedVisits.has(visit.key));
  if (visit.key === nextStop?.key) button.setAttribute("aria-current", "step");

  const number = element("span", "stop-number", visit.number);
  number.setAttribute("aria-hidden", "true");
  const copy = element("span", "stop-copy");
  const title = element("strong", "", compact ? visit.shortName : visit.name);
  const window = ticketWindow(visit);
  const timing = done ? (finish ? "Đã xong lúc " + finish : "Đã xong") : passed ? passedLabel(visit)
    : window ? "Khung vé " + window : visit.time || "Chưa xếp giờ";
  const meta = element("span", "stop-meta", timing);
  if (!compact) {
    meta.append(" · ", element("b", "", LABELS[visit.type]));
    if (isSkipped(visit)) meta.append(" · Đã bỏ qua");
  }
  copy.append(title, meta);
  const arrived = state.arrived[visit.key];
  if (arrived && !compact) copy.append(element("span", "stop-meta arrival-state", "Đã tới lúc " + arrived));
  const end = window && forecastEnd(visit);
  if (end) copy.append(element("span", "stop-meta ticket-estimate",
    (visit.key === "3" || visit.key === "4" ? "Theo lịch · Xong " : "Dự kiến xong ") + end));
  if (visit.forecast && !passed) copy.append(element("span", "stop-meta forecast-meta", projectedText(visit)));
  if (!passed && visit.forecast?.showKey) {
    copy.append(element("span", "stop-meta showtimes", "Có thể xem " + ATTRACTIONS[visit.forecast.showKey].name
      + " lúc " + Schedule.clock(visit.forecast.showStart) + (Live.jstDate() !== TRIP_DATE ? " · Tham khảo trước ngày đi" : "")));
  }
  if (visit.deferred?.length) copy.append(element("span", "stop-meta forecast-meta", "Đã dời "
    + visit.deferred.map(key => ATTRACTIONS[key].name).join(", ") + " theo lựa chọn của bạn."));
  const reason = passed ? "" : projectionReason(visit);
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
  const { totalStops, doneStops, passedStops } = getProgressStats(visits, state);
  nextStop = visits.find(actionableVisit) ?? null;
  const timeline = $("timeline-list");
  const harryAction = state.skipOllivanders ? ollivandersAction() : "";
  timeline.replaceChildren(...visits.map(visit => {
    const item = document.createElement("li");
    item.id = "visit-" + visit.key.replaceAll(":", "-");
    const row = visit.forecast;
    const from = visits.find(stop => stop.key === row?.previousKey) ?? knownVisit(row?.previousKey);
    if (isPending(visit) && row?.walk > 0 && !row.excluded) {
      const meters = from ? Walkways.pathMeters(from, visit) : row.meters;
      const distance = Number.isFinite(meters) ? " · " + DISTANCE_FORMAT.format(Math.round(meters)) + " m" : "";
      item.append(element("p", "walking-leg", "↓ Đi bộ " + row.walk + " phút" + distance));
    }
    const gap = gapContext(visit);
    if (gap) {
      const gapActions = element("div", "timeline-item-actions gap-actions");
      const button = routeAction("Lấp khoảng trống", () => openGap(visit.key));
      button.classList.add("gap-button");
      button.append(element("span", "gap-time", scheduleRange(gap.now, gap.deadline)));
      gapActions.append(button);
      item.append(gapActions);
    }
    const rowBody = element("div", "timeline-row");
    const status = isDone(visit) ? "done" : isSkipped(visit) ? "skipped" : isPassed(visit) ? "passed"
      : visit.key === nextStop?.key ? "next" : "pending";
    const dot = routeAction(status === "done" ? "✓" : status === "skipped" ? "×" : "", () => openDetail(visit, dot));
    dot.className = "timeline-dot";
    dot.dataset.status = status;
    dot.setAttribute("aria-label", "Mở chi tiết " + visit.shortName + " · "
      + { done: "Đã xong", next: "Điểm tiếp theo", pending: "Sắp tới", passed: "Đã qua", skipped: "Bỏ qua" }[status]);
    rowBody.append(dot, card(visit, false));
    item.append(rowBody);
    if (visit.key === "3" || visit.key === "4") {
      const group = element("section", "nintendo-steps");
      group.id = "chain-" + visit.key;
      group.hidden = true;
      group.setAttribute("aria-label", "Ước tính khi phải chờ lâu ở " + visit.shortName);
      item.append(group);
    }
    const actions = element("div", "timeline-item-actions");
    if (harryAction && visit.key === ollivandersStop() && !isDone(visit) && !isSkipped(visit)) {
      actions.append(routeAction(harryAction, toggleOllivanders));
    }
    if (visit.extra && !(visit.wishlist && isDone(visit))) actions.append(routeAction("× Gỡ khỏi lịch", () => removeInserted(visit.key)));
    if (actions.childElementCount) item.append(actions);
    return item;
  }));
  if (!$("search-results").hidden) renderSearch();
  const noNext = doneStops === totalStops ? "Đã hoàn thành lịch trình." : "Không còn điểm tiếp theo. Mở Lịch trình để xem lại.";
  $("next-stop").replaceChildren(nextStop ? card(nextStop, true) : element("p", "", noNext));
  const progress = "Xong " + doneStops + "/" + totalStops;
  setText("progress-count", progress + (passedStops ? " · Đã qua " + passedStops : ""));
  $("progress-track").setAttribute("aria-valuenow", doneStops);
  $("progress-track").setAttribute("aria-valuemax", Math.max(1, totalStops));
  $("progress-fill").style.width = (totalStops ? doneStops / totalStops * 100 : 0) + "%";
  setText("map-summary", "Tuyến " + state.plan + " · " + totalStops + " ghim");
  setText("timeline-summary", "Phương án " + state.plan + " · " + totalStops + " lượt ghé · Giờ Nhật");
  setText("plan-description", PLAN_TEXT[state.plan]);
  document.querySelectorAll("[data-plan]").forEach(button => {
    button.setAttribute("aria-pressed", button.dataset.plan === state.plan);
  });
  renderTimes();

  const arrival = nextStop && state.arrived[nextStop.key];
  const nextLabel = nextStop ? (arrival ? "Đang ở #" : "Tới #") + nextStop.number + " " + nextStop.shortName : "Hết lịch";
  setText("bar-next-name", nextLabel);
  const startTime = arrival || nextStop?.time.split(/\s*[–—]\s*/)[0];
  setText("bar-next-time", startTime ? "(" + startTime + ")" : "");
  $("bar-next").title = nextStop ? nextStop.name + " · " + nextStop.time : "Hết lịch";
  setText("bar-done", progress);
  const otherPlan = state.plan === "A" ? "B" : "A";
  setText("bar-plan", "Đang theo Phương án " + state.plan);
  setText("bar-plan-action", "Đổi sang " + otherPlan);
  $("bar-plan-switch").dataset.planTarget = otherPlan;
  const gap = visits.find(visit => !isDone(visit) && gapContext(visit));
  $("next-gap").hidden = !gap;
  $("next-gap").dataset.visit = gap?.key ?? "";
  renderTimelineStrip();
  renderLiveProposal();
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
  if ($("gap-dialog").open) renderGap();
  tick();
}

function routeAction(label, handler) {
  const button = element("button", "button timeline-action", label);
  button.type = "button";
  button.addEventListener("click", handler);
  return button;
}

function clockMinute() {
  return Schedule.minutes(state.simulatedTime || Live.jstTime(Date.now()));
}

function expectedArrival(visit) {
  return visit.id === 1 ? Schedule.clock(gateMinute())
    : Schedule.clock(visit.forecast?.arrival) || visitStart(visit);
}

function expectedCompletion(visit) {
  if (visit.forecast?.excluded) return visit.event && isPending(visit)
    ? Schedule.clock(visit.eventStart + visit.dwellMinutes) : "";
  return forecastEnd(visit) || (isPending(visit) ? visit.time.split("–")[1] || visitStart(visit) : "");
}

function quickClock(epoch = Date.now(), beforeTrip = Live.jstDate(epoch) < TRIP_DATE) {
  if (state.simulatedTime) return { time: state.simulatedTime, label: "Đang dùng giờ giả lập" };
  if (beforeTrip && !useCurrentQuickTime) return { time: "", label: "Đang dùng giờ dự kiến trước ngày đi" };
  return { time: Live.jstTime(epoch), label: "Đang dùng giờ Nhật hiện tại" };
}

function setTimedButton(id, label, time) {
  const button = $(id);
  if (button.dataset.time === time) return;
  button.dataset.time = time;
  button.textContent = time ? label + " (" + time + ")" : label;
}

function renderQuickActions(visit, prefix, clock) {
  const arrival = state.arrived[visit.key];
  $(prefix + "quick-arrive").disabled = Boolean(arrival);
  setTimedButton(prefix + "quick-arrive", "Đã tới", arrival || clock.time || expectedArrival(visit));
  const end = expectedRecordTime(visit, false);
  setTimedButton(prefix + "quick-complete", "✓ Đã xong", clock.time || end);
  $(prefix + "quick-complete").disabled = !clock.time && !end;
}

function updateQuickTimes() {
  const epoch = Date.now();
  const beforeTrip = Live.jstDate(epoch) < TRIP_DATE;
  const clock = quickClock(epoch, beforeTrip);
  const showClockMode = beforeTrip || Boolean(state.simulatedTime);
  const now = Live.jstTime(epoch);
  setTimedButton("gate-now", "Đã tới cổng", state.arrived["1"] || now);
  setTimedButton("gate-open-now", "Ghi giờ mở cổng", now);
  $("next-actions").hidden = !nextStop;
  $("quick-arrive").hidden = !nextStop;
  $("quick-clock-controls").hidden = !nextStop || !showClockMode;
  $("quick-clock-toggle").hidden = Boolean(state.simulatedTime);
  setText("quick-clock-note", clock.label);
  setText("quick-clock-toggle", useCurrentQuickTime ? "Dùng giờ dự kiến" : "Dùng giờ Nhật hiện tại");
  if (nextStop) renderQuickActions(nextStop, "", clock);
  if (detail && !$("detail-quick-actions").hidden) {
    renderQuickActions(detail, "detail-", clock);
    optionalText("detail-clock-note", showClockMode ? clock.label : "");
  }
}

function renderLiveProposal() {
  setText("live-schedule-notice", liveNotice);
  $("live-schedule-update").hidden = !liveNotice;
  $("undo-live-schedule").hidden = !liveUndo;
  const banner = $("live-proposal");
  banner.hidden = !liveProposal;
  if (!liveProposal) return;
  const { reason, down } = liveProposal;
  const next = nextStop ? " Điểm đang tới là " + nextStop.shortName + "." : "";
  const original = originalRoute();
  const proposed = liveProposal.proposed.rows.filter(row => !row.excluded).slice(0, 4)
    .map(row => original.find(visit => visit.key === row.key)?.shortName).filter(Boolean);
  setText("live-proposal-text", reason + (down.length ? " Đề xuất dời phần chơi đang tạm dừng và tính lại giờ."
    : " Đề xuất chỉnh lịch" + (proposed.length ? " · " + proposed.join(" → ") : "") + ".") + next);
}

function confirmLiveProposal() {
  if (!liveProposal) return;
  const { down, proposed, options } = liveProposal;
  const previous = state.adjustment ?? baselineSchedule();
  liveUndo = { adjustment: state.adjustment, deferred: state.deferredRides };
  state.deferredRides = [...new Set([...state.deferredRides, ...down])];
  const result = down.length
    ? calculate(proposed.start, proposed.rest, proposed.fromKey, proposed.rescue, options) : proposed;
  publishLiveUpdate(previous, result, Live.fetchedAt());
}

function dayOffset(minute) {
  return Math.min(100, Math.max(0, (minute - PARK_TIMES.first) / (PARK_TIMES.last - PARK_TIMES.first) * 100));
}

function renderTimelineStrip() {
  const hours = $("day-hours");
  if (!hours.children.length) {
    const range = (PARK_TIMES.last - PARK_TIMES.first) / 60 + 1;
    hours.replaceChildren(...Array.from({ length: range }, (_, i) => {
      const time = PARK_TIMES.first + 60 * i;
      const label = element("span", "", Schedule.clock(time));
      label.style.left = dayOffset(time) + "%";
      return label;
    }));
  }
  timelineBlocks = visits.flatMap(visit => {
    const row = visit.forecast;
    const done = Schedule.minutes(state.finished[visit.key]?.time);
    const arrival = Schedule.minutes(state.arrived[visit.key]);
    const planned = Schedule.minutes(visit.time);
    const start = Number.isFinite(done) ? (Number.isFinite(arrival) ? arrival : done)
      : visit.eventStart ?? row?.start ?? row?.anchorStart ?? planned;
    const end = Number.isFinite(done) ? done : row?.end ?? Schedule.minutes(visit.time.split("–")[1]);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return [];
    return [{ visit, start, end }];
  }).sort((a, b) => a.start - b.start || (b.visit.timedEnd ? 1 : 0) - (a.visit.timedEnd ? 1 : 0));
  const busyLanes = [];
  const buttons = timelineBlocks.map(({ visit, start, end }) => {
    const button = routeAction("", () => {
      const target = $("visit-" + visit.key.replaceAll(":", "-"));
      scrollBelowTabs(target);
      target.querySelector("[data-visit]").focus({ preventScroll: true });
    });
    const minWidth = visit.extra ? 132 : 86;
    const width = Math.max(minWidth / 1512 * 100, dayOffset(end) - dayOffset(start));
    const left = Math.min(dayOffset(start), 100 - width);
    const free = busyLanes.findIndex(right => right + .3 <= left);
    const useLane = free < 0 ? busyLanes.length : free;
    busyLanes[useLane] = left + width;
    button.classList.add("day-block", visit.type);
    button.style.setProperty("--lane", String(useLane));
    button.style.left = left + "%";
    button.style.width = width + "%";
    const name = visit.id === 4 ? "Mine Cart" : visit.shortName;
    const finish = state.finished[visit.key]?.time;
    const times = finish && !state.arrived[visit.key] ? "Xong " + finish : scheduleRange(start, end);
    const ticket = ticketWindow(visit);
    const display = finish ? "Thực tế" : isPassed(visit) ? "Đã qua" : isSkipped(visit) ? "Đã bỏ qua" : "Dự kiến";
    button.title = visit.name + " · " + display + " " + times + (ticket ? " · Khung vé vào " + ticket : "");
    button.setAttribute("aria-label", button.title);
    button.append(element("strong", "", name), element("span", "", times));
    if (ticket || isPassed(visit)) button.append(element("span", "day-time-source", display));
    button.classList.toggle("is-done", isDone(visit));
    button.classList.toggle("is-inactive", isPassed(visit) || isSkipped(visit) || visit.forecast?.excluded === true);
    return button;
  });
  $("day-blocks").replaceChildren(...buttons);
  $("day-track").style.setProperty("--lanes", String(Math.max(1, busyLanes.length)));
  updateTimelineClock();
}

function updateTimelineClock() {
  const now = clockMinute();
  const marker = $("day-now");
  const offset = dayOffset(now);
  marker.style.left = "calc(" + offset + "% + " + (12 - 0.24 * offset) + "px)";
  marker.dataset.edge = String(offset > 93);
  setText("day-now", (state.simulatedTime ? "Giả lập " : "Bây giờ ") + Schedule.clock(now));
  const next = timelineBlocks.find(({ start, visit }) => start >= now && actionableVisit(visit));
  setText("day-upcoming", next ? next.visit.shortName + (next.start === now ? " · Đến giờ" : " · Tới lượt sau "
    + (next.start - now) + " phút") : "Đã qua các mốc trong ngày");
}

function centerTimeline() {
  const scroll = $("day-scroll");
  const left = dayOffset(clockMinute()) / 100 * $("day-track").clientWidth - scroll.clientWidth / 2;
  scroll.scrollTo({ left, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function gapContext(anchor) {
  const row = anchor?.forecast;
  if (!row?.anchor || anchor.wishlist || (row.excluded && !anchor.timedEnd) || !isPending(anchor)
      || state.insertedStops.some(item => item.before === anchor.key) || state.insertedStops.length >= 12) return null;
  const before = visits.find(visit => visit.key === row.previousKey) ?? knownVisit(row.previousKey);
  const schedule = state.adjustment ?? baselineSchedule();
  const departure = Schedule.minutes(state.finished[before?.key]?.time) || before?.forecast?.end || schedule.start;
  const deadline = anchor.key === "3" ? nintendoTarget()
    : anchor.timedEnd ? Schedule.minutes(anchor.timedStart) : row.meetBy ?? row.anchorStart;
  const windows = Schedule.reservedWindows(visits.filter(visit => !isDone(visit) && !isSkipped(visit) && !visit.extra));
  const barriers = windows.filter(slot => slot.key !== anchor.key && slot.start < deadline && slot.end > departure);
  const now = Math.max(departure, progressMinute(schedule), ...barriers.map(slot => slot.end));
  if (!Number.isFinite(deadline) || deadline - now < 15) return null;
  const gps = before && (isDone(before) || anchor === nextStop) ? gpsOrigin() : null;
  const origin = gps ? { ...gps, restrictedArea: Walkways.inNintendo(gps) ? "nintendo" : "" } : before ?? knownVisit("1");
  return { anchor, before, origin, now, deadline, row, crowded: walkFactor(), windows };
}

function gapCandidates(context) {
  const { origin, before } = context;
  const enclosed = origin.restrictedArea ?? before?.restrictedArea;
  const doneRides = new Set(state.playedRides);
  const slots = showSlots();
  const taken = new Set(state.insertedStops.map(item => item.key));
  return [...EXTRA_PLACES.values()].flatMap(place => {
    if (place.kind === "wc" || place.wishlistOnly || state.pickedRides.includes(place.activity) || state.unpickedRides.includes(place.activity)
        || taken.has(place.key) || (place.restrictedArea ?? "") !== (enclosed ?? "") || doneRides.has(place.activity)
        || (place.activity === "ollivanders" && state.skipOllivanders)) return [];
    const live = place.activity ? Live.wait(ATTRACTIONS[place.activity]) : { minutes: 0 };
    if (live.status === "DOWN" || live.status === "REFURBISHMENT" || (!place.scheduled && live.status === "CLOSED" && Live.jstDate() === TRIP_DATE && Live.isFresh())) return [];
    return [{ ...place, wait: live.minutes ?? place.defaultWait ?? 0, estimate: live.minutes == null || !Live.isFresh(),
      slots: place.scheduled ? slots[place.activity] : undefined }];
  });
}

function gapRestStop(context) {
  const { origin, anchor, crowded } = context;
  const direct = Walkways.minutes(origin, anchor, crowded);
  const options = AMENITIES.filter(place => (place.kind === "wc" || place.food === "snack")
    && (place.restrictedArea ?? "") === (origin.restrictedArea ?? "")).map(place => {
    const outbound = Walkways.minutes(origin, place, crowded);
    const onward = Walkways.minutes(place, anchor, crowded);
    const dwell = EXTRA_PLACES.get("extra:" + place.id).dwell;
    const timing = Schedule.gapTiming(context, { place, outbound, wait: 0, dwell, back: onward });
    return timing && { ...timing, detour: outbound + onward - direct };
  }).filter(item => item && item.detour <= 5)
    .sort((a, b) => a.detour - b.detour || a.outbound - b.outbound);
  return options[0];
}

function fittingGapOptions(context) {
  return Schedule.gapOptions({ ...context, candidates: gapCandidates(context) })
    .map(option => projectGapOption(option, context)).filter(Boolean);
}

function renderGap() {
  gapUpdatedMinute = clockMinute();
  gapGpsNode = gpsOrigin()?.walkNode;
  const context = gapContext(visits.find(visit => visit.key === gapTarget));
  if (!context) {
    optionalText("gap-empty", "Khoảng trống này đã đổi. Mở lịch để chọn khoảng khác.");
    $("gap-options").replaceChildren();
    setText("gap-context", "");
    return;
  }
  const { anchor, now, deadline } = context;
  setText("gap-context", scheduleRange(now, deadline) + " giờ Nhật · " + (deadline - now) + " phút"
    + " · Tới " + anchor.shortName + " chậm nhất " + Schedule.clock(deadline - Schedule.GAP_BUFFER)
    + " (dự phòng " + Schedule.GAP_BUFFER + "′)");
  const options = fittingGapOptions(context);
  const area = context.before?.event ? "Gramercy Park" : context.before?.shortName ?? anchor.shortName;
  optionalText("gap-empty", options.length ? "" : "Không có trò nào kịp. Nghỉ chân hoặc chụp ảnh ở " + area + ".");
  if (!options.length) {
    const stop = gapRestStop(context);
    $("gap-options").replaceChildren();
    if (stop) {
      const { place, outbound, dwell, back } = stop;
      const li = element("li", "gap-option");
      li.append(element("strong", "", place.name), element("p", "data-source",
        (outbound ? "Đi " + outbound + "′" : "Ngay tại đây") + " · Dừng " + dwell + "′ · Đi tiếp " + back + "′ tới " + anchor.shortName
        + " · Rời " + (place.kind === "wc" ? "WC" : "quán") + " trước " + Schedule.clock(deadline - back - Schedule.GAP_BUFFER)));
      li.append(routeAction("Dẫn đường", () => startGuidance(place)));
      $("gap-options").append(li);
    }
    return;
  }
  $("gap-options").replaceChildren(...options.map(option => {
    const { place, outbound, arrival, wait, dwell, back, returns, starts, end } = option;
    const li = element("li", "gap-option");
    const time = place.scheduled ? "Suất " + Schedule.clock(starts)
      + (Live.jstDate() !== TRIP_DATE ? " (tham khảo)" : "") + " · " : "";
    li.append(element("strong", "", place.name), element("p", "data-source", scheduleRange(arrival, end) + " · " + time + "Đi " + outbound + "′ · Chờ "
      + wait + "′ · " + (place.kind ? "Dừng" : "Chơi/xem") + " " + dwell + "′ · Đi tiếp " + back
      + "′ · Tới " + anchor.shortName + " lúc " + Schedule.clock(returns) + " · Dư " + (deadline - returns) + "′"));
    li.append(routeAction("Chèn vào lịch", () => insertGapOption(option)));
    return li;
  }));
}

function renderWishlist() {
  const dialog = $("wishlist-dialog");
  const focusKey = dialog.contains(document.activeElement) ? document.activeElement.dataset.ride : "";
  const unplaced = [];
  const available = [];
  const scheduled = new Map(visits.map(visit => [visit.key, visit]));
  const rejects = state.adjustment?.unplaced ?? {};
  const manual = new Set(state.insertedStops.map(item => item.key));
  let placedCount = 0;
  const sectionNumber = (id, key) => scheduled.get(key === "ollivanders" ? ollivandersStop() : String(id))?.number ?? id;
  const catalog = [
    ...Object.entries(WISHLIST),
    ...Object.keys(ATTRACTIONS).filter(key => !Object.hasOwn(WISHLIST, key) && trackableRide(key)).map(key => {
      const parent = STOPS.find(stop => stop.activities?.includes(key));
      return [key, { parentStopId: parent?.id, area: parent?.shortName ?? "USJ", locked: true, reference: true,
        description: ATTRACTIONS[key].description ?? ATTRACTIONS[key].hint ?? "" }];
    })
  ];
  for (const [key, place] of catalog) {
    const itemKey = "extra:" + key;
    const picked = state.pickedRides.includes(key);
    const ride = ATTRACTIONS[key];
    const live = Live.wait(ride);
    const closed = live.status === "REFURBISHMENT" || (live.status === "CLOSED" && !SHOW_KEYS.has(key)
      && Live.isFresh() && Live.jstDate() === TRIP_DATE);
    const played = state.playedRides.includes(key);
    const isManual = manual.has(itemKey);
    const inParent = place.parentStopId && !place.locked && !state.unpickedRides.includes(key)
      && !(key === "ollivanders" && state.skipOllivanders);
    const excluded = state.skipped.includes(itemKey);
    const visit = scheduled.get(itemKey);
    if (picked && visit && !excluded && !visit.forecast?.excluded && !isPassed(visit)) placedCount++;
    const reason = picked && !played && !excluded && !visit
      ? rejects[itemKey] ?? "Chưa có khoảng trống phù hợp." : "";
    const status = place.reference ? (place.parentStopId ? "Điểm cố định trong lịch" : "Thông tin tham khảo")
      : place.locked ? "Bỏ theo quyết định gia đình" : played ? "Đã chơi"
      : isManual ? "Đã chèn từ Lấp khoảng trống"
      : inParent && place.parentStopId === 10 && scheduled.get("10")?.oneShow && !scheduled.get("10").activities.includes(key)
        ? "Suất dự phòng ở Hollywood"
      : place.parentStopId ? (inParent ? "Trong chặng #" : "Đã bỏ khỏi chặng #") + sectionNumber(place.parentStopId, key)
        : excluded || (visit && isPassed(visit)) ? "Đã bỏ qua" : visit ? "Trong lịch · " + visit.time : "";
    const row = element("li", "wishlist-row");
    const label = element("label", "wishlist-choice");
    const input = element("input");
    input.type = "checkbox";
    input.dataset.ride = key;
    input.checked = Boolean(picked || inParent || (place.reference && place.parentStopId) || isManual || (!place.parentStopId && played));
    input.disabled = Boolean(place.locked || played || isManual || closed);
    const title = element("span", "wishlist-choice-copy");
    title.append(element("strong", "", ride.name), element("span", "data-source", place.area + " · " + activityKind(key)));
    label.append(input, title);
    const flags = element("div", "wishlist-flags");
    if (place.thrill) flags.append(element("span", "ride-caution", "Mạo hiểm"));
    if (place.caution) flags.append(element("span", "ride-caution", place.caution));
    flags.append(live.status ? liveBadge(key) : element("span", "data-source", "Chưa có dữ liệu giờ chờ"));
    row.append(label, flags, element("p", "data-source", place.description));
    if (status || reason) row.append(element("p", "wishlist-status", reason || status));
    (reason ? unplaced : available).push(row);
  }
  $("wishlist-list").replaceChildren(...available);
  $("wishlist-unplaced").replaceChildren(...unplaced);
  $("wishlist-overflow").hidden = !unplaced.length;
  const { playedRides: played, totalRides } = getProgressStats(visits, state);
  const outside = state.playedRides.length - played;
  setText("wishlist-played-count", "Đã chơi " + played + "/" + totalRides + " trò trong tuyến" + (outside ? " · " + outside + " ngoài tuyến" : ""));
  $("wishlist-played").replaceChildren(...state.playedRides.map(key => element("li", "activity-item", ATTRACTIONS[key].name)));
  setText("wishlist-count", state.pickedRides.length ? placedCount + "/" + state.pickedRides.length + " trò chọn thêm đã xếp"
    + (unplaced.length ? " · " + unplaced.length + " chưa xếp vừa" : "") : "");
  if (focusKey) dialog.querySelector('[data-ride="' + focusKey + '"]')?.focus({ preventScroll: true });
}

function changeWishlist(key, checked) {
  const place = WISHLIST[key];
  if (!place || place.locked) return;
  const list = place.parentStopId ? "unpickedRides" : "pickedRides";
  if (key === "ollivanders") {
    if (state.skipOllivanders === checked) toggleOllivanders();
    return;
  } else {
    state[list] = state[list].filter(ride => ride !== key);
    if (place.parentStopId ? !checked : checked) state[list].push(key);
  }
  if (!place.parentStopId) {
    const itemKey = "extra:" + key;
    state.skipped = state.skipped.filter(stop => stop !== itemKey);
    if (!checked) delete state.arrived[itemKey];
    if (!checked) state.urgentRides = state.urgentRides.filter(ride => ride !== key);
  }
  updateAdjustedRoute();
}

function openGap(key) {
  gapTarget = key;
  renderGap();
  $("gap-dialog").showModal();
}

function projectGapOption(option, context) {
  const { place, wait, dwell, starts } = option;
  const item = { key: place.key, before: context.anchor.key, wait, dwell, slot: place.scheduled ? starts : null };
  const order = visits.flatMap(visit => visit.key === context.anchor.key ? [place.key, visit.key] : [visit.key]);
  const current = state.adjustment ?? baselineSchedule();
  const immediate = isDone(context.before ?? context.anchor) || context.anchor === nextStop;
  const before = immediate && context.before && isDone(context.before) ? context.before.key : current.fromKey;
  state.insertedStops.push(item);
  let result;
  try {
    const reanchor = immediate && (isDone(context.before ?? context.anchor) || !context.row.previousKey);
    result = calculate(reanchor ? context.now : current.start, immediate ? 0 : current.rest, before || context.origin.key,
      current.rescue && before === current.fromKey, { order, originOverride: immediate && context.origin.fromGPS ? context.origin : null });
  } finally {
    state.insertedStops.pop();
  }
  const added = result.rows.find(row => row.key === place.key && !row.excluded);
  const next = result.rows.find(row => row.key === context.anchor.key && !row.excluded);
  if (!added || !next || next.previousKey !== place.key) return null;
  const timing = Schedule.gapTiming(context, {
    place, depart: added.arrival - added.walk, outbound: added.walk, wait: added.standby + added.gap,
    dwell: added.dwell, back: next.walk
  });
  if (!timing || timing.end !== added.end || timing.returns !== next.arrival) return null;
  return { ...timing, result, item };
}

function insertGapOption(selected) {
  const context = gapContext(visits.find(visit => visit.key === gapTarget));
  const option = context && fittingGapOptions(context).find(item => item.place.key === selected.place.key);
  if (!option || option.arrival !== selected.arrival || option.starts !== selected.starts
      || option.end !== selected.end || option.returns !== selected.returns) {
    renderGap();
    toast("Giờ vừa thay đổi. Kiểm tra lại phương án chèn.", undefined, $("gap-dialog"));
    return;
  }
  state.insertedStops.push(option.item);
  applyAdjustment(option.result);
  $("gap-dialog").close();
  toast("Đã chèn " + option.place.name + " lúc " + Schedule.clock(option.arrival) + " vào lịch.");
}

function addMeal(place) {
  const meal = EXTRA_PLACES.get("extra:" + place.id);
  if (!meal || state.insertedStops.some(item => item.key === meal.key)) return;
  const dialog = $("nearby-dialog").open ? $("nearby-dialog") : $("amenity-dialog");
  if (state.insertedStops.length >= 12) {
    toast("Gỡ một điểm đã thêm trước khi thêm quán ăn.", undefined, dialog);
    return;
  }
  const previous = state.adjustment ?? baselineSchedule();
  const latest = completedAnchor(visits);
  const start = progressMinute(previous);
  state.insertedStops.push({ key: meal.key, before: "", wait: 0, dwell: place.food === "meal" ? 25 : meal.dwell, slot: null, urgent: true });
  const adjusted = calculate(start, 0, latest?.key ?? previous.fromKey, previous.rescue && !latest, {
    order: visits.map(visit => visit.key), keepOrder: true, originOverride: gpsOrigin()
  });
  const row = adjusted.rows.find(item => item.key === meal.key && !item.excluded);
  if (!row) {
    state.insertedStops.pop();
    toast("Chưa có chỗ cho " + place.name + " mà vẫn giữ các mốc trong lịch.", undefined, dialog);
    return;
  }
  applyAdjustment(adjusted);
  $("nearby-dialog").close();
  $("amenity-dialog").close();
  toast("Đã thêm " + place.name + " lúc " + Schedule.clock(row.start) + " vào lịch.");
}

function removeInserted(key) {
  const place = EXTRA_PLACES.get(key);
  if (!place) return;
  const inserted = state.insertedStops.find(item => item.key === key);
  if (!inserted) {
    const arrival = state.arrived[key];
    changeWishlist(place.activity, false);
    toast("Đã gỡ " + place.name + ".", () => {
      if (arrival) state.arrived[key] = arrival;
      changeWishlist(place.activity, true);
    });
    return;
  }
  const arrival = state.arrived[key];
  const finished = state.finished[key];
  const skipped = state.skipped.includes(key);
  const passed = Object.entries(state.passed).filter(([item, source]) => item === key || source === key);
  state.insertedStops = state.insertedStops.filter(item => item.key !== key);
  state.done = state.done.filter(item => item !== key);
  state.skipped = state.skipped.filter(item => item !== key);
  delete state.finished[key];
  delete state.arrived[key];
  delete state.passed[key];
  for (const [item, source] of Object.entries(state.passed)) if (source === key) delete state.passed[item];
  updateAdjustedRoute();
  toast("Đã gỡ " + place.name + ".", () => {
    if (state.insertedStops.some(item => item.key === key) || state.insertedStops.length >= 12) return;
    state.insertedStops.push(inserted);
    if (arrival) state.arrived[key] = arrival;
    if (skipped) state.skipped.push(key);
    if (finished) {
      state.done.push(key);
      state.finished[key] = finished;
    }
    for (const [item, source] of passed) {
      if (!state.done.includes(item) && !state.passed[item] && state.done.includes(source)) state.passed[item] = source;
    }
    updateAdjustedRoute();
  });
}

function openDetail(visit, trigger, activity = "") {
  detail = visit;
  detailTrigger = trigger;
  detailActivity = activity;
  $("detail-number").className = "stop-number " + visit.type;
  $("detail-badge").className = "badge " + visit.type;
  setText("detail-number", String(visit.number));
  setText("detail-name", visit.name);
  setText("detail-badge", LABELS[visit.type]);
  setText("detail-landmarks", visit.landmarks);
  $("complete-form").hidden = true;
  renderStopActions();
  updateQuickTimes();
  renderDetailNearby();
  $("detail-note").value = state.notes[visit.key] ?? "";
  renderDetailLive();
  refreshTripAdvice();
  $("stop-dialog").showModal();
  $("detail-scroll").scrollTop = 0;
}

function renderStopActions() {
  setText("detail-tips", stopTip(detail));
  const finished = state.finished[detail.key];
  const arrived = state.arrived[detail.key];
  const skipped = state.skipped.includes(detail.key);
  const done = isDone(detail);
  const passed = isPassed(detail);
  const window = ticketWindow(detail);
  const end = window && forecastEnd(detail);
  optionalText("detail-time", window ? "Khung vé " + window + " giờ Nhật" : done || skipped || passed ? "" : detail.time || "Chưa xếp giờ");
  optionalText("detail-express", end ? "Dự kiến xong " + end : "");
  const completion = finished ? " lúc " + finished.time + " giờ Nhật" : "";
  const actualWait = finished?.wait != null ? " · Chờ Express thực tế " + finished.wait + " phút" : "";
  const status = skipped ? "Đã bỏ qua" : passed ? passedLabel(detail) : done ? "Đã xong" + completion + actualWait
    : [projectedText(detail), projectionReason(detail)].filter(Boolean).join(" · ");
  optionalText("detail-forecast", status);
  $("detail-forecast").classList.toggle("completion-state", done);
  optionalText("detail-arrived", arrived ? "Đã tới lúc " + arrived + " giờ Nhật" : "");
  const quick = actionableVisit(detail);
  $("detail-quick-actions").hidden = !quick;
  $("detail-clock-note").hidden = !quick;
  $("complete-stop").hidden = skipped;
  $("edit-arrival").hidden = !arrived && !finished && (done || skipped);
  setText("edit-arrival", arrived ? "Sửa giờ tới…" : "Nhập giờ tới…");
  $("undo-completion").hidden = !finished;
  $("skip-stop").hidden = isDone(detail);
  optionalText("detail-ollivanders-cut", detail.key === ollivandersStop() && !done && !skipped
    ? ollivandersAction() : "");
  $("detail-to-schedule").hidden = currentView !== "map";
  $("stop-detail-dock").classList.toggle("split", currentView === "map");
  setText("detail-guide-label", detailTrigger?.classList.contains("pin-hit") ? "Dẫn đường" : "Dẫn đường tới đây");
  setText("complete-stop", state.passed[detail.key] ? "Hoàn tác đã qua" : finished ? "Sửa giờ xong…" : done ? "Hoàn tác đã xong" : "Đã xong lúc…");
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
  const target = detailTrigger?.isConnected && detailTrigger.getClientRects().length ? detailTrigger : sameCard ?? fallback;
  target?.focus({ preventScroll: true });
  detail = null;
  $("detail-queues").replaceChildren();
  $("detail-queues").hidden = true;
  detailTrigger = null;
  detailActivity = "";
}

function showView(view, fromTab = false) {
  const previous = currentView;
  currentView = view;
  document.querySelector(".layout").dataset.view = view;
  for (const name of VIEWS) {
    $(name + "-view").hidden = view !== name;
    $("tab-" + name).setAttribute("aria-pressed", view === name);
  }
  if (view === "map") {
    const version = markMapLoading();
    setLiveBaseVisible(false);
    requestAnimationFrame(() => {
      if (currentView === "map" && version === mapDrawVersion) refreshMapSize(true, !guidance);
    });
  }
  if (view === "timeline" && !hasAutoScrolledTimeline) requestAnimationFrame(() => {
    if (currentView !== "timeline" || hasAutoScrolledTimeline) return;
    hasAutoScrolledTimeline = true;
    centerTimeline();
  });
  if (view === "stats" && previous !== "stats") WaitStats.open();
  else if (previous === "stats") renderWaitPredictions();
  if (fromTab && (view === "stats" || matchMedia("(max-width: 780px)").matches)) {
    scrollBelowTabs(view === "stats" ? $("stats-view") : document.querySelector(".workspace"));
  }
}

function statsContext() {
  const schedule = state.adjustment ?? baselineSchedule();
  const starts = progressMinute(schedule);
  const gate = knownVisit("1");
  const origin = completedAnchor(visits, starts)
    ?? (schedule.rescue ? knownVisit(schedule.fromKey) : null) ?? gate;
  const itinerary = visits.filter(visit => !isSkipped(visit));
  const remaining = itinerary.filter(visit => isPending(visit) && visit.forecast && !visit.forecast.excluded);
  const candidates = Object.entries(WISHLIST).flatMap(([key, config]) => {
    if (config.thrill === true || activityKind(key) !== "Trò chơi" || state.playedRides.includes(key)
        || state.unpickedRides.includes(key) || state.skipped.includes(key === "ollivanders" ? ollivandersStop() : String(config.parentStopId))
        || (key === "ollivanders" && state.skipOllivanders)) return [];
    const parent = itinerary.find(visit => visit.activities?.includes(key)) ?? BY_ID.get(config.parentStopId);
    const place = LIGHT_RIDES[key] ?? parent ?? config;
    if (!place.walkNode || !config.dwell) return [];
    return [{ key, walkNode: place.walkNode, dwell: config.dwell, restrictedArea: place.restrictedArea ?? parent?.restrictedArea ?? "" }];
  });
  return { starts, origin, gate, visits: itinerary, remaining, candidates,
    unpicked: state.skipOllivanders ? [...state.unpickedRides, "ollivanders"] : state.unpickedRides,
    windows: Schedule.reservedWindows(itinerary.filter(visit => !isDone(visit) && !visit.extra)),
    walkFactor: walkFactor() };
}

function scrollBelowTabs(target) {
  target.style.scrollMarginTop = "calc(" + Math.ceil($("view-tools").offsetHeight + 4)
    + "px + env(safe-area-inset-top, 0px))";
  target.scrollIntoView({ block: "start" });
}

function searchText(value) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d").replace(/[^a-z0-9]+/g, " ").trim();
}

function renderSearch() {
  const query = searchText($("park-search").value);
  $("search-results").hidden = !query;
  const list = $("search-list");
  if (!query) {
    list.replaceChildren();
    return;
  }
  const words = query.split(" ");
  const aliases = { parade: "dien hanh dieu hanh", jaws: "ca map", dinosaur: "khung long",
    dinosaurMeet: "khung long", waterworld: "nuoc", jurassicRide: "khung long nuoc", freezeRay: "minion nuoc" };
  const entries = [
    ...visits.map(visit => ({ name: visit.name, context: visit.shortName, visit,
      keywords: (visit.activities ?? []).map(key => aliases[key]).filter(Boolean).join(" ") })),
    ...Object.entries(ATTRACTIONS).map(([key, activity]) => {
      const visit = visits.find(stop => stop.activities?.includes(key));
      return { name: activity.name, context: visit?.shortName ?? WISHLIST[key]?.area ?? activityKind(key), visit, key,
        keywords: aliases[key] };
    }),
    ...AMENITIES.map(place => ({ name: place.name, context: place.area + " · " + (place.kind === "wc" ? "WC" : "Ăn uống"),
      keywords: place.kind === "wc" ? "ve sinh nha ve sinh restroom" : "quan an nha hang do an nuoc uong cafe", place }))
  ].filter(item => words.every(word => searchText([item.name, item.context, item.keywords].filter(Boolean).join(" ")).includes(word)));
  const rank = item => {
    const name = searchText(item.name);
    return name === query ? 3 : name.startsWith(query) ? 2 : name.includes(query) ? 1 : 0;
  };
  entries.sort((a, b) => rank(b) - rank(a));
  $("search-empty").hidden = Boolean(entries.length);
  list.replaceChildren(...entries.slice(0, 6).map(({ name, context, visit, key, place }) => {
    const li = document.createElement("li");
    const button = element("button", "search-result");
    button.type = "button";
    if (key) button.dataset.searchActivity = key;
    button.append(element("strong", "", name), element("span", "data-source",
      key || place ? context : "#" + visit.number + " · " + (isPassed(visit) ? passedLabel(visit) : visit.time || "Trong lịch")));
    button.addEventListener("click", () => {
      if (visit) {
        hasAutoScrolledTimeline = true;
        showView("timeline");
        const card = $("visit-" + visit.key.replaceAll(":", "-"));
        scrollBelowTabs(card);
        card.querySelector(".timeline-button").focus({ preventScroll: true });
      }
      $("search-results").hidden = true;
      if (key) openRide(key, visit, visit ? document.activeElement : $("park-search"));
      if (place) openAmenity(place);
    });
    li.append(button);
    return li;
  }));
}

function returnToTimeline() {
  if ($("stop-dialog").open) $("stop-dialog").close();
  showView("timeline", true);
  $("tab-timeline").focus({ preventScroll: true });
}

function atJapanTime(hhmm) {
  return Date.parse(TRIP_DATE + "T" + hhmm + ":00+09:00");
}

function durationText(ms) {
  if (ms < 60000) return "Còn <1 phút";
  const minutes = Math.floor(ms / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  const hour = hours + " giờ";
  const minute = (minutes % 60) + " phút";
  const text = days ? days + " ngày " + hour : hours ? hour + " " + minute : minute;
  return "Còn " + text;
}

function updateExpress(now) {
  const upcoming = visits.filter(visit => visit.timedStart && isPending(visit))
    .map(visit => ({ visit, start: atJapanTime(visit.timedStart), end: atJapanTime(visit.timedEnd) + 60000 }))
    .filter(slot => now < slot.end)
    .sort((a, b) => a.start - b.start);
  const active = upcoming.filter(slot => slot.start <= now).sort((a, b) => a.end - b.end)[0];
  const future = upcoming.find(slot => slot.start > now);
  const featured = active ?? future;
  expressStop = featured?.visit ?? null;
  optionalText("express-link", expressStop ? "#" + expressStop.number + " " + expressStop.shortName : "");
  setText("express-time", expressStop
    ? "Khung vé " + ticketWindow(expressStop) + " giờ Nhật"
    : "Đã hết khung Express hẹn giờ.");
  optionalText("active-express", active && future
    ? "Kế tiếp #" + future.visit.number + " " + future.visit.shortName + " lúc " + future.visit.timedStart
    : "");

  if (featured) {
    const remaining = (active ? active.end : future.start) - now;
    $("countdown").dataset.level = countdownLevel(remaining);
    const countdown = durationText(remaining);
    optionalText("countdown", (active ? "Đang mở · " : "") + countdown);
    const chipRemaining = active ? atJapanTime(expressStop.timedEnd) - now : remaining;
    const chipCountdown = durationText(chipRemaining);
    $("express-chip").title = expressStop.shortName + " · " + ticketWindow(expressStop) + " · " + chipCountdown;
    $("express-chip").hidden = false;
    const daysLeft = Math.floor(chipRemaining / 86400000);
    setText("bar-express-name", expressStop.shortName + (active ? " đến " + expressStop.timedEnd : " " + expressStop.timedStart));
    setText("bar-express-time", daysLeft ? "còn " + daysLeft + " ngày" : chipCountdown.toLowerCase());
    $("express-chip").setAttribute("aria-label", $("express-chip").title);
    $("express-chip").dataset.level = countdownLevel(remaining);
    $("express-chip").dataset.active = String(Boolean(active));
  } else {
    $("countdown").hidden = true;
    $("express-chip").hidden = true;
  }
  const alert = $("express-alert");
  if (queueAlert) {
    urgentExpressStop = queueAlert.visit;
    alert.dataset.queue = queueAlert.key;
    optionalText("express-alert", queueAlert.message);
    return;
  }
  delete alert.dataset.queue;
  const urgent = future && countdownLevel(future.start - now) === "urgent" ? future : null;
  urgentExpressStop = urgent?.visit ?? null;
  optionalText("express-alert", urgent ? "🎫 " + urgent.visit.shortName + " mở vé " + urgent.visit.timedStart
    + " · " + durationText(urgent.start - now) : "");
}

function countdownLevel(remaining) {
  return remaining <= 15 * 60000 ? "urgent" : remaining < 30 * 60000 ? "warning" : "normal";
}

function updateParade(now) {
  const visit = visits.find(item => item.id === 9);
  const startTime = visit?.time.slice(0, 5);
  const sawParade = !visit || !isPending(visit);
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
  const minute = progressMinute();
  const latest = completedAnchor(visits, minute);
  const previous = state.adjustment ?? baselineSchedule();
  const expiredInSchedule = minute > previous.start && visits.some(visit => visit.forecast && !visit.forecast.excluded
    && missedReason(visit, minute));
  if (expiredInSchedule) {
    applyAdjustment(calculate(minute, 0, latest?.key, false, { order: visits.map(visit => visit.key), keepOrder: true }));
    return;
  }
  if (visits.some(visit => displayedMissedReason(visit, minute) !== visit.missed)) {
    renderRoute();
    return;
  }
  const now = new Date();
  const jst = CLOCK.format(now);
  setText("jst-clock", jst);
  $("jst-clock").dateTime = now.toISOString();
  setText("bar-clock", "Nhật " + jst.slice(0, 5));
  const jstDate = Live.jstDate(now);
  if ($("jst-date").dateTime !== jstDate) {
    const label = jstDate.split("-").reverse().join("/");
    for (const id of ["jst-date", "bar-date"]) {
      const day = $(id);
      day.dateTime = jstDate;
      day.textContent = label;
    }
  }
  setText("timeline-current", "Hiện tại: " + Schedule.clock(clockMinute()) + " giờ Nhật" + (state.simulatedTime ? " · Giả lập" : ""));
  updateWaitSchedule(now.getTime(), true);
  const clock = clockMinute();
  if ($("gap-dialog").open && (clock !== gapUpdatedMinute || gpsOrigin()?.walkNode !== gapGpsNode)) renderGap();
  const current = visits.find(visit => isPending(visit) && !visit.forecast?.excluded
    && visit.forecast?.start <= clock && clock < visit.forecast.end);
  for (const button of document.querySelectorAll("#timeline-list .timeline-button")) {
    button.classList.toggle("is-current-time", button.dataset.visit === current?.key);
  }
  const adviceMinute = [jstDate, clock, useCurrentQuickTime, state.simulatedTime].join("|");
  if (lastAdviceMinute !== adviceMinute) {
    lastAdviceMinute = adviceMinute;
    refreshTripAdvice();
  }
  updateExpress(now.getTime());
  updateParade(now.getTime());
  updateQuickTimes();
  updateTimelineClock();
  WaitStats.update(true);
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
    if ("ResizeObserver" in window) new ResizeObserver(queueMapSizeRefresh).observe($("map"));
    if (!window.L) {
      try {
        await loadScript("./vendor/leaflet.js", { timeout: 3000 });
      } catch {
        await loadScript(LEAFLET_CDN, { integrity: SRI, timeout: 1800 });
      }
    }
    leaflet = window.L;
    refreshMapSize();
  } catch (error) {
    console.warn("Lỗi mở bản đồ", error);
    mapLibraryError = true;
    updateTileNotice();
  }
}

function mountMap() {
  const L = leaflet;
  map = L.map("map", {
    maxZoom: 19, minZoom: 15, maxBounds: OFFLINE_MAP_BOUNDS, maxBoundsViscosity: 0.9,
    zoomControl: false, attributionControl: false, scrollWheelZoom: false,
    zoomAnimation: false, fadeAnimation: false
  }).setView(MAP_CENTER, 16);
  L.control.zoom({ position: "topright", zoomInTitle: "Phóng to", zoomOutTitle: "Thu nhỏ" }).addTo(map);
  map.createPane("offline-basemap").style.zIndex = "190";
  baseOverlay = L.imageOverlay("./map/usj.webp", OFFLINE_MAP_BOUNDS, {
    pane: "offline-basemap",
    alt: ""
  }).on("load", () => {
    offlineMapLoaded = true;
    requestAnimationFrame(() => refreshMapSize(true));
  }).on("error", () => {
    offlineMapError = true;
    updateTileNotice();
  }).addTo(map);
  tileLayer = L.tileLayer(TILE_URL, {
    maxZoom: 19,
    keepBuffer: 1,
    referrerPolicy: "strict-origin-when-cross-origin"
  }).on("tileload", event => {
    loadedTiles.set(tileKey(event.coords), event.tile);
  }).on("tileunload", event => {
    const key = tileKey(event.coords);
    if (loadedTiles.get(key) === event.tile) loadedTiles.delete(key);
  }).on("loading", () => setLiveBaseVisible(false))
    .on("tileerror", () => setLiveBaseVisible(false))
    .on("load", () => {
      requestAnimationFrame(() => {
        reconcileLiveBase();
        refreshMapSize(true);
      });
    }).addTo(map);
  map.on("movestart zoomstart", () => {
    mapInMotion = true;
    setLiveBaseVisible(false);
  });
  map.on("moveend zoomend", () => {
    mapInMotion = false;
    requestAnimationFrame(reconcileLiveBase);
  });
  routeCasing = L.polyline([], { color: "#fff", weight: 8, opacity: .96, interactive: false }).addTo(map);
  route = L.polyline([], { color: "#771b34", weight: 4.5, opacity: .98, dashArray: "8 7", interactive: false }).addTo(map);
  map.on("dragstart", () => { userHasPanned = true; });
  map.on("zoomend zoomlevelschange", updateZoomHint);
  map.on("zoomend", refreshMap);
  for (const event of ["dblclick", "gesturestart"]) {
    $("map").addEventListener(event, () => { userHasPanned = true; }, { passive: true });
  }
  $("map").addEventListener("touchstart", event => { if (event.touches.length > 1) userHasPanned = true; }, { passive: true });
  $("map").addEventListener("click", event => {
    if (event.target.closest(".leaflet-control-zoom")) userHasPanned = true;
  }, true);
  amenityLayer = L.layerGroup().addTo(map);
  guidanceLine = L.polyline([], { color: "#1173ba", weight: 5, opacity: .94, dashArray: "8 8", interactive: false }).addTo(map);
  guidanceMarkers = L.layerGroup().addTo(map);
  $("copy-stops").hidden = !CALIBRATE;
  refreshMap();
  requestAnimationFrame(() => refreshMapSize(true, !guidance));
  updateTileNotice();
  updateZoomHint();
  updateUserLocation();
}

function updateZoomHint() {
  const zoomOut = $("map").querySelector(".leaflet-control-zoom-out");
  if (!zoomOut) return;
  const widest = map.getZoom() <= map.getMinZoom();
  const label = widest ? "Đã ở mức rộng nhất" : "Thu nhỏ";
  zoomOut.title = label;
  zoomOut.setAttribute("aria-label", label);
  $("map-zoom-hint").hidden = !widest;
}

function markMapLoading() {
  mapDrawn = false;
  $("map").dataset.ready = "false";
  updateTileNotice();
  return ++mapDrawVersion;
}

function tileKey({ x, y, z }) {
  return z + "/" + x + "/" + y;
}

function setLiveBaseVisible(visible) {
  liveBaseVisible = visible;
  $("map").classList.toggle("has-live-base", visible);
  updateTileNotice();
}

function reconcileLiveBase() {
  const frame = $("map");
  if (!map || !tileLayer || !frame.clientWidth || !frame.clientHeight || mapInMotion) return;
  const bounds = map.getPixelBounds();
  const grid = tileLayer.getTileSize();
  const zoom = Math.round(map.getZoom());
  const container = tileLayer.getContainer();
  for (let y = Math.floor(bounds.min.y / grid.y); y < Math.ceil(bounds.max.y / grid.y); y++) {
    for (let x = Math.floor(bounds.min.x / grid.x); x < Math.ceil(bounds.max.x / grid.x); x++) {
      const tile = loadedTiles.get(tileKey({ x, y, z: zoom }));
      if (!tile?.naturalWidth || !container?.contains(tile)) {
        setLiveBaseVisible(false);
        return;
      }
    }
  }
  setLiveBaseVisible(true);
}

function queueMapSizeRefresh() {
  clearTimeout(mapResizeTimer);
  mapResizeTimer = setTimeout(() => refreshMapSize(!mapDrawn), 100);
}

function refreshMapSize(refit = false, overview = false) {
  const frame = $("map");
  if (!frame.clientWidth || !frame.clientHeight || !leaflet) return;
  if (!map) {
    mountMap();
    return;
  }
  map.invalidateSize({ animate: false, debounceMoveend: true });
  boundOfflineMap();
  if (refit) {
    if (guidance && !userHasPanned) renderGuidance(true);
    else if (!guidance && (overview || !userHasPanned)) {
      userHasPanned = false;
      fitRouteBounds();
    }
  }
  refreshMap();
  refreshPinNames();
  const version = mapDrawVersion;
  requestAnimationFrame(() => {
    if (!$("map").clientWidth || currentView !== "map" || version !== mapDrawVersion) return;
    const image = baseOverlay?.getElement();
    const size = map.getSize();
    const bounds = frame.getBoundingClientRect();
    const visible = node => {
      const rect = node?.getBoundingClientRect();
      return rect?.width > 0 && rect.height > 0 && rect.right > bounds.left && rect.left < bounds.right
        && rect.bottom > bounds.top && rect.top < bounds.bottom;
    };
    const hasImage = offlineMapLoaded && image?.naturalWidth && visible(image);
    reconcileLiveBase();
    const hasPins = mapFilter !== "itinerary" || userHasPanned || guidance
      || [...pins.values()].some(({ marker }) => visible(marker.getElement()));
    mapDrawn = size.x === frame.clientWidth && size.y === frame.clientHeight && Boolean(hasPins && (hasImage || liveBaseVisible));
    frame.dataset.ready = String(mapDrawn);
    updateTileNotice();
  });
}

function openPin(key) {
  const visit = visits.find(item => item.key === key);
  if (visit) openDetail(visit, pins.get(key)?.marker.getElement());
}

function pinOffsets(itinerary) {
  const points = itinerary.map(visit => ({ visit, point: map.project([visit.lat, visit.lng], map.getZoom()) }))
    .sort((a, b) => a.point.x - b.point.x || a.visit.number - b.visit.number);
  const offsets = new Map();
  const ungrouped = new Set(points);
  const placed = [];
  // Mỗi cụm giữ tâm tại vị trí thật và xếp số ghim theo thứ tự từ trái sang phải.
  for (const point of points) {
    if (!ungrouped.delete(point)) continue;
    const members = [point];
    for (const member of members) {
      for (const candidate of ungrouped) {
        if (member.point.distanceTo(candidate.point) < 52) {
          ungrouped.delete(candidate);
          members.push(candidate);
        }
      }
    }
    members.sort((a, b) => a.point.x - b.point.x || a.visit.number - b.visit.number);
    const center = members.reduce((sum, item) => sum + item.point.x, 0) / members.length;
    for (const [index, { visit, point }] of members.entries()) {
      const offset = center + (index - (members.length - 1) / 2) * 56 - point.x;
      let x = point.x + offset;
      // Cụm dãn ngang có thể chạm một cụm khác sau khi tách.
      while (placed.some(other => Math.abs(other.y - point.y) < 52 && Math.abs(other.x - x) < 56)) x += 56;
      placed.push({ x, y: point.y });
      offsets.set(visit.key, Math.round(x - point.x));
    }
  }
  return offsets;
}

function refreshMap() {
  if (!route) return;
  // Thẻ và ghim cùng dùng visits. Chỉ đường nối các chặng còn thực hiện được.
  const upcoming = visits.filter(actionableVisit);
  if (state.adjustment && upcoming.length) {
    const key = state.adjustment.fromKey;
    const from = state.adjustment.fromGPS ? gpsOrigin() : visits.find(visit => visit.key === key) ?? knownVisit(key);
    if (from) upcoming.unshift(from);
  }
  const legs = upcoming.slice(1).map((visit, index) => Walkways.path(upcoming[index], visit).points);
  route.setLatLngs(legs);
  routeCasing.setLatLngs(legs);
  const itinerary = mapFilter === "itinerary" ? visits : [];
  const offsets = pinOffsets(itinerary);
  setText("map-summary", mapFilter === "itinerary" ? "Tuyến " + state.plan + " · " + visits.length + " ghim"
    : mapFilter === "wc" ? "WC trong công viên" : "Quán ăn trong công viên");
  const activeKeys = new Set(itinerary.map(visit => visit.key));
  for (const [key, { marker }] of pins) {
    if (activeKeys.has(key)) continue;
    marker.remove();
    pins.delete(key);
  }
  for (const visit of itinerary) {
    const locationId = visit.locationId ?? visit.id;
    const offset = offsets.get(visit.key);
    const iconKey = [visit.number, visit.type, offset].join(":");
    const position = [visit.lat, visit.lng];
    let pin = pins.get(visit.key);
    if (!pin || pin.iconKey !== iconKey) {
      const icon = leaflet.divIcon({
        className: "pin-hit " + visit.type,
        html: '<span class="pin" aria-hidden="true">' + visit.number + '<span class="pin-chevron">›</span></span><span class="pin-wait" aria-hidden="true" hidden></span><span class="pin-show" aria-hidden="true" hidden></span><span class="pin-name" aria-hidden="true"></span>',
        iconSize: [44, 44], iconAnchor: [22 - offset, 22]
      });
      if (pin) pin.marker.setIcon(icon);
      else {
        const marker = leaflet.marker(position, { draggable: CALIBRATE && !visit.extra, icon }).addTo(map);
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
    const label = node.querySelector(".pin-name");
    label.textContent = visit.shortName;
    node.classList.toggle("is-next", isNext);
    node.classList.toggle("is-done", isDone(visit));
    node.classList.toggle("is-inactive", isPassed(visit) || isSkipped(visit) || Boolean(visit.forecast?.excluded));
    node.onkeydown = event => {
      if (event.key === " ") {
        event.preventDefault();
        openPin(visit.key);
      }
    };
  }
  refreshPinNames();
  refreshPinWaits();
  refreshAmenities();
  renderGuidance();
}

function refreshPinNames() {
  const overview = map.getZoom() <= Math.max(16, map.getMinZoom());
  for (const [key, { marker }] of pins) {
    const label = marker.getElement()?.querySelector(".pin-name");
    if (label) label.hidden = overview && key !== nextStop?.key;
  }
}

function boundOfflineMap() {
  if (!map.getSize().x) return;
  // Giữ toàn bộ khung nhìn trong ảnh nền cả khi desktop hiển thị bản đồ rộng.
  map.setMinZoom(Math.max(15, map.getBoundsZoom(OFFLINE_MAP_BOUNDS, true)));
  map.panInsideBounds(OFFLINE_MAP_BOUNDS, { animate: false });
}

function updateTileNotice() {
  optionalText("map-background-status", offlineMapLoaded && !liveBaseVisible ? "Đang dùng nền USJ đã lưu" : "");
  $("map-loading").hidden = mapDrawn;
  if (!mapDrawn) setText("map-loading", mapLibraryError ? "Chưa tải được bản đồ. Bạn vẫn có thể mở Lịch trình."
    : offlineMapError && !liveBaseVisible ? "Chưa tải được nền bản đồ. Các ghim vẫn có thể mở." : "Đang tải bản đồ…");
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
  const meters = Walkways.pathMeters(origin, nextStop);
  const distance = DISTANCE_FORMAT.format(Math.round(meters));
  const minutes = Walkways.minutes(origin, nextStop, walkFactor());
  optionalText("distance", distance + " m theo lối đi · " + walkingLabel(minutes) + " đi bộ");
}

function walkFactor(estimate = crowdEstimate()) {
  return ({ high: 1.15, peak: 1.25 })[estimate?.tone] ?? 1;
}

function walkingLabel(minutes) {
  return minutes ? minutes + " phút" : "Dưới 1 phút";
}

function fallbackOrigin() {
  const stop = completedAnchor(visits) ?? { ...BY_ID.get(1), key: "1", number: 1 };
  return { ...stop, name: stop.shortName };
}

const QUEUE_NAMES = { mario: "Mario Kart", yoshi: "Yoshi", mine: "Mine Cart" };
const DOWN_ADVICE = "Giữ QR, hỏi nhân viên ở cổng Express cách đi bù khi mở lại.";

function nintendoTarget() {
  return Schedule.targetGateArrival({
    mario: Live.wait(ATTRACTIONS.mario).minutes, mine: Live.wait(ATTRACTIONS.mine).minutes
  }, state.plan);
}

function queueDay() {
  return (state.simulatedTime ? "sim:" : "") + Live.jstDate();
}

function adviceGps() {
  return gpsOrigin(gpsPosition ?? (Date.now() - guidance?.fixAt < 60000 ? guidance.fix : null));
}

function departureOrigin(now, entered, destination) {
  const gps = adviceGps();
  if (gps) return gps;
  const last = fallbackOrigin();
  const confirmed = Schedule.minutes(state.finished[last.key]?.time) || 0;
  const located = visits.map(visit => ({
    visit, at: Math.max(Schedule.minutes(state.arrived[visit.key]) || 0,
      visit.key === "3" ? entered.yoshi ?? entered.mario ?? 0 : visit.key === "4" ? entered.mine ?? 0 : 0)
  })).filter(({ visit, at }) => at && !isSkipped(visit) && !isDone(visit) && at >= confirmed && at <= now)
    .sort((a, b) => b.at - a.at)[0];
  if (located) return located.visit;
  if (state.adjustment?.rescue && state.adjustment.start >= confirmed) {
    const start = visits.find(v => v.key === state.adjustment.fromKey);
    if (start && isPending(start) && !start.forecast?.excluded) return start;
  }
  // Only the departure reminder projects ahead. Navigation still starts at the last known stop.
  const index = visits.findIndex(v => v.key === destination);
  const planned = index > 0 && visits.slice(0, index).findLast(v => isPending(v) && !v.forecast?.excluded);
  return planned || last;
}

function departureCard(now, preview, chain, factor, entered) {
  const panel = $("leave-by");
  const direct = chain.cutoff != null && now > chain.cutoff && !chain.urgent;
  const pending = direct ? "mine" : Schedule.NINTENDO_KEYS.find(key => chain.rows[key] && !chain.rows[key].queued);
  if (pending && now >= Schedule.minutes(BY_ID.get(3).timedStart)) {
    const paused = chain.stopped.length > 0;
    const name = paused ? chain.stopped[0] : pending;
    const row = chain.rows[name];
    const entry = direct ? chain.direct : row.entry;
    const margin = row.deadline - entry;
    panel.hidden = false;
    panel.dataset.level = chain.urgent || margin < 5 ? "urgent" : "soon";
    setText("leave-target", (direct ? "Đi thẳng · " : "Sắp tới · ") + QUEUE_NAMES[name]);
    setText("leave-goal", paused ? "Tạm dừng" : "Còn " + (row.deadline - now) + "′ để vào");
    setText("leave-time", "Hạn vào " + Schedule.clock(row.deadline));
    setText("leave-origin", paused ? "Giữ QR" : chain.urgent ? "Sắp hết giờ" : "Express");
    setText("leave-walk", paused ? "Hỏi nhân viên ở cổng Express" : (direct ? "Bỏ Yoshi" : "Nếu chờ lâu") + " · Vào " + Schedule.clock(entry));
    setText("leave-advice", paused ? "" : margin < 0 ? "Trễ " + -margin + "′" : "Dư " + margin + "′");
    return;
  }
  const anchors = visits.flatMap(visit => {
    if (!isPending(visit) || state.arrived[visit.key]) return [];
    if (visit.event === "parade" || visit.event === "christmas") {
      return now < visit.eventStart ? [{ visit, target: visit.eventStart - 15, event: true }] : [];
    }
    if (!["3", "8"].includes(visit.key) || now > Schedule.minutes(visit.timedEnd)) return [];
    if (visit.key === "3" && (!pending || pending === "mine")) return [];
    if (visit.key === "8" && state.playedRides.includes("blast")) return [];
    return [{ visit, target: visit.key === "3" ? nintendoTarget() : Schedule.minutes(visit.timedStart) }];
  }).sort((a, b) => a.target - b.target);
  panel.hidden = !anchors.length;
  if (!anchors.length) return;
  const { visit, target, event } = anchors[0];
  const origin = departureOrigin(now, entered, visit.key);
  const { walk, meters, leave, remaining, buffer, level } = Schedule.leaveBy(origin, visit, target, now, factor);
  const here = origin.key === visit.key || (origin.fromGPS && meters <= 25);
  const place = origin.fromGPS ? "vị trí GPS" : (origin.number ? "#" + origin.number + " " : "") + origin.shortName;
  panel.dataset.level = here ? "safe" : level;
  const goal = event ? "Giữ chỗ " + Schedule.clock(target) : "Mở " + visit.timedStart;
  const name = visit.event === "christmas" ? "Giáng sinh" : visit.shortName;
  const action = here ? "Đang ở gần" : remaining < 0 ? "Trễ " + -remaining + "′" : level === "urgent" ? "Rời ngay"
    : level === "soon" ? "Gom đồ, ghé WC" : "Còn " + remaining + "′ chơi tiếp";
  setText("leave-target", preview ? "Dự kiến · " + name : name + " · " + goal);
  setText("leave-goal", preview ? goal : action);
  setText("leave-time", here ? (event ? "Tìm chỗ xem" : "Chuẩn bị QR") : remaining < 0 ? "Rời ngay" : "Rời trước " + Schedule.clock(leave));
  setText("leave-origin", here ? visit.shortName : "Từ " + place);
  setText("leave-walk", here ? (origin.fromGPS ? "Theo GPS" : "Theo lịch") :
    "Đi " + walk + "′ (" + DISTANCE_FORMAT.format(meters) + " m) + đệm " + buffer + "′");
  setText("leave-advice", (event ? "Tới " : "Tới cổng ") + Schedule.clock(target));
}

function canRecordQueue(key, inNintendo) {
  return Boolean(state.arrived["3"] || (key === "mine" && state.arrived["4"]) || inNintendo);
}

function queueToggle(key, { entered, now, preview, inNintendo }) {
  const recorded = entered[key] != null;
  if (!recorded && !canRecordQueue(key, inNintendo)) return null;
  const toggle = element("label", "queue-toggle");
  const input = element("input", "");
  input.type = "checkbox";
  input.dataset.queueRide = key;
  input.checked = recorded;
  input.addEventListener("change", () => {
    // Rehearsal uses the same clock as the itinerary. On the trip, sample JST at the tap.
    if (input.checked) state.queuedAt[key] = { time: Schedule.clock(preview ? now : clockMinute()), day: queueDay() };
    else delete state.queuedAt[key];
    saveState();
    refreshTripAdvice();
    updateExpress(Date.now());
  });
  toggle.append(input, "Đã vào hàng " + QUEUE_NAMES[key]);
  if (recorded) toggle.append(element("time", "", Schedule.clock(entered[key])));
  return toggle;
}

function renderDetailQueues(context) {
  const panel = $("detail-queues");
  const keys = detail?.key === "3" ? Schedule.NINTENDO_KEYS : detail?.key === "4" ? ["mine"] : [];
  const available = keys.filter(key => !context.omitted.includes(key) && !state.playedRides.includes(key));
  panel.hidden = !available.length;
  if (panel.hidden) return;
  const focus = panel.contains(document.activeElement) && document.activeElement.dataset.queueRide;
  const toggles = available.map(key => queueToggle(key, context)).filter(Boolean);
  panel.replaceChildren(...(toggles.length ? toggles
    : [element("p", "data-source", "Bấm Đã tới để ghi giờ vào hàng khi GPS yếu hoặc đang tắt.")]));
  if (focus) panel.querySelector('[data-queue-ride="' + focus + '"]')?.focus({ preventScroll: true });
}

function queueStep(key, row, context, stopped, blocked) {
  const step = element("div", "queue-step");
  const label = row.margin < 0 ? "Trễ " + -row.margin + "′" : "Dư " + row.margin + "′";
  step.dataset.level = stopped || blocked ? "paused" : row.margin < 5 ? "urgent" : row.margin < 15 ? "soon" : "safe";
  step.append(element("strong", "", QUEUE_NAMES[key]), element("b", "", stopped ? "Tạm dừng" : blocked ? "Chờ cập nhật" : label));
  const timing = (row.queued ? "Đã vào " : "Vào ") + Schedule.clock(row.entry) + " · Xong " + Schedule.clock(row.finish);
  step.append(element("span", "", "Hạn " + Schedule.clock(row.deadline)
    + (stopped || blocked ? "" : " · " + timing)));
  const toggle = queueToggle(key, context);
  if (toggle) step.append(toggle);
  return step;
}

function renderChain(chain, context, saved) {
  const { now, preview } = context;
  const { rows, cutoff, stopped, urgent, earlyWarning, direct } = chain;
  const paused = stopped.length > 0;
  const pausedText = stopped.map(key => QUEUE_NAMES[key]).join(", ") + " tạm dừng. " + DOWN_ADVICE;
  const notice = paused ? (saved ? "Bản đã lưu · " : "") + pausedText
    : earlyWarning && cutoff != null ? "Sáng rất đông. Canh mốc " + Schedule.clock(cutoff) + " để quyết định có chơi Yoshi." : "";
  optionalText("nintendo-notice", notice);
  queueAlert = null;
  if (urgent && !preview) {
    const visit = visits.find(v => v.key === (urgent === "mine" ? "4" : "3"));
    const message = QUEUE_NAMES[urgent] + " · Sắp hết vé " + Schedule.clock(rows[urgent].deadline)
      + (paused ? " · Giữ QR, hỏi nhân viên" : " · Chưa ghi vào hàng");
    queueAlert = { visit, key: urgent, message };
  }
  for (const id of [3, 4]) {
    const box = $("chain-" + id);
    if (!box) continue;
    const keys = Schedule.EXPRESS_RIDES[id].filter(key => rows[key]);
    box.hidden = !keys.length;
    if (!keys.length) {
      box.replaceChildren();
      continue;
    }
    const source = saved ? " · Đã lưu" : chain.fallback ? " · Có dùng mẫu" : "";
    const title = id === 3 ? "Nếu chờ lâu · Qua cổng " + chain.areaScanBuffer + "′"
      : (cutoff != null ? "Nếu chơi cả Yoshi · " : "") + "Nên vào trước " + Schedule.clock(chain.safeMine);
    const content = [element("div", "queue-heading", title + source)];
    for (const key of keys) {
      const blocked = stopped.some(ride => Schedule.NINTENDO_KEYS.indexOf(ride) < Schedule.NINTENDO_KEYS.indexOf(key));
      content.push(queueStep(key, rows[key], context, stopped.includes(key), blocked));
    }
    if (paused) content.push(element("p", "chain-note", pausedText));
    else if (cutoff != null && id === 3) {
      const past = now > cutoff;
      const advice = (past ? "Đã qua " : "Nếu xong Mario sau ") + Schedule.clock(cutoff)
        + (past ? ". Bỏ Yoshi, đi thẳng Mine Cart." : ", bỏ Yoshi và đi thẳng Mine Cart.");
      content.push(element("p", "chain-note", advice));
    } else if (cutoff != null && id === 4 && rows.mine.entry > chain.safeMine) {
      content.push(element("p", "chain-note", direct > rows.mine.deadline
        ? "Đi thẳng vẫn có thể trễ. Hỏi nhân viên ở cổng Express."
        : "Đi thẳng từ Mario · Dự kiến vào " + Schedule.clock(direct)));
    }
    const focusKey = box.contains(document.activeElement) && document.activeElement.dataset.queueRide;
    box.replaceChildren(...content);
    if (focusKey) box.querySelector('[data-queue-ride="' + focusKey + '"]')?.focus({ preventScroll: true });
  }
}

function refreshTripAdvice() {
  if (!visits.length) return;
  const preview = !state.simulatedTime && !useCurrentQuickTime && Live.jstDate() < TRIP_DATE;
  const now = preview ? Math.max(progressMinute(), ...Object.values(state.arrived).map(Schedule.minutes)) : clockMinute();
  const entered = {};
  const waits = {}, down = [], omitted = [];
  const day = queueDay();
  for (const key of Schedule.NINTENDO_KEYS) {
    const visit = visits.find(item => item.key === (key === "mine" ? "4" : "3"));
    if (!visit || isDone(visit) || isSkipped(visit) || state.passed[visit.key] || !visit.activities.includes(key)
        || visit.deferred?.includes(key)) omitted.push(key);
    const record = state.queuedAt[key];
    if (record?.day === day && (preview || Schedule.minutes(record.time) <= now)) entered[key] = Schedule.minutes(record.time);
    const live = Live.wait(ATTRACTIONS[key]);
    waits[key] = live.minutes;
    if (live.status === "DOWN") down.push(key);
  }
  const gps = adviceGps();
  const context = { now, preview, entered, omitted, inNintendo: Boolean(gps && Walkways.inNintendo(gps)) };
  renderDetailQueues(context);
  const origin = departureOrigin(now, entered, "3");
  const factor = walkFactor();
  const toMine = now > Schedule.minutes(BY_ID.get(3).timedEnd) || entered.yoshi || entered.mine
    || state.playedRides.includes("yoshi") || omitted.includes("yoshi");
  const walk = Walkways.minutes(origin, BY_ID.get(toMine ? 4 : 3), factor);
  const walkToMine = toMine ? walk : Walkways.minutes(origin, BY_ID.get(4), factor);
  const chain = Schedule.nintendoSequence({ now, walk, walkToMine, waits, entered, played: state.playedRides, down, omitted });
  departureCard(now, preview, chain, factor, entered);
  renderChain(chain, context, !Live.isFresh() && Boolean(Live.fetchedAt()));
}

function nearbyOrigin(coords = gpsPosition) {
  const gps = gpsOrigin(coords);
  return gps ? { ...gps, name: "vị trí của tôi", restrictedArea: Walkways.inNintendo(gps) ? "nintendo" : "" }
    : fallbackOrigin();
}

function accessibleAmenity(place, origin) {
  return !place.restrictedArea || place.restrictedArea === origin.restrictedArea;
}

function nearbyPlaces(kind, origin, { limit = 3, preferMeal = false } = {}) {
  const crowded = walkFactor();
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
  const snapshot = JSON.stringify([origin.name, state.insertedStops, ...matches.map(items => items.map(item => [item.place.id, item.minutes]))]);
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
      if (place.menuUrl) {
        const menu = element("a", "menu-link", "Xem menu USJ (cần mạng)");
        menu.href = place.menuUrl;
        menu.target = "_blank";
        menu.rel = "noopener";
        info.append(element("span", "nearby-note", place.dishes.join(" · ")), menu);
      }
      const button = element("button", "button", "Dẫn đường");
      button.type = "button";
      button.setAttribute("aria-label", "Dẫn đường tới " + place.name);
      button.addEventListener("click", () => startGuidance(place));
      const actions = element("div", "nearby-actions");
      actions.append(button);
      if (place.kind === "food") {
        const added = state.insertedStops.some(item => item.key === "extra:" + place.id);
        const insert = routeAction(added ? "Đã thêm vào lịch" : "+ Thêm vào lịch", () => addMeal(place));
        insert.setAttribute("aria-label", added ? "Đã thêm " + place.name + " vào lịch" : "Thêm " + place.name + " vào lịch");
        insert.disabled = added;
        actions.append(insert);
      }
      row.append(info, actions);
      return row;
    }));
  });
}

function renderDetailNearby() {
  const list = $("detail-nearby");
  list.replaceChildren();
  for (const [kind, label] of [["wc", "WC gần nhất"], ["food", state.plan === "B" ? "Quán ăn gần đây" : "Quán ăn gần nhất"]]) {
    const hollywoodWC = kind === "wc" && detail.id === 10;
    const places = nearbyPlaces(kind, detail, { limit: hollywoodWC ? AMENITIES.length : 1 });
    const result = hollywoodWC ? places.find(item => item.place.area === "Hollywood") ?? places[0] : places[0];
    if (!result) continue;
    const { place, minutes } = result;
    const button = element("button", "button detail-nearby-link");
    button.type = "button";
    button.append(element("small", "", hollywoodWC ? "WC khu Hollywood" : label),
      element("strong", "", place.name + " · " + walkingLabel(minutes)));
    button.addEventListener("click", () => startGuidance(place));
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
    marker.on("click", () => openAmenity(place));
    marker.getElement().addEventListener("keydown", event => {
      if (event.key !== " ") return;
      event.preventDefault();
      marker.fire("click");
    });
  }
}

function openAmenity(place) {
  amenityDestination = place;
  const locked = !accessibleAmenity(place, nearbyOrigin());
  setText("amenity-title", place.name);
  setText("amenity-summary", place.area + (locked ? " · " + NINTENDO_LOCKED : " · " + place.note));
  $("amenity-insert").hidden = place.kind !== "food" || locked || state.insertedStops.some(item => item.key === "extra:" + place.id);
  $("amenity-dialog").showModal();
}

function startGuidance(place) {
  if (!place) return;
  if ($("gap-dialog").open) $("gap-dialog").close();
  if ($("nearby-dialog").open) $("nearby-dialog").close();
  if ($("stop-dialog").open) $("stop-dialog").close();
  if ($("amenity-dialog").open) $("amenity-dialog").close();
  userHasPanned = false;
  guidance = { place, fix: null, locating: false, error: "", nearReadings: 0, arrived: false, lastReading: null };
  showView("map");
  if (!place.kind) chooseMapFilter("itinerary");
  renderGuidance();
  requestAnimationFrame(() => {
    if (currentView !== "map" || guidance?.place !== place) return;
    refreshMapSize(true);
    if (matchMedia("(max-width: 780px)").matches) scrollBelowTabs($("map-view"));
    $("map-directions").focus({ preventScroll: true });
  });
}

function outsideParkMessage(coords) {
  const point = gpsLocation(coords);
  if (!point || Walkways.inPark(point)) return "";
  const km = Walkways.distance(point, BY_ID.get(1)) / 1000;
  return "Đang ở ngoài công viên USJ (cách khoảng " + DISTANCE_FORMAT.format(Math.max(.01, Math.round(km * 100) / 100))
    + " km tới cổng).";
}

function guidancePath(origin, place) {
  const start = [origin.lat, origin.lng];
  const path = Walkways.path(origin, place);
  const meters = Walkways.pathMeters(origin, place);
  const points = origin.fromGPS ? [start, ...path.points] : path.points;
  const names = path.nodes.map(node => WALKWAY_LANDMARKS[node]).filter(Boolean);
  const stops = [origin.name, ...names, place.shortName ?? place.name];
  const landmarks = stops.filter((name, index) => name !== stops[index - 1]).join(" → ");
  return { points, meters, landmarks };
}

function guideMarker(place, label, destination = false) {
  const tag = element("span", "guidance-map-label" + (destination ? " destination" : ""), label);
  const pin = pins.get(place.key)?.marker;
  const offset = pin ? 22 - pin.options.icon.options.iconAnchor[0] : 0;
  const icon = leaflet.divIcon({ html: tag, className: "guidance-marker", iconSize: [1, 1], iconAnchor: [-offset, destination ? 62 : -43] });
  leaflet.marker([place.lat, place.lng], { icon, keyboard: false, interactive: false, zIndexOffset: 600 })
    .addTo(guidanceMarkers);
}

function renderGuidance(reframe = false) {
  $("map-directions").hidden = !guidance;
  $("map-view").classList.toggle("is-guiding", Boolean(guidance));
  route?.setStyle({ opacity: guidance ? .19 : .98 });
  routeCasing?.setStyle({ opacity: guidance ? .25 : .96 });
  guidanceMarkers?.clearLayers();
  if (!guidance) {
    guidanceLine?.setLatLngs([]);
    return;
  }
  const { place, fix, arrived, locating, error } = guidance;
  const coords = gpsPosition ?? fix;
  const gps = gpsOrigin(coords);
  const origin = nearbyOrigin(coords);
  const outside = outsideParkMessage(coords);
  const restricted = place.kind && !accessibleAmenity(place, origin);
  const sameStop = !gps && place.key && origin.key === place.key;
  const gate = sameStop && place.key === "1" && !state.done.includes("1");
  const path = !restricted && !sameStop && !arrived ? guidancePath(origin, place) : null;
  const canWalk = path && path.meters >= 1;
  const minutes = canWalk ? Walkways.walkingMinutes(path.meters, walkFactor()) : 0;
  const status = arrived ? "Đã tới nơi" : gate ? "Mở Google Maps để đi tới cổng USJ từ vị trí hiện tại."
    : sameStop ? "Bạn đang ở đây" : restricted ? NINTENDO_LOCKED : !canWalk ? "Đích ở ngay điểm xuất phát." : "";
  setText("map-destination", place.name);
  optionalText("map-walk-origin", gps ? "Từ vị trí của tôi (GPS)"
    : "Từ " + (origin.number ? "#" + origin.number + " " : "") + origin.name + " · Xem trước từ điểm trong lịch");
  optionalText("map-walk-metrics", canWalk ? walkingLabel(minutes) + " đi bộ · "
    + DISTANCE_FORMAT.format(Math.round(path.meters)) + " m" : "");
  optionalText("map-walk-landmarks", canWalk ? path.landmarks : "");
  optionalText("map-guidance-status", status);
  const notice = outside || (coords && !gps ? (coords.accuracy > 100
    ? "GPS sai số ±" + Math.ceil(coords.accuracy) + " m. Đang dùng điểm trong lịch."
    : "Chưa bắt được lối đi từ GPS. Đang dùng điểm trong lịch.") : "");
  optionalText("map-guidance-gps", error || notice || gpsError || (locating || gpsStatus === "waiting" ? "Đang lấy vị trí GPS…" : ""));
  $("guidance-gps-once").hidden = gpsTracking();
  $("guidance-gps-once").disabled = locating;
  setText("guidance-gps-label", locating ? "Đang lấy vị trí…" : "Cập nhật từ GPS");
  optionalText("map-menu-dishes", place.dishes?.join(" · ") ?? "");
  $("map-menu-link").hidden = !place.menuUrl;
  if (place.menuUrl) $("map-menu-link").href = place.menuUrl;
  const dest = outside ? BY_ID.get(1) : place;
  setText("map-google-directions", outside || gate ? "Google Maps tới cổng USJ" : "Google Maps");
  $("map-google-directions").href = "https://www.google.com/maps/dir/?api=1&destination="
    + encodeURIComponent(dest.lat + "," + dest.lng) + "&travelmode=walking";
  if (!map || !guidanceLine) return;
  guidanceLine.setLatLngs(canWalk ? path.points : []);
  if (canWalk) guideMarker(origin, "Xuất phát");
  guideMarker(place, "Đích đến", true);
  if (reframe && currentView === "map" && $("map").clientWidth) {
    const mobile = matchMedia("(max-width: 780px)").matches;
    map.fitBounds(canWalk ? path.points : [[place.lat, place.lng]], {
      paddingTopLeft: [45, 84], paddingBottomRight: [mobile ? 56 : 58, mobile ? 82 : 72],
      maxZoom: 17, animate: false
    });
    refreshAmenities();
  }
}

function updateUserLocation() {
  if (!map) return;
  const L = leaflet;
  if (gpsPosition && Walkways.inPark(gpsLocation(gpsPosition))) {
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

function gpsTracking() {
  return watchId !== null || gpsStatus === "waiting";
}

function renderGps() {
  const watching = gpsTracking();
  const outside = outsideParkMessage(gpsPosition);
  $("gps-toggle").setAttribute("aria-pressed", watching);
  $("gps-toggle").querySelector("span").textContent = watching ? "Tắt GPS" : "Bật GPS";
  $("recenter").disabled = !gpsPosition || Boolean(outside);
  let message = gpsError;
  let barLabel = gpsStatus === "off" ? "OFF" : gpsStatus === "error" ? "ERR" : "Đang dò";
  if (gpsPosition) {
    const { latitude, longitude, accuracy } = gpsPosition;
    $("bar-gps").title = latitude.toFixed(4) + ", " + longitude.toFixed(4);
    barLabel = "±" + Math.ceil(accuracy) + " m";
    message = outside || (accuracy > 100
      ? "Tín hiệu GPS yếu (±" + Math.ceil(accuracy) + " m). Ra chỗ thoáng để định vị tốt hơn."
      : "GPS đang bật · Sai số ±" + Math.ceil(accuracy) + " m.");
  } else if (gpsStatus === "waiting") {
    message = "Đang tìm vị trí GPS…";
  }
  if (!gpsPosition) $("bar-gps").removeAttribute("title");
  setText("bar-gps", "GPS " + (barLabel === "OFF" ? "tắt" : barLabel === "ERR" ? "lỗi" : barLabel));
  $("gps-message").dataset.error = String(Boolean(outside) || gpsStatus === "error" || gpsPosition?.accuracy > 100);
  optionalText("gps-message", message);
  updateUserLocation();
  refreshTripAdvice();
  updateWalkingEstimate();
  renderNearby();
  refreshMap();
  if (!map) renderGuidance();
}

function gpsFailure(error) {
  const messages = {
    1: "Chưa được cấp quyền GPS. Cho phép định vị trong cài đặt trang rồi thử lại.",
    2: "Chưa xác định được vị trí. Thử ra chỗ thoáng hoặc gần cửa sổ.",
    3: "GPS mất quá lâu để bắt tín hiệu. Thử ra chỗ thoáng."
  };
  return messages[error?.code] ?? "Không thể đọc vị trí GPS.";
}

function clearGuidanceFix() {
  if (!guidance) return;
  Object.assign(guidance, { fix: null, locating: false, error: "", nearReadings: 0, arrived: false, lastReading: null });
}

function updateGuidanceArrival({ coords, timestamp }) {
  if (!guidance || (timestamp != null && timestamp === guidance.lastReading)) return;
  guidance.lastReading = timestamp;
  if (!gpsOrigin(coords)) {
    guidance.nearReadings = 0;
    guidance.arrived = false;
    return;
  }
  const near = Walkways.distance(gpsLocation(coords), guidance.place) <= 25;
  const count = guidance.nearReadings;
  guidance.nearReadings = near ? Math.min(2, Math.max(0, count) + 1) : Math.max(-2, Math.min(0, count) - 1);
  if (guidance.nearReadings === 2) guidance.arrived = true;
  if (guidance.nearReadings === -2) guidance.arrived = false;
}

function readGuidanceGps() {
  if (!guidance || guidance.locating || gpsTracking()) return;
  const current = guidance;
  if (!window.isSecureContext || !navigator.geolocation) {
    current.error = "Thiết bị cần hỗ trợ định vị và mở app qua HTTPS để dùng GPS.";
    renderGuidance();
    return;
  }
  const session = gpsSession;
  const finish = (coords, error = "") => {
    if (guidance !== current || session !== gpsSession) return;
    current.locating = false;
    current.fix = coords;
    current.fixAt = Date.now();
    current.error = error;
    refreshTripAdvice();
    renderGuidance(true);
  };
  current.locating = true;
  current.error = "";
  renderGuidance();
  try {
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (![coords.latitude, coords.longitude, coords.accuracy].every(Number.isFinite)) finish(null, gpsFailure());
      else finish(coords);
    }, error => finish(null, gpsFailure(error)), { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
  } catch (error) {
    finish(null, gpsFailure(error));
  }
}

function clearGpsWatch() {
  gpsSession += 1;
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  gpsPosition = null;
  clearGuidanceFix();
}

function toggleGps() {
  if (gpsTracking()) {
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
  clearGuidanceFix();
  const session = ++gpsSession;
  gpsStatus = "waiting";
  gpsError = "";
  renderGps();
  try {
    const id = navigator.geolocation.watchPosition(
      position => {
        if (session !== gpsSession) return;
        const { coords } = position;
        if (![coords.latitude, coords.longitude, coords.accuracy].every(Number.isFinite)) return;
        const hadRoute = Boolean(gpsOrigin());
        gpsPosition = coords;
        gpsStatus = "active";
        gpsError = "";
        updateGuidanceArrival(position);
        renderGps();
        if (guidance && !hadRoute && gpsOrigin()) renderGuidance(true);
      },
      error => {
        if (session !== gpsSession) return;
        gpsPosition = null;
        clearGuidanceFix();
        if (error.code === 1) clearGpsWatch();
        gpsStatus = "error";
        gpsError = gpsFailure(error);
        renderGps();
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
    if (session === gpsSession) watchId = id;
    else navigator.geolocation.clearWatch(id);
  } catch {
    clearGpsWatch();
    gpsStatus = "error";
    gpsError = "Không thể bắt đầu định vị trên thiết bị này.";
    renderGps();
  }
}

function updateConnection() {
  const online = !Live.offline();
  $("connection").dataset.online = String(online);
  optionalText("connection", online ? (offlineReady ? "Dùng được khi mất mạng" : "") : "Mất kết nối mạng");
  updateTileNotice();
}

function assignTime(key, value) {
  state[key] = validTime(value);
  $(key + "-time").value = key === "evening" ? state.evening : eventTime(key).time;
  if (state.adjustment) updateAdjustedRoute();
  else applyAdjustment(calculate(gateMinute(), 0, "1"));
}

function assignGate(value) {
  const time = validTime(value);
  if (state.arrived["1"]) return recordArrival(BY_ID.get(1), time);
  if (state.gate === time) return renderGate();
  state.gate = time;
  rebuildBaseline();
}

function assignGateOpen(value) {
  state.gateOpen = validTime(value);
  rebuildBaseline();
}

function renderGate() {
  const input = $("gate-arrival");
  if (input !== document.activeElement) input.value = Schedule.clock(gateMinute());
  if ($("gate-open") !== document.activeElement) $("gate-open").value = state.gateOpen;
  optionalText("gate-open-confirm", timeConfirmation(state.gateOpen));
  $("gate-now").disabled = Boolean(state.arrived["1"]);
  $("gate-default").disabled = Boolean(state.arrived["1"]);
  setText("gate-hotel", "Rời khách sạn khoảng " + Schedule.clock(gateMinute() - 30)
    + " · Mở cổng " + Schedule.clock(openingMinute()) + " giờ Nhật");
}

function rebuildBaseline(fromNow = false) {
  baselineDraft = null;
  state.baselineSchedule = makeBaseline();
  liveProposal = null;
  liveNotice = "";
  liveUndo = null;
  changedVisits = new Set();
  const latest = completedAnchor(originalRoute());
  const clock = fromNow && (state.simulatedTime || Live.jstDate() === TRIP_DATE) ? clockMinute() : 0;
  state.adjustment = null;
  if (clock > gateMinute() || latest || state.insertedStops.length || state.skipped.length || state.skipOllivanders
      || state.pickedRides.length || state.unpickedRides.length) {
    const start = Math.max(clock, Schedule.minutes(state.finished[latest?.key]?.time) || gateMinute());
    applyAdjustment(calculate(start, 0, latest?.key ?? "1"));
  } else {
    saveState();
    renderRoute();
  }
  liveSnapshot = liveInputs();
}

function selectPlan(plan) {
  if (state.plan === plan) return;
  state.plan = plan;
  state.rescueRestore = null;
  state.passed = {};
  state.deferredRides = [];
  state.adjustment = null;
  state.baselineSchedule = null;
  visits = [];
  nextStop = null;
  rebuildBaseline(true);
}

function undoCompletion() {
  if (!detail) return;
  for (const [key, by] of Object.entries(state.passed)) {
    if (key === detail.key || by === detail.key) delete state.passed[key];
  }
  state.done = state.done.filter(key => key !== detail.key);
  delete state.finished[detail.key];
  $("complete-form").hidden = true;
  updateAdjustedRoute();
}

function completeAction() {
  if (!detail) return;
  if (state.passed[detail.key]) {
    delete state.passed[detail.key];
    updateAdjustedRoute();
  } else if (isDone(detail) && !state.finished[detail.key]) undoCompletion();
  else openRecordForm(false);
}

function expectedRecordTime(visit, arrival) {
  if (arrival) {
    const expected = expectedArrival(visit);
    const finished = state.finished[visit.key]?.time;
    return finished && finished < expected ? finished : expected;
  }
  const expected = expectedCompletion(visit);
  const reached = state.arrived[visit.key];
  return reached && reached > expected ? reached : expected;
}

function openRecordForm(arrival) {
  if (!detail) return;
  recordingArrival = arrival;
  const activity = ATTRACTIONS[Schedule.EXPRESS_SOURCE[detail.id]];
  const finished = state.finished[detail.key];
  const clock = quickClock();
  const saved = arrival ? state.arrived[detail.key] : finished?.time;
  const planned = expectedRecordTime(detail, arrival)
    || (arrival ? detail.timedStart : detail.timedEnd)
    || detail.time.split("–")[arrival ? 0 : 1];
  const defaultTime = arrival && finished ? planned : clock.time || planned;
  const currentTime = Live.jstTime(Date.now());
  fillCompleteTime(saved || defaultTime || currentTime);
  setText("record-time-label", arrival ? "Giờ tới (giờ Nhật)" : "Giờ hoàn thành (giờ Nhật)");
  setText("save-completion", arrival ? "Lưu giờ tới" : "Lưu và tính lại");
  $("clear-arrival").hidden = !arrival || !saved;
  $("complete-passed").closest("label").hidden = arrival || Boolean(finished);
  $("complete-passed").checked = true;
  $("complete-wait").value = arrival ? "" : finished?.wait ?? "";
  $("express-wait-field").hidden = arrival || !activity;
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
  const message = recordTimeError(detail.key, time, recordingArrival);
  if (message) {
    input.setCustomValidity(message);
    input.reportValidity();
    return;
  }
  if (recordingArrival) {
    $("complete-form").hidden = true;
    recordArrival(detail, time);
    $("edit-arrival").focus({ preventScroll: true });
  } else if (recordCompletion(detail, time, $("complete-wait").valueAsNumber,
    !state.finished[detail.key] && $("complete-passed").checked)) $("stop-dialog").close();
}

function recordTimeError(key, time, arrival) {
  if (!validTime(time)) return "Nhập giờ 24 tiếng, ví dụ 11:00 hoặc 1100.";
  if (arrival && state.finished[key]?.time < time) return "Giờ tới phải bằng hoặc trước giờ xong (" + state.finished[key].time + ").";
  if (!arrival && state.arrived[key] > time) return "Giờ xong phải bằng hoặc sau giờ tới (" + state.arrived[key] + ").";
  return "";
}

function recordArrival(visit, time) {
  const key = visit.key ?? String(visit.id);
  const message = recordTimeError(key, time, true);
  if (message) {
    toast(message);
    return false;
  }
  if (state.arrived[key] === time) return true;
  state.arrived[key] = time;
  saveArrivalChange(key);
  toast("Đã ghi giờ tới " + (visit.shortName ?? visit.name) + " lúc " + time + ".");
  return true;
}

function saveArrivalChange(key) {
  if (key === "1") rebuildBaseline();
  else {
    saveState();
    renderRoute();
  }
}

function recordCompletion(visit, time, wait, markPassed = true) {
  const message = recordTimeError(visit.key, time, false);
  if (message) {
    toast(message);
    return false;
  }
  const minute = Schedule.minutes(time);
  const eligible = visits.filter(other => other.key !== visit.key && !isDone(other)
    && !isSkipped(other) && !state.passed[other.key] && !state.arrived[other.key]);
  const oldFinish = Schedule.minutes(state.finished[visit.key]?.time);
  const passed = eligible.filter(other => (markPassed || other.timedEnd) && missedReason(other, minute)
    && (!other.timedEnd || !(oldFinish > Schedule.minutes(other.timedEnd))));
  const windows = eligible.filter(other => other.timedEnd && (passed.includes(other) || (markPassed && other.number < visit.number
    && minute >= Schedule.minutes(other.timedStart) && minute <= Schedule.minutes(other.timedEnd))));
  if (windows.length) {
    const openWindows = windows.filter(other => !passed.includes(other));
    pendingCompletion = { visit, time, wait, passed, openWindows };
    askExpress(openWindows.length ? "Có thể giữ vé còn hạn khi lưu giờ xong " + time + "."
      : "Tại giờ xong " + time + ", các khung vé sau đã qua. Ghi đã lỡ các vé này?",
    windows.map(other => (passed.includes(other) ? "Ghi đã lỡ vé " : "Bỏ qua khung Express ")
      + other.shortName + " " + ticketWindow(other) + "?"),
    openWindows.length ? "Lưu và giữ vé còn hạn" : "Lưu và ghi đã lỡ vé", Boolean(openWindows.length));
    return false;
  }
  commitCompletion(visit, time, wait, passed);
  return true;
}

function askExpress(note, windows, label, canSkip = false) {
  const dialog = $("confirm-express-dialog");
  setText("confirm-express-note", note);
  $("confirm-express-windows").replaceChildren(...windows.map(text => element("li", "", text)));
  setText("confirm-express-keep", label);
  $("confirm-express-skip").hidden = !canSkip;
  dialog.returnValue = "cancel";
  dialog.showModal();
}

function commitCompletion(visit, time, wait, passed, skipped = []) {
  for (const other of passed) state.passed[other.key] = visit.key;
  state.skipped = [...new Set([...state.skipped.filter(key => key !== visit.key), ...skipped.map(other => other.key)])];
  delete state.passed[visit.key];
  const activity = ATTRACTIONS[Schedule.EXPRESS_SOURCE[visit.id]];
  state.finished[visit.key] = {
    time, wait: activity && Number.isInteger(wait) && wait >= 0 && wait <= 240 ? wait : null,
    standby: activity ? state.finished[visit.key]?.standby ?? Live.wait(activity).minutes : null
  };
  if (!state.done.includes(visit.key)) {
    state.done.push(visit.key);
    const activities = (visit.activities ?? []).filter(key => trackableRide(key) && !visit.deferred?.includes(key)
      && !(key === "ollivanders" && state.skipOllivanders));
    state.playedRides = [...new Set([...state.playedRides, ...activities])];
  }
  const latest = latestCompletion(visits, 1439) ?? visit;
  applyAdjustment(calculate(Schedule.minutes(state.finished[latest.key]?.time ?? time), 0, latest.key));
  toast("Đã lưu giờ xong và tính lại lịch." + (passed.length ? " Đã qua " + passed.length + " chặng hết giờ." : ""));
}

function toggleSkip() {
  if (!detail) return;
  if (!isSkipped(detail) && Schedule.EXPRESS_RIDES[detail.id]) {
    pendingSkip = detail.key;
    const dialog = $("skip-express-dialog");
    const window = ticketWindow(detail);
    setText("skip-express-title", "Bỏ qua " + (window ? "khung " : "vé ") + "Express " + detail.shortName + (window ? " " + window : "") + "?");
    dialog.returnValue = "cancel";
    dialog.showModal();
    return;
  }
  applySkip(detail.key);
}

function applySkip(key) {
  const restore = state.skipped.includes(key);
  delete state.passed[key];
  state.skipped = state.skipped.filter(item => item !== key);
  if (!restore) state.skipped.push(key);
  const time = Live.jstDate() === TRIP_DATE || state.simulatedTime ? clockMinute() : gateMinute();
  if (state.adjustment) updateAdjustedRoute();
  else applyAdjustment(calculate(time));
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
  if (state.skipOllivanders) state.playedRides = state.playedRides.filter(key => key !== "ollivanders");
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
  userHasPanned = Boolean(guidance);
  fitRouteBounds();
}

function fitRouteBounds() {
  if (!map || !$("map").clientWidth || !$("map").clientHeight) return;
  const points = visits.map(visit => [visit.lat, visit.lng]);
  if (points.length) {
    const bounds = leaflet.latLngBounds(OFFLINE_MAP_BOUNDS);
    const clamped = points.map(([lat, lng]) => [Math.max(bounds.getSouth(), Math.min(bounds.getNorth(), lat)),
      Math.max(bounds.getWest(), Math.min(bounds.getEast(), lng))]);
    map.fitBounds(clamped, { paddingTopLeft: [24, 38], paddingBottomRight: [27, 34], maxZoom: 17, animate: false });
    refreshPinNames();
  }
}

function fillCompleteTime(time) {
  $("complete-time").value = time;
  optionalText("complete-time-confirm", timeConfirmation(enteredTime($("complete-time"))));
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
  state.rescueRestore = null;
  baselineDraft = null;
  if (state.baselineSchedule?.model !== SCHEDULE_MODEL) state.baselineSchedule = makeBaseline();
  liveProposal = null;
  liveNotice = "";
  liveUndo = null;
  changedVisits.clear();
  pendingImport = null;
  refreshLegacyAdjustment();
  saveState();
  renderRoute();
  toast("Đã mở lịch từ link.");
}

function refreshLegacyAdjustment() {
  const previous = state.adjustment;
  if (!previous || previous.model === SCHEDULE_MODEL) return false;
  const order = previous.rows.map(row => row.key);
  state.adjustment = calculate(previous.start, previous.rest, previous.fromKey, previous.rescue, { order, keepOrder: Boolean(order.length) });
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
    const changed = state.done.length || Object.keys(state.arrived).length || state.skipped.length || state.adjustment || state.plan === "B" || state.skipOllivanders
      || state.parade || state.christmas || state.evening || state.gate || state.pickedRides.length || state.unpickedRides.length
      || state.playedRides.length;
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
  userHasPanned = false;
  markMapLoading();
  useCurrentQuickTime = false;
  hasAutoScrolledTimeline = false;
  baselineDraft = null;
  liveProposal = null;
  liveNotice = "";
  liveUndo = null;
  changedVisits.clear();
  state = blankState();
  $("advanced-tools").open = false;
  $("quick-times").open = false;
  waitShowAll = false;
  setWaitFilter("route", false);
  visits = [];
  nextStop = null;
  saveState();
  $("reset-dialog").close();
  renderGps();
  renderRoute();
  chooseMapFilter("itinerary");
  requestAnimationFrame(() => refreshMapSize(true, true));
  liveSnapshot = liveInputs();
  toast("Đã đặt lại lịch trình.");
}

function bindEvents() {
  for (const view of VIEWS) $("tab-" + view).addEventListener("click", () => showView(view, true));
  $("confirm-express-dialog").addEventListener("close", event => {
    const record = pendingCompletion;
    const rescue = pendingRescue;
    pendingCompletion = null;
    pendingRescue = null;
    if (rescue && event.target.returnValue === "keep") applyRescue(rescue);
    if (!record || event.target.returnValue === "cancel") return;
    const skipped = event.target.returnValue === "skip" ? record.openWindows : [];
    commitCompletion(record.visit, record.time, record.wait, record.passed, skipped);
    if ($("stop-dialog").open) $("stop-dialog").close();
  });
  $("skip-express-dialog").addEventListener("close", event => {
    const key = pendingSkip;
    pendingSkip = "";
    if (key && event.target.returnValue === "skip") applySkip(key);
  });
  $("map-to-timeline").addEventListener("click", returnToTimeline);
  $("complete-time").addEventListener("input", event => {
    optionalText("complete-time-confirm", timeConfirmation(enteredTime(event.target)));
  });
  $("next-map").addEventListener("click", () => startGuidance(nextStop));
  $("detail-guide").addEventListener("click", () => startGuidance(detail));
  $("amenity-guide").addEventListener("click", () => startGuidance(amenityDestination));
  $("amenity-insert").addEventListener("click", () => { if (amenityDestination) addMeal(amenityDestination); });
  $("amenity-dialog").addEventListener("close", () => { amenityDestination = null; });
  $("guidance-gps-once").addEventListener("click", readGuidanceGps);
  const search = $("park-search");
  search.addEventListener("input", renderSearch);
  search.addEventListener("focus", renderSearch);
  search.addEventListener("keydown", event => {
    if (event.key === "Escape") $("search-results").hidden = true;
    if (event.key === "Enter" && !$("search-results").hidden) $("search-list").querySelector("button")?.click();
  });
  document.addEventListener("pointerdown", event => {
    if (!event.target.closest(".park-search")) $("search-results").hidden = true;
  });
  $("detail-to-schedule").addEventListener("click", returnToTimeline);
  $("open-wishlist").addEventListener("click", () => {
    renderWishlist();
    $("wishlist-dialog").showModal();
    $("wishlist-dialog").querySelector(".nearby-scroll").scrollTop = 0;
  });
  for (const id of ["close-wishlist", "close-wishlist-dock"]) {
    $(id).addEventListener("click", () => $("wishlist-dialog").close());
  }
  $("wishlist-dialog").addEventListener("change", event => {
    if (event.target.dataset.ride) changeWishlist(event.target.dataset.ride, event.target.checked);
  });
  $("toast-undo").addEventListener("click", () => {
    const action = undoToast;
    if (!action) return;
    const dialog = $("toast").closest("dialog");
    toast(action() ?? "Đã khôi phục điểm đã gỡ.", undefined, dialog);
  });
  document.addEventListener("close", event => {
    if (event.target.contains($("toast"))) document.body.append($("toast"));
  }, true);
  for (const button of document.querySelectorAll("[data-wait-filter]")) {
    button.addEventListener("click", () => setWaitFilter(button.dataset.waitFilter));
  }
  $("wait-all").addEventListener("click", () => { waitShowAll = !waitShowAll; renderWaitChart(); });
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
  document.querySelectorAll("[data-plan]").forEach(button => button.addEventListener("click", () => selectPlan(button.dataset.plan)));
  $("bar-plan-switch").addEventListener("click", event => selectPlan(event.currentTarget.dataset.planTarget));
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
  for (const [id, visit] of [["express-chip", () => expressStop], ["express-alert", () => urgentExpressStop]]) {
    $(id).addEventListener("click", () => {
      const stop = visit();
      if (!stop) return;
      showView("timeline");
      if ($(id).dataset.queue) {
        const row = $("chain-" + stop.key);
        if (!row?.querySelector("[data-queue-ride]")) {
          openDetail(stop, $(id));
          return;
        }
        requestAnimationFrame(() => row?.scrollIntoView({ block: "center" }));
        return;
      }
      openDetail(stop, $(id));
    });
  }
  $("close-detail").addEventListener("click", () => $("stop-dialog").close());
  $("close-detail-dock").addEventListener("click", () => $("stop-dialog").close());
  $("stop-dialog").addEventListener("close", closeDetail);
  bindDetailDismissal();
  $("complete-stop").addEventListener("click", completeAction);
  $("quick-arrive").addEventListener("click", event => {
    if (nextStop && recordArrival(nextStop, event.currentTarget.dataset.time)) $("quick-complete").focus({ preventScroll: true });
  });
  $("quick-complete").addEventListener("click", event => {
    if (nextStop) recordCompletion(nextStop, event.currentTarget.dataset.time);
  });
  $("quick-clock-toggle").addEventListener("click", () => {
    useCurrentQuickTime = !useCurrentQuickTime;
    tick();
  });
  $("detail-quick-arrive").addEventListener("click", event => {
    if (detail && recordArrival(detail, event.currentTarget.dataset.time)) $("detail-quick-complete").focus({ preventScroll: true });
  });
  $("detail-quick-complete").addEventListener("click", event => {
    if (detail && recordCompletion(detail, event.currentTarget.dataset.time)) $("stop-dialog").close();
  });
  $("edit-arrival").addEventListener("click", () => openRecordForm(true));
  $("undo-completion").addEventListener("click", undoCompletion);
  $("clear-arrival").addEventListener("click", () => {
    if (!detail) return;
    delete state.arrived[detail.key];
    $("complete-form").hidden = true;
    saveArrivalChange(detail.key);
    const input = $("edit-arrival");
    (input.hidden ? $("close-detail") : input).focus({ preventScroll: true });
    toast("Đã bỏ mốc giờ tới.");
  });
  $("next-gap").addEventListener("click", event => openGap(event.currentTarget.dataset.visit));
  $("gap-close").addEventListener("click", () => $("gap-dialog").close());
  $("gap-dialog").addEventListener("click", event => {
    if (event.target === $("gap-dialog")) $("gap-dialog").close();
  });
  $("apply-live-proposal").addEventListener("click", confirmLiveProposal);
  $("keep-live-schedule").addEventListener("click", () => {
    liveProposal = null;
    renderLiveProposal();
  });
  $("undo-live-schedule").addEventListener("click", () => {
    if (!liveUndo) return;
    state.deferredRides = liveUndo.deferred;
    applyAdjustment(liveUndo.adjustment);
  });
  $("complete-form").addEventListener("submit", saveCompletion);
  $("complete-time").addEventListener("input", event => event.currentTarget.setCustomValidity(""));
  $("complete-time").addEventListener("blur", event => {
    const time = enteredTime(event.currentTarget);
    if (time) fillCompleteTime(time);
  });
  $("complete-now").addEventListener("click", () => fillCompleteTime(Live.jstTime(Date.now())));
  $("complete-estimate").addEventListener("click", () => {
    if (detail) fillCompleteTime(expectedRecordTime(detail, recordingArrival));
  });
  for (const button of document.querySelectorAll("[data-time-step]")) {
    button.addEventListener("click", () => {
      if (!detail) return;
      const time = enteredTime($("complete-time")) || quickClock().time || expectedRecordTime(detail, recordingArrival);
      const minute = Schedule.minutes(time) + Number(button.dataset.timeStep);
      fillCompleteTime(Schedule.clock(minute));
    });
  }
  $("cancel-completion").addEventListener("click", () => {
    $("complete-form").hidden = true;
    $(recordingArrival ? "edit-arrival" : "complete-stop").focus();
  });
  $("skip-stop").addEventListener("click", toggleSkip);
  const gateInput = $("gate-arrival");
  function saveGateInput() {
    const time = enteredTime(gateInput);
    if (time) {
      assignGate(time);
      gateInput.value = Schedule.clock(gateMinute());
    } else {
      gateInput.setCustomValidity("Nhập giờ 24 tiếng, ví dụ 08:15 hoặc 0815.");
      gateInput.reportValidity();
    }
  }
  $("gate-form").addEventListener("submit", event => {
    event.preventDefault();
    saveGateInput();
  });
  gateInput.addEventListener("input", () => gateInput.setCustomValidity(""));
  gateInput.addEventListener("change", saveGateInput);
  $("gate-now").addEventListener("click", event => {
    recordArrival(BY_ID.get(1), event.currentTarget.dataset.time);
  });
  $("gate-open").addEventListener("change", event => assignGateOpen(event.target.value));
  $("gate-open-now").addEventListener("click", event => {
    const time = event.currentTarget.dataset.time;
    assignGateOpen(time);
    toast("Đã ghi giờ mở cổng " + time + " giờ Nhật.");
  });
  for (const button of document.querySelectorAll("[data-gate-step]")) {
    button.addEventListener("click", () => {
      const time = Schedule.clock(Math.max(0, Math.min(1439, gateMinute() + Number(button.dataset.gateStep))));
      gateInput.value = time;
      gateInput.setCustomValidity("");
      if (assignGate(time) === false) gateInput.value = Schedule.clock(gateMinute());
    });
  }
  $("gate-default").addEventListener("click", () => {
    gateInput.setCustomValidity("");
    assignGate("");
  });
  $("replan").addEventListener("click", () => {
    $("replan-time").value = Schedule.clock(clockMinute());
    $("simulation-toggle").checked = Boolean(state.simulatedTime);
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
  $("replan-now").addEventListener("click", () => {
    $("replan-time").value = Live.jstTime(Date.now());
    $("simulation-toggle").checked = false;
    renderPreview();
  });
  $("replan-origin").addEventListener("change", () => {
    rescueOriginPicked = true;
    renderPreview();
  });
  for (const button of document.querySelectorAll("[data-rest]")) {
    button.addEventListener("click", () => chooseRest(Number(button.dataset.rest)));
  }
  $("replan-form").addEventListener("submit", submitRescue);
  $("restore-baseline").addEventListener("click", restoreBeforeRescue);
  $("ollivanders-cut").addEventListener("click", toggleOllivanders);
  $("detail-ollivanders-cut").addEventListener("click", toggleOllivanders);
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
    if (map && gpsPosition && Walkways.inPark(gpsLocation(gpsPosition))) {
      userHasPanned = true;
      map.setView([gpsPosition.latitude, gpsPosition.longitude], Math.max(map.getZoom(), 17));
    }
  });

  window.addEventListener("online", () => {
    if (!liveBaseVisible) tileLayer?.redraw();
    updateConnection();
  });
  let waitWidth = window.innerWidth;
  window.addEventListener("resize", () => {
    if (waitWidth === window.innerWidth) return;
    waitWidth = window.innerWidth;
    renderWaitPredictions();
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
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  $("install-ios").hidden = !ios || !safari || navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  $("install-ios").addEventListener("click", () => $("install-ios-dialog").showModal());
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
renderWaitScale();
showView("map");
const createInitialBaseline = state.baselineSchedule?.model !== SCHEDULE_MODEL;
if (createInitialBaseline) state.baselineSchedule = makeBaseline();
if (refreshLegacyAdjustment() || createInitialBaseline) saveState();
renderRoute();
liveSnapshot = liveInputs();
renderGps();
updateConnection();
setInterval(tick, 1000);
initializeMap();
registerOffline();
Live.start(onLiveUpdate);
WaitStats.start(statsContext, renderWaitPredictions);
ParkWeather.start();
readSharedLink();
