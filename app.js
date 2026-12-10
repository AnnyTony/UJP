"use strict";

const $ = id => document.getElementById(id);
const SRI = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
const LEAFLET_CDN = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js";
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const STORAGE_KEY = "ujp-usj:" + new URL(".", location.href).pathname + ":" + TRIP_DATE;
const CALIBRATE = new URLSearchParams(location.search).get("calibrate") === "1";
const BY_ID = new Map(STOPS.map(stop => [stop.id, stop]));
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

let map = null;
let leaflet = null;
let tileLayer = null;
let route = null;
let userDot = null;
let accuracyCircle = null;
let tileHasError = false;
let offlineMapLoaded = false;
const pins = new Map();

let watchId = null;
let gpsSession = 0;
let gpsStatus = "off";
let gpsPosition = null;
let gpsError = "";

function blankState() {
  return { plan: "A", done: [], notes: {}, prepared: [], evening: "", parade: "", christmas: "" };
}

function validTime(value) {
  return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : "";
}

function loadState() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {};
    return {
      plan: stored.plan === "B" ? "B" : "A",
      done: Array.isArray(stored.done) ? stored.done.filter(key => typeof key === "string") : [],
      notes: stored.notes && typeof stored.notes === "object" ? stored.notes : {},
      prepared: Array.isArray(stored.prepared) ? stored.prepared.filter(key => typeof key === "string") : [],
      evening: validTime(stored.evening),
      parade: validTime(stored.parade),
      christmas: validTime(stored.christmas)
    };
  } catch {
    return blankState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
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

function routeVisits() {
  const scheduled = PLAN_ROUTES[state.plan].map(entry => {
    const base = BY_ID.get(entry?.locationId ?? entry);
    const stop = typeof entry === "number" ? base : { ...base, ...entry };
    const visit = { ...stop, ...stop.planOverrides?.[state.plan], key: stop.key ?? String(stop.id) };
    if (visit.id === 9) visit.time = timeRange(eventTime("parade").time, 40);
    if (visit.id === 11) visit.time = timeRange(eventTime("christmas").time, 30);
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
  return state.done.includes(visit.key);
}

function liveBadge(activity, compact = false) {
  const { minutes, status, label } = Live.wait(activity);
  const old = minutes !== null && !Live.isFresh();
  const count = minutes === null ? "" : (old ? "Đã lưu " : "") + minutes + " phút";
  const text = compact ? [activity.name, count, label].filter(Boolean).join(" · ")
    : [label, count && ("Hàng thường " + count.toLowerCase())].filter(Boolean).join(" · ");
  const badge = element("span", "live-badge", text);
  badge.dataset.status = old ? "OLD" : status ?? "";
  return badge;
}

function activityRow(key) {
  const activity = ATTRACTIONS[key];
  const item = element("li", "activity-item");
  const title = element("div", "activity-heading");
  title.append(element("strong", "", activity.name));
  if (activity.id || activity.fallbackName) title.append(liveBadge(activity));
  item.append(title);
  if (activity.hint) item.append(element("p", "", activity.hint));

  const today = Live.jstDate();
  const tripTimes = Live.showtimes(activity, TRIP_DATE);
  const todayTimes = today === TRIP_DATE ? [] : Live.showtimes(activity, today);
  if (tripTimes.length) item.append(element("p", "showtimes", "Suất 25/12 · " + tripTimes.map(Live.jstTime).join(", ") + " JST"));
  if (todayTimes.length) item.append(element("p", "showtimes", "Suất hôm nay (" + today.slice(8)
    + "/" + today.slice(5, 7) + ") · " + todayTimes.map(Live.jstTime).join(", ") + " JST"));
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
  $("detail-live").hidden = !keys.length;
  if (!keys.length) return;
  setText("detail-live-summary", Live.summary() + " · Giờ chờ của hàng thường");
  $("detail-activities").replaceChildren(...keys.map(activityRow));
}

function renderLive() {
  setText("live-summary", Live.summary());
  setText("alternatives-source", Live.summary() + " · Giờ chờ của hàng thường");
  const waits = CROWD_SAMPLE.map(key => Live.wait(ATTRACTIONS[key]).minutes).filter(value => value !== null);
  if (waits.length) {
    const average = Math.round(waits.reduce((total, time) => total + time, 0) / waits.length);
    const level = average < 30 ? "Thưa" : average < 60 ? "Vừa" : average < 100 ? "Đông" : "Rất đông";
    optionalText("crowd-estimate", level + " · Trung bình " + average + " phút (" + waits.length
      + "/5 trò tham chiếu), cao nhất " + Math.max(...waits) + " phút");
  } else optionalText("crowd-estimate", "");

  for (const container of document.querySelectorAll(".timeline-live")) {
    const key = container.closest("[data-visit]").dataset.visit;
    const visit = visits.find(item => item.key === key);
    container.replaceChildren(...visit.activities.map(item => liveBadge(ATTRACTIONS[item], true)));
  }
  renderAlternatives();
  renderDetailLive();
}

function onLiveUpdate() {
  const schedule = eventTime("parade").time + "/" + eventTime("christmas").time;
  if (displayedSchedule !== schedule) renderRoute();
  else {
    renderTimes();
    renderLive();
  }
}

function renderPreparation() {
  const checks = [...document.querySelectorAll("[data-prepare]")];
  for (const input of checks) input.checked = state.prepared.includes(input.dataset.prepare);
  setText("prepare-count", "Đã chuẩn bị " + checks.filter(input => input.checked).length + "/" + checks.length + " mục");
}

function card(visit, compact) {
  const done = isDone(visit);
  const button = element("button", (compact ? "next-stop-button " : "timeline-button ") + visit.type);
  button.type = "button";
  button.dataset.visit = visit.key;
  button.classList.toggle("is-next", visit.key === nextStop?.key);
  button.classList.toggle("is-done", done);
  if (visit.key === nextStop?.key) button.setAttribute("aria-current", "step");

  const number = element("span", "stop-number", visit.number);
  number.setAttribute("aria-hidden", "true");
  const copy = element("span", "stop-copy");
  const title = element("strong", "", compact ? visit.shortName : visit.name);
  const meta = element("span", "stop-meta", visit.time);
  if (!compact) {
    meta.append(" · ", element("b", "", LABELS[visit.type]));
    if (done) meta.append(" · Đã xong");
  }
  copy.append(title, meta);
  if (!compact && visit.type === "non-express" && visit.activities?.length) {
    const live = element("span", "stop-meta timeline-live");
    copy.append(live);
  }
  button.append(number, copy, icon(done ? "check" : "chevron"));
  button.addEventListener("click", () => openDetail(visit, button));
  return button;
}

function renderRoute() {
  visits = routeVisits();
  nextStop = visits.find(visit => !isDone(visit)) ?? null;
  const completed = visits.filter(isDone).length;
  const timeline = $("timeline-list");
  timeline.replaceChildren(...visits.map(visit => {
    const item = document.createElement("li");
    item.append(card(visit, false));
    return item;
  }));
  $("next-stop").replaceChildren(nextStop ? card(nextStop, true) : element("p", "", "Đã hoàn thành lịch trình."));
  setText("progress-count", completed + "/" + visits.length + " lượt");
  $("progress-track").setAttribute("aria-valuenow", completed);
  $("progress-track").setAttribute("aria-valuemax", visits.length);
  $("progress-fill").style.width = (completed / visits.length * 100) + "%";
  setText("map-summary", "Tuyến " + state.plan + " · " + visits.length + " lượt ghé");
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
  setText("bar-done", "Xong " + completed + "/" + visits.length);
  setText("bar-plan", "PA " + state.plan);
  updateWalkingEstimate();
  refreshMap();
  if (detail) {
    detail = visits.find(visit => visit.key === detail.key) ?? detail;
    setText("detail-time", detail.time);
    setText("detail-number", String(detail.number));
  }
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
  setText("detail-time", visit.time);
  setText("detail-badge", LABELS[visit.type]);
  setText("detail-landmarks", visit.landmarks);
  setText("detail-tips", visit.tips);
  optionalText("detail-express", visit.timedStart ? "Khung giờ trên kế hoạch vé " + visit.timedStart + "–" + visit.timedEnd + " JST" : "");
  $("detail-done").checked = isDone(visit);
  $("detail-note").value = state.notes[visit.key] ?? "";
  $("detail-map-link").href = "https://www.google.com/maps/search/?api=1&query=" + visit.lat + "," + visit.lng;
  renderDetailLive();
  $("stop-dialog").showModal();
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
  if (view === "map" && map) requestAnimationFrame(() => map.invalidateSize({ pan: false }));
  if (fromTab && matchMedia("(max-width: 780px)").matches) {
    const workspace = document.querySelector(".workspace");
    workspace.style.scrollMarginTop = "calc(" + Math.ceil($("view-tools").offsetHeight + 4)
      + "px + env(safe-area-inset-top, 0px))";
    workspace.scrollIntoView({ block: "start" });
  }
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
  const upcoming = visits.filter(visit => visit.timedStart && !isDone(visit))
    .map(visit => ({ visit, start: atJapanTime(visit.timedStart), end: atJapanTime(visit.timedEnd) }))
    .filter(slot => now < slot.end)
    .sort((a, b) => a.start - b.start);
  const active = upcoming.find(slot => slot.start <= now);
  const future = upcoming.find(slot => slot.start > now);
  const featured = future ?? active;
  expressStop = featured?.visit ?? null;
  optionalText("express-link", expressStop ? "#" + expressStop.number + " " + expressStop.shortName : "");
  setText("express-time", expressStop
    ? expressStop.timedStart + "–" + expressStop.timedEnd + " JST"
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
  const sawParade = !visit || isDone(visit);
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
  setText("bar-clock", "JST " + jst.slice(0, 5));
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
    if (navigator.onLine) {
      try {
        await loadScript(LEAFLET_CDN, { integrity: SRI, timeout: 1800 });
      } catch {
        // Dùng đúng phiên bản đi kèm nếu CDN chậm hoặc mất mạng.
      }
    }
    if (!window.L) await loadScript("./vendor/leaflet.js");
    const L = leaflet = window.L;
    $("map-loading").remove();
    map = L.map("map", { maxZoom: 19, minZoom: 14, zoomControl: false }).setView(MAP_CENTER, 16);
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
    }).on("load", () => { offlineMapLoaded = true; updateTileNotice(); }).addTo(map);
    tileLayer = L.tileLayer(TILE_URL, {
      maxZoom: 19,
      keepBuffer: 1,
      referrerPolicy: "strict-origin-when-cross-origin"
    }).on("loading", () => { tileHasError = false; })
      .on("tileerror", () => { tileHasError = true; updateTileNotice(); })
      .on("load", updateTileNotice);
    if (navigator.onLine) tileLayer.addTo(map);
    route = L.polyline([], { color: "#771b34", weight: 4, opacity: .84, dashArray: "6 10", interactive: false }).addTo(map);
    $("copy-stops").hidden = !CALIBRATE;
    refreshMap();
    updateTileNotice();
    updateUserLocation();
  } catch (error) {
    console.warn("Lỗi mở bản đồ", error);
    const message = "Chưa tải được bản đồ. Mở Lịch trình để xem các điểm dừng và chỉ đường.";
    $("map").replaceChildren(element("p", "map-message", message));
  }
}

function openPin(key) {
  const visit = visits.find(item => item.key === key);
  if (visit) openDetail(visit, pins.get(key)?.marker.getElement());
}

function refreshMap() {
  if (!route) return;
  route.setLatLngs(visits.map(visit => [visit.lat, visit.lng]));
  const activeKeys = new Set(visits.map(visit => visit.key));
  for (const [key, { marker }] of pins) {
    if (activeKeys.has(key)) continue;
    marker.remove();
    pins.delete(key);
  }
  for (const visit of visits) {
    const locationId = visit.locationId ?? visit.id;
    const samePlace = visits.filter(item => (item.locationId ?? item.id) === locationId);
    const offset = (samePlace.indexOf(visit) - (samePlace.length - 1) / 2) * 44;
    const iconKey = [visit.number, visit.type, offset].join(":");
    const position = [visit.lat, visit.lng];
    let pin = pins.get(visit.key);
    if (!pin || pin.iconKey !== iconKey) {
      const icon = leaflet.divIcon({
        className: "pin-hit " + visit.type,
        html: '<span class="pin" aria-hidden="true">' + visit.number + "</span>",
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
    node.setAttribute("aria-label", "Điểm " + visit.number + " · " + visit.shortName);
    node.classList.toggle("is-next", isNext);
    node.classList.toggle("is-done", isDone(visit));
    node.onkeydown = event => {
      if (event.key === " ") {
        event.preventDefault();
        openPin(visit.key);
      }
    };
  }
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

function haversine(lat1, lng1, lat2, lng2) {
  const radians = Math.PI / 180;
  const latDelta = (lat2 - lat1) * radians;
  const lngDelta = (lng2 - lng1) * radians;
  const a = Math.sin(latDelta / 2) ** 2
    + Math.cos(lat1 * radians) * Math.cos(lat2 * radians) * Math.sin(lngDelta / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(a)));
}

function updateWalkingEstimate() {
  if (!gpsPosition || !nextStop) {
    optionalText("distance", "");
    return;
  }
  const meters = haversine(gpsPosition.latitude, gpsPosition.longitude, nextStop.lat, nextStop.lng);
  const distance = DISTANCE_FORMAT.format(Math.round(meters));
  const minutes = meters < 65 ? "dưới 1 phút" : "khoảng " + Math.ceil(meters / 65) + " phút";
  optionalText("distance", distance + " m đường chim bay · " + minutes + " đi bộ ước tính");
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
    barLabel = latitude.toFixed(4) + "," + longitude.toFixed(4) + " (±" + Math.ceil(accuracy) + "m)";
    message = accuracy > 100
      ? "Tín hiệu GPS yếu (±" + Math.ceil(accuracy) + " m). Ra chỗ thoáng để định vị tốt hơn."
      : "GPS đang bật · Sai số ±" + Math.ceil(accuracy) + " m.";
  } else if (gpsStatus === "waiting") {
    message = "Đang tìm vị trí GPS…";
  }
  setText("bar-gps", "GPS: " + barLabel);
  $("gps-message").dataset.error = String(gpsStatus === "error" || gpsPosition?.accuracy > 100);
  optionalText("gps-message", message);
  updateUserLocation();
  updateWalkingEstimate();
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
  optionalText("connection", online ? (offlineReady ? "Đã lưu ngoại tuyến" : "") : "Đang ngoại tuyến");
  updateTileNotice();
}

function assignTime(key, value) {
  state[key] = validTime(value);
  saveState();
  $(key + "-time").value = key === "evening" ? state.evening : eventTime(key).time;
  renderRoute();
}

function resetDay() {
  clearGpsWatch();
  gpsStatus = "off";
  gpsError = "";
  state = blankState();
  saveState();
  $("reset-dialog").close();
  renderGps();
  renderRoute();
  toast("Đã đặt lại lịch trình.");
}

function bindEvents() {
  for (const view of VIEWS) $("tab-" + view).addEventListener("click", () => showView(view, true));
  document.querySelectorAll("[data-plan]").forEach(button => button.addEventListener("click", () => {
    if (state.plan === button.dataset.plan) return;
    state.plan = button.dataset.plan;
    saveState();
    renderRoute();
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
  $("stop-dialog").addEventListener("close", closeDetail);
  $("detail-done").addEventListener("change", event => {
    if (!detail) return;
    const remaining = state.done.filter(key => key !== detail.key);
    state.done = event.target.checked ? [...remaining, detail.key] : remaining;
    saveState();
    renderRoute();
  });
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
  window.addEventListener("pageshow", () => { tick(); renderGps(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
}

async function registerOffline() {
  if (!("serviceWorker" in navigator) || !["https:", "http:"].includes(location.protocol)) return;
  try {
    await navigator.serviceWorker.register("./sw.js");
    await navigator.serviceWorker.ready;
    offlineReady = true;
    updateConnection();
  } catch (error) {
    console.warn("Chưa lưu được dữ liệu ngoại tuyến", error);
  }
}

bindEvents();
showView("map");
renderRoute();
renderGps();
updateConnection();
setInterval(tick, 1000);
initializeMap();
registerOffline();
Live.start(onLiveUpdate);
