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
  A: "Giữ chỗ diễu hành sau bữa trưa. Minion Park lúc 15:00, JAWS lúc 16:15.",
  B: "WaterWorld lúc 13:45, JAWS lúc 14:30, rồi đến Minion Park lúc 15:00."
};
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
  return { plan: "A", done: [], notes: {}, evening: "", parade: "" };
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
      evening: validTime(stored.evening),
      parade: validTime(stored.parade)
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

function routeVisits() {
  const visits = PLAN_ROUTES[state.plan].map(id => {
    const stop = BY_ID.get(id);
    const time = id === 9 && state.parade ? state.parade : stop.planTimes?.[state.plan] ?? stop.time;
    return { ...stop, key: String(id), time };
  });
  visits.push({ ...BY_ID.get(9), ...CHRISTMAS_VISIT });
  if (state.evening) {
    const evening = { ...BY_ID.get(3), ...NINTENDO_EVENING_VISIT, time: state.evening };
    const showIndex = visits.findIndex(visit => visit.key === CHRISTMAS_VISIT.key);
    visits.splice(state.evening < CHRISTMAS_VISIT.startsAt ? showIndex : visits.length, 0, evening);
  }
  return visits;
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

function card(visit, compact) {
  const done = isDone(visit);
  const button = element("button", (compact ? "next-stop-button " : "timeline-button ") + visit.type);
  button.type = "button";
  button.dataset.visit = visit.key;
  button.classList.toggle("is-next", visit.key === nextStop?.key);
  button.classList.toggle("is-done", done);
  if (visit.key === nextStop?.key) button.setAttribute("aria-current", "step");

  const number = element("span", "stop-number", visit.id);
  number.setAttribute("aria-hidden", "true");
  const copy = element("span", "stop-copy");
  const title = element("strong", "", compact ? visit.shortName : visit.name);
  const meta = element("span", "stop-meta", visit.time);
  if (!compact) {
    meta.append(" · ", element("b", "", LABELS[visit.type]));
    if (done) meta.append(" · Đã xong");
  }
  copy.append(title, meta);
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
  $("evening-time").value = state.evening;
  $("parade-time").value = state.parade;
  $("clear-evening").disabled = !state.evening;
  $("clear-parade").disabled = !state.parade;

  setText("bar-next-name", nextStop ? "Tới #" + nextStop.id + " " + nextStop.shortName : "Hết lịch");
  const startTime = nextStop?.time.split(/\s*[–—]\s*/)[0];
  setText("bar-next-time", startTime ? "(" + startTime + ")" : "");
  $("bar-next").title = nextStop ? nextStop.name + " · " + nextStop.time : "Hết lịch";
  setText("bar-done", "Xong " + completed + "/" + visits.length);
  setText("bar-plan", "PA " + state.plan);
  updateWalkingEstimate();
  refreshMap();
  tick();
}

function openDetail(visit, trigger) {
  detail = visit;
  detailTrigger = trigger;
  $("detail-number").className = "stop-number " + visit.type;
  $("detail-badge").className = "badge " + visit.type;
  setText("detail-number", String(visit.id));
  setText("detail-name", visit.name);
  setText("detail-time", visit.time);
  setText("detail-badge", LABELS[visit.type]);
  setText("detail-landmarks", visit.landmarks);
  setText("detail-tips", visit.tips);
  optionalText("detail-express", visit.timedStart ? "Khung giờ trên kế hoạch vé " + visit.timedStart + "–" + visit.timedEnd + " JST" : "");
  const included = visits.some(item => item.key === visit.key);
  optionalText("detail-option", included ? "" : "Điểm này nằm ngoài phương án đang chọn.");
  $("done-label").hidden = !included;
  $("detail-done").checked = isDone(visit);
  $("detail-note").value = state.notes[visit.key] ?? "";
  $("detail-map-link").href = "https://www.google.com/maps/dir/?api=1&destination="
    + encodeURIComponent(visit.gmapsQuery) + "&travelmode=walking";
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
  $("map-view").hidden = view !== "map";
  $("timeline-view").hidden = view !== "timeline";
  $("tab-map").setAttribute("aria-pressed", view === "map");
  $("tab-timeline").setAttribute("aria-pressed", view === "timeline");
  if (view === "map" && map) requestAnimationFrame(() => map.invalidateSize({ pan: false }));
  if (fromTab && matchMedia("(max-width: 780px)").matches) {
    document.querySelector(".workspace").scrollIntoView({ block: "start" });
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
  optionalText("express-link", expressStop ? "#" + expressStop.id + " " + expressStop.shortName : "");
  setText("express-time", expressStop
    ? expressStop.timedStart + "–" + expressStop.timedEnd + " JST"
    : "Đã hết khung Express hẹn giờ.");
  optionalText("active-express", active && future
    ? "Đang mở #" + active.visit.id + " " + active.visit.shortName + " đến " + active.visit.timedEnd
    : "");

  if (featured) {
    const remaining = future ? future.start - now : active.end - now;
    $("countdown").dataset.level = remaining < 15 * 60000 ? "urgent" : remaining < 30 * 60000 ? "warning" : "normal";
    optionalText("countdown", future ? durationText(remaining) : "Đang mở");
  } else {
    $("countdown").hidden = true;
  }
}

function tick() {
  const now = new Date();
  const jst = CLOCK.format(now);
  setText("jst-clock", jst);
  $("jst-clock").dateTime = now.toISOString();
  setText("bar-clock", "JST " + jst.slice(0, 5));
  updateExpress(now.getTime());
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
    for (const stop of STOPS) {
      const pin = L.marker([stop.lat, stop.lng], {
        draggable: CALIBRATE,
        icon: L.divIcon({
          className: "pin-hit " + stop.type,
          html: '<span class="pin" aria-hidden="true">' + stop.id + '</span>',
          iconSize: [44, 44], iconAnchor: [22, 22]
        })
      }).addTo(map);
      pin.on("click", () => openPin(stop.id));
      pin.on("dragend", () => {
        if (!CALIBRATE) return;
        const point = pin.getLatLng();
        stop.lat = Number(point.lat.toFixed(6));
        stop.lng = Number(point.lng.toFixed(6));
        renderRoute();
      });
      const pinNode = pin.getElement();
      pinNode.setAttribute("aria-label", "Điểm " + stop.id + " · " + stop.shortName);
      pinNode.addEventListener("keydown", event => {
        if (event.key === " ") {
          event.preventDefault();
          openPin(stop.id);
        }
      });
      pins.set(stop.id, pin);
    }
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

function openPin(id) {
  const options = visits.filter(visit => visit.id === id);
  const visit = options.find(item => !isDone(item)) ?? options[0] ?? { ...BY_ID.get(id), key: String(id) };
  openDetail(visit, pins.get(id).getElement());
}

function refreshMap() {
  if (!route) return;
  route.setLatLngs(visits.map(visit => [visit.lat, visit.lng]));
  for (const [id, pin] of pins) {
    const options = visits.filter(visit => visit.id === id);
    const node = pin.getElement();
    node.classList.toggle("is-next", id === nextStop?.id);
    node.classList.toggle("is-done", options.length > 0 && options.every(isDone));
    node.classList.toggle("is-skipped", !options.length);
    pin.setZIndexOffset(id === nextStop?.id ? 250 : 0);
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
  $("tab-map").addEventListener("click", () => showView("map", true));
  $("tab-timeline").addEventListener("click", () => showView("timeline", true));
  document.querySelectorAll("[data-plan]").forEach(button => button.addEventListener("click", () => {
    if (state.plan === button.dataset.plan) return;
    state.plan = button.dataset.plan;
    saveState();
    renderRoute();
  }));
  for (const key of ["evening", "parade"]) {
    $(key + "-time").addEventListener("change", event => assignTime(key, event.target.value));
    $("clear-" + key).addEventListener("click", () => {
      assignTime(key, "");
      $(key + "-time").focus();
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
