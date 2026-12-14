"use strict";

const WaitStats = (() => {
  const URL = "https://raw.githubusercontent.com/AnnyTony/UJP/stats-data/wait-history.json";
  const CACHE = "ujp_wait_history_v2";
  const REFRESH_INTERVAL = 15 * 60000;
  const MINIMUM_DAYS = 3;
  const MEANINGFUL_WAIT = 15;
  const USUAL_VIEW = { mode: "usual", field: "wMedian", factor: 1 };
  const HOURS = Array.from({ length: 14 }, (_, index) => index + 8);
  // Fixed JST bands. Only the labels that describe their relation to now change.
  const BLOCKS = [
    { key: "morning", label: "Sáng", start: 8, end: 11, fromHours: true },
    { key: "midday", label: "Trưa", start: 11, end: 14, fromHours: true },
    { key: "afternoon", label: "Chiều", start: 14, end: 17 },
    { key: "evening", label: "Tối", start: 17, end: 22 }
  ];
  const WINDOWS = [
    { label: "Sáng", start: 480, end: 630 },
    { label: "Trưa", start: 720, end: 825 },
    { label: "Chiều", start: 960, end: 1035 },
    { label: "Tối", start: 1080, end: 1290 }
  ];
  const byId = id => document.getElementById(id);
  const code = hour => String(hour).padStart(2, "0");
  const hourLabel = hour => code(hour) + ":00";
  const dateLabel = date => date.slice(8, 10) + "/" + date.slice(5, 7);
  const dateFull = date => dateLabel(date) + "/" + date.slice(0, 4);
  const roundMinutes = minutes => Math.round(minutes / 5) * 5;

  let context;
  let data;
  let modeChoice = "";
  let displayedView;
  let showAll = false;
  let loading = false;
  let initialized = false;
  let lastClock;
  let lastRequest = 0;

  function node(tag, text) {
    const item = document.createElement(tag);
    if (text !== undefined) item.textContent = text;
    return item;
  }

  function waitMinutes(value) {
    return Number.isFinite(value) && value >= 0 && value <= 1440 ? value : null;
  }

  function pairs(source, keys, hour = false) {
    return Object.fromEntries(keys.flatMap(key => {
      const row = source?.[key];
      const wMedian = waitMinutes(row?.wMedian);
      const p75 = waitMinutes(row?.p75);
      if (wMedian === null || p75 === null || p75 < wMedian) return [];
      const downRate = row.downRate >= 0 && row.downRate <= 1 && Number.isFinite(row.downRate) ? row.downRate : null;
      const sampleDates = Array.isArray(row.sampleDates)
        ? [...new Set(row.sampleDates.filter(date => typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)))] : [];
      const days = Number.isInteger(row.days) && row.days > 0 ? row.days : null;
      return [[key, { wMedian, p75, days, sampleDates, golden: row.golden === true,
        downRate: hour ? downRate : null, redAlert: row.redAlert === true }]];
    }));
  }

  function parse(payload) {
    const stamp = Date.parse(payload?.updatedAt);
    if (payload?.version !== 1 || !Number.isFinite(stamp) || !Number.isInteger(payload.daysCollected)
        || payload.daysCollected < 0 || !payload.rides || typeof payload.rides !== "object") return null;
    const dateRange = Array.isArray(payload.dateRange) ? payload.dateRange : [];
    if (payload.daysCollected && (dateRange.length !== 2 || dateRange[0] > dateRange[1]
        || dateRange.some(date => typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)))) return null;
    const hourKeys = HOURS.map(code);
    const restoreKey = new Map(Object.entries(ATTRACTIONS).filter(([, ride]) => ride.id).map(([key, ride]) => [ride.id, key]));
    const normalized = name => name.toLowerCase().replace(/[^a-z0-9]/g, "");
    const fallback = new Map(Object.entries(ATTRACTIONS).filter(([, ride]) => ride.fallbackName)
      .map(([key, ride]) => [normalized(ride.fallbackName), key]));
    let legacyRedAlert;
    const rides = Object.entries(payload.rides).flatMap(([id, ride]) => {
      if (typeof ride?.name !== "string" || !ride.name.trim()) return [];
      const key = (Object.hasOwn(ATTRACTIONS, ride.key) ? ride.key : null) ?? restoreKey.get(id)
        ?? fallback.get(normalized(ride.name));
      const hours = pairs(ride.hours, hourKeys, true);
      const blocks = pairs(ride.blocks, BLOCKS.map(block => block.key));
      if (!Object.keys(hours).length) return [];
      if (id === ATTRACTIONS.jaws.redAlertId) {
        for (const row of [...Object.values(hours), ...Object.values(blocks)]) row.redAlert = true;
        legacyRedAlert = { id: ATTRACTIONS.jaws.id, key: "jaws", name: ATTRACTIONS.jaws.name, hours, blocks };
        return [];
      }
      return [{ id, key, name: key ? ATTRACTIONS[key].name : ride.name, hours, blocks }];
    });
    if (legacyRedAlert) {
      const jaws = rides.find(ride => ride.key === "jaws");
      // Legacy totals can fill gaps. The collector has the raw samples needed for overlapping hours.
      if (jaws) {
        jaws.hours = { ...legacyRedAlert.hours, ...jaws.hours };
        jaws.blocks = { ...legacyRedAlert.blocks, ...jaws.blocks };
      } else rides.push(legacyRedAlert);
    }
    return { days: payload.daysCollected, stamp, dateRange, rides, parkCurve: pairs(payload.parkCurve, hourKeys) };
  }

  function readCache() {
    try {
      const stored = JSON.parse(localStorage.getItem(CACHE));
      return stored?.source === URL ? parse(stored.payload) : null;
    } catch {
      return null;
    }
  }

  function setStatus(text, retry = false, cached = false) {
    byId("stats-status").textContent = text;
    byId("stats-status").dataset.cached = String(cached);
    byId("stats-retry").hidden = !retry;
  }

  async function load() {
    if (loading) return;
    loading = true;
    lastRequest = Date.now();
    if (!data) setStatus("Đang tải thống kê…");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch(URL, { signal: controller.signal, cache: "no-cache" });
      if (!response.ok) throw new Error("Không lấy được thống kê");
      const payload = await response.json();
      const result = parse(payload);
      if (!result) throw new Error("Dữ liệu thống kê chưa đúng định dạng");
      data = result;
      try { localStorage.setItem(CACHE, JSON.stringify({ source: URL, payload })); } catch { /* Dùng dữ liệu trong phiên này. */ }
      setStatus(sourceText());
    } catch {
      data ??= readCache();
      setStatus(data ? "Đang xem bản đã lưu · " + sourceText() : "Chưa tải được thống kê. Mở lại khi có mạng.", true, Boolean(data));
    } finally {
      clearTimeout(timeout);
      loading = false;
      if (!byId("stats-view").hidden) render();
    }
  }

  function sourceText() {
    const [first, last] = data.dateRange;
    if (!data.days) return "Chưa có mẫu giờ chờ.";
    const period = first === last ? dateLabel(first) : first.slice(0, 7) === last.slice(0, 7)
      ? first.slice(8) + "–" + dateLabel(last) : dateFull(first) + "–" + dateFull(last);
    return "Mẫu " + data.days + " ngày (" + period + ") · thu đến " + Live.jstTime(data.stamp) + " giờ Nhật.";
  }

  function forecast(now, minute) {
    if (!navigator.onLine) return { reason: "đang mất mạng." };
    if (!Live.parkIsOpen(now)) {
      const opens = Schedule.minutes(Live.opening(Live.jstDate(now)));
      return { reason: minute < (Number.isFinite(opens) ? opens : PARK_TIMES.first)
        ? "công viên chưa mở cửa." : "công viên đã đóng cửa." };
    }
    if (!Live.isFresh(now)) return { reason: "đang chờ số trực tiếp." };
    const waits = CROWD_SAMPLE.map(key => Live.wait(ATTRACTIONS[key]).minutes).filter(Number.isFinite);
    if (!waits.length) return { reason: "đang chờ số trực tiếp của các trò mẫu." };
    const current = Math.floor(minute / 60);
    const referenceHour = [current, current - 1, current + 1, current - 2, current + 2]
      .find(hour => data?.parkCurve[code(hour)]?.wMedian > 0);
    if (referenceHour === undefined) return { reason: "chưa có mẫu trong vòng 2 giờ quanh giờ hiện tại." };
    const reference = data.parkCurve[code(referenceHour)].wMedian;
    const average = waits.reduce((total, wait) => total + wait, 0) / waits.length;
    const closes = Schedule.minutes(Live.closing(Live.jstDate(now))) || PARK_TIMES.last;
    return { minute, closes, referenceHour, factor: Math.min(1.8, Math.max(0.6, average / reference)) };
  }

  function settings(now) {
    const date = Live.jstDate(now);
    const minute = Schedule.minutes(Live.jstTime(now));
    const mode = modeChoice || (date >= TRIP_DATE ? "forecast" : "usual");
    const today = mode === "forecast" ? forecast(now, minute) : null;
    const live = navigator.onLine && Live.isFresh(now);
    const liveAt = Live.fetchedAt();
    const savedAt = liveAt && Live.jstDate(liveAt) === date ? liveAt : 0;
    return { mode, field: mode === "holiday" ? "p75" : "wMedian", minute, now, date, live, savedAt, today, factor: today?.factor ?? 1 };
  }

  function fitted(row, view, hour) {
    if (!row || (view.mode === "forecast" && (view.today.reason
        || hour < Math.floor(view.today.minute / 60) || hour * 60 >= view.today.closes))) return null;
    return Math.round(row[view.field] * view.factor);
  }

  function median(values) {
    const sorted = values.slice().sort((a, b) => a - b);
    const center = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[center] : Math.round((sorted[center - 1] + sorted[center]) / 2);
  }

  function sampleDays(rows) {
    if (!rows.length) return null;
    if (rows.every(row => row.days !== null && row.sampleDates.length === row.days)) {
      return new Set(rows.flatMap(row => row.sampleDates)).size;
    }
    // Old versions stored hourly counts without dates. Show a count only when the union is unambiguous.
    if (rows.some(row => row.days === null)) return null;
    const fewest = Math.max(...rows.map(row => row.days));
    const most = Math.min(data.days, rows.reduce((sum, row) => sum + row.days, 0));
    return fewest === most ? fewest : null;
  }

  function blockStats(ride, block, view) {
    const baseline = ride.blocks[block.key];
    const hours = HOURS.filter(hour => block.start <= hour && hour < block.end)
      .filter(hour => fitted(ride.hours[code(hour)], view, hour) !== null);
    const rows = hours.map(hour => ride.hours[code(hour)]);
    const forecast = view.mode === "forecast";
    if (!forecast && !block.fromHours) return {
      minutes: fitted(baseline, view), days: baseline?.days ?? sampleDays(rows), golden: baseline?.golden, redAlert: baseline?.redAlert
    };
    const days = sampleDays(rows);
    const typical = rows.length && median(rows.map(row => row.wMedian));
    const daily = median(Object.values(ride.hours).map(row => row.wMedian));
    return {
      minutes: rows.length ? median(hours.map(hour => fitted(ride.hours[code(hour)], view, hour))) : null,
      days,
      golden: !forecast && days >= MINIMUM_DAYS && daily > 0 && typical / daily <= 0.75,
      redAlert: rows.some(row => row.redAlert)
    };
  }

  function currentWait(ride, view) {
    if (!view.live && !view.savedAt) return { minutes: null };
    const activity = ATTRACTIONS[ride.key] ?? { id: ride.id };
    let wait = Live.wait(activity);
    let redAlert = false;
    if (ride.key === "jaws" && wait.status !== "OPERATING") {
      const seasonal = Live.wait({ id: activity.redAlertId });
      if (seasonal.status === "OPERATING") {
        wait = seasonal;
        redAlert = true;
      }
    }
    const minutes = waitMinutes(wait.minutes);
    const unavailable = view.live && ["DOWN", "CLOSED", "REFURBISHMENT"].includes(wait.status);
    let label = "";
    if (unavailable) {
      label = wait.status === "CLOSED" ? "Đã đóng" : wait.label;
    } else if (minutes === null && (SHOW_KEYS.has(ride.key) || MEET_KEYS.has(ride.key))) {
      const slot = Live.performanceDay(activity, view.now, showDuration(ride.key));
      if (slot.next) label = "Suất tiếp " + Live.jstTime(slot.next.start);
      else if (slot.current) label = "Suất " + Live.jstTime(slot.current.start);
      else if (slot.latest) label = "Hết suất hôm nay";
    }
    return { minutes, label, redAlert, unavailable, saved: !view.live && minutes !== null };
  }

  function expressTimes(visit) {
    if (!visit) return null;
    if (visit.timedStart) {
      const start = Schedule.minutes(visit.timedStart);
      return { start, end: Schedule.minutes(visit.timedEnd) };
    }
    const start = visit.forecast?.start ?? Schedule.minutes(visit.time);
    return Number.isFinite(start) ? { start, end: start + 1, flexible: true } : null;
  }

  function columnPhase(column, minute) {
    if (column.end * 60 <= minute) return "past";
    return column.start * 60 > minute ? "future" : "current";
  }

  function rowCells(ride, columns, readCell, view, expressWindow, ratio, hourly) {
    const today = view.mode === "forecast";
    const actual = today && columns.some(column => column.phase === "current") ? currentWait(ride, view) : null;
    return columns.map(column => {
      const past = today && column.phase === "past";
      const current = today && column.phase === "current";
      const typical = readCell(ride, column, today ? USUAL_VIEW : view);
      const typicalMinutes = typical.minutes === null ? null : roundMinutes(typical.minutes);
      const projected = today && column.phase === "future" ? readCell(ride, column, view) : null;
      const shown = !today ? typicalMinutes : current ? actual.minutes
        : projected?.minutes != null ? roundMinutes(projected.minutes) : null;
      const start = column.start * 60;
      const end = column.end * 60;
      const ticket = expressWindow && expressWindow.start < end && expressWindow.end > start
        && (!hourly || typicalMinutes !== null || shown !== null || expressWindow.start >= start);
      const days = projected ? projected.days : typical.days;
      const redAlert = !today ? typical.redAlert : current ? actual.redAlert : projected?.redAlert;
      const expressWait = ticket && shown !== null ? roundMinutes(Schedule.estimateExpress(shown, ratio)) : null;
      const difference = current && !actual.saved && shown !== null && typicalMinutes !== null ? shown - typicalMinutes : null;
      return { column, typicalMinutes, shown, actual: current ? actual : null, difference, past, predicted: projected && shown !== null,
        ticket, expressWait, redAlert, days, golden: !today && shown !== null && days >= MINIMUM_DAYS && typical.golden };
    });
  }

  function historicalConclusion(cells) {
    const ranked = cells.filter(cell => cell.shown !== null).sort((a, b) => a.shown - b.shown);
    if (!ranked.length) return "Chưa có mẫu giờ chờ.";
    const [best] = ranked;
    const worst = ranked.at(-1);
    const sparse = ranked.some(cell => (cell.days ?? 0) < MINIMUM_DAYS) ? " (mẫu còn ít)." : ".";
    if (ranked.length === 1) return "Mới có số khung " + best.column.label + " · " + best.shown + "′" + sparse;
    if (best.shown === worst.shown) return "Các khung có mẫu chờ khoảng " + best.shown + "′" + sparse;
    return "Đỡ nhất khung " + best.column.label + " " + best.shown + "′, thấp hơn " + worst.column.label + " "
      + (worst.shown - best.shown) + "′" + sparse;
  }

  function todayConclusion(cells, view, expressWindow) {
    const current = cells.find(cell => cell.actual);
    const later = cells.filter(cell => cell.predicted).sort((a, b) => a.shown - b.shown);
    const best = later[0];
    const outlook = best ? best.column.label + " dự đoán ~" + best.shown + "′." : "";
    const eligible = expressWindow && (view.date < TRIP_DATE || expressWindow.end > view.minute);
    const express = eligible && cells.find(cell => cell.expressWait !== null && !cell.past);
    const expressLine = express ? " Có Express" + (express === current ? "" : " khung " + express.column.label)
      + ", chờ ước tính ~" + express.expressWait + "′." : "";
    if (!current) return outlook ? outlook + expressLine
      : cells.every(cell => cell.past) ? "Các khung hôm nay đã qua." : "Chưa tới khung đầu tiên.";
    if (current.actual.saved) return "Đang xem giờ chờ đã lưu.";
    if (current.actual.unavailable) return current.actual.label + (best ? ". Nếu mở lại, " + outlook : ".");
    if (current.shown === null) return (current.actual.label ? current.actual.label + "." : outlook || "Chưa có số chờ trực tiếp.") + expressLine;

    const now = current.shown;
    const delta = current.difference;
    const betterLater = best && now - best.shown >= MEANINGFUL_WAIT;
    const higher = "Hôm nay đông hơn các ngày trước.";
    if (delta !== null && delta <= -MEANINGFUL_WAIT) return "Hôm nay đỡ hơn các ngày trước, đi bây giờ tốt." + expressLine;
    if (betterLater && express === current && express.expressWait <= best.shown && delta >= MEANINGFUL_WAIT) {
      return higher + expressLine;
    }
    if (betterLater) {
      const next = cells.find(cell => cell.predicted);
      const intro = delta >= MEANINGFUL_WAIT ? higher + " " : "";
      if (next !== best && now - next.shown >= MEANINGFUL_WAIT) {
        return intro + "Chờ tới " + next.column.label + " đỡ hơn (~" + next.shown + "′), "
          + best.column.label + " còn đỡ hơn (~" + best.shown + "′)." + expressLine;
      }
      const preview = next === best ? "" : next.column.label + " dự đoán ~" + next.shown + "′. ";
      return intro + preview + "Chờ tới " + best.column.label + " có thể đỡ hơn (~" + best.shown + "′)." + expressLine;
    }
    if (best && now <= best.shown) return "Khung này đang đỡ nhất trong các khung còn lại có số." + expressLine;
    if (delta === null) return "Chưa có dữ liệu các ngày trước để so sánh." + expressLine;
    const verdict = delta >= MEANINGFUL_WAIT ? higher : "Hôm nay gần như các ngày trước.";
    return verdict + expressLine;
  }

  function drawTable(id, columns, rides, readCell, view, ratio) {
    const head = node("thead");
    const headings = node("tr");
    const hourly = id === "stats-hour-table";
    const forecast = view.mode === "forecast";
    const timeline = columns.map(column => ({ ...column, phase: columnPhase(column, view.minute) }));
    const phaseLabels = { past: "Đã qua", current: "Bây giờ", future: "Dự đoán" };
    if (hourly) {
      const name = node("th", "Trò");
      name.scope = "col";
      headings.append(name);
    }
    for (const column of timeline) {
      const th = node("th", column.label);
      th.scope = "col";
      if (!hourly) th.append(node("span", hourLabel(column.start) + "–" + hourLabel(column.end)));
      if (column.phase === "current") th.setAttribute("aria-current", "time");
      if (forecast || column.phase === "current") {
        th.dataset.phase = column.phase;
        const label = node("span", phaseLabels[column.phase]);
        label.className = "stats-phase";
        th.append(label);
      }
      headings.append(th);
    }
    head.append(headings);
    const bodies = rides.map(({ ride, expressWindow }) => {
      const body = node("tbody");
      const row = node("tr");
      const name = node("th", ride.name);
      name.scope = hourly ? "row" : "rowgroup";
      if (hourly) row.append(name);
      else {
        const title = node("tr");
        title.className = "stats-ride-name";
        name.colSpan = columns.length;
        title.append(name);
        body.append(title);
      }
      const cells = rowCells(ride, timeline, readCell, view, expressWindow, ratio, hourly);
      for (const { column, shown, actual, typicalMinutes, difference, days, past, predicted, ticket, golden, expressWait, redAlert } of cells) {
        const cell = node("td");
        const alertCell = !hourly && ride.key === "jaws" && column.key === "evening" && !past && !actual && !view.today?.reason;
        const sparse = !actual && shown !== null && (days === null || days < MINIMUM_DAYS);
        if (past || predicted) cell.dataset.phase = column.phase;
        if (actual) cell.dataset.waitSource = actual.saved ? "saved" : "current";
        cell.classList.toggle("stats-sparse", sparse);
        if (ticket) cell.dataset.ticket = expressWindow.flexible ? "flexible" : "timed";
        cell.dataset.heat = shown === null ? "empty" : crowdLevel(shown).tone;
        const empty = actual?.label || (alertCell ? "Chưa có mẫu" : ticket && !actual ? "" : "—");
        const regular = node("span", past ? "Đã qua" : shown === null ? empty : (predicted ? "~" : "") + shown + "′");
        regular.className = "stats-regular";
        if (shown === null) regular.classList.add("stats-no-wait");
        if (shown !== null && (actual || predicted)) {
          const source = actual?.saved ? "Đã lưu " + Live.jstTime(view.savedAt) + " ·" : actual ? "Bây giờ" : "Dự đoán";
          const label = node("span", source);
          label.className = "stats-wait-label";
          regular.prepend(label, " ");
        }
        if (ticket || golden) {
          const marks = node("span", (ticket ? "🎫" : "") + (golden ? "★" : ""));
          marks.className = "stats-marks";
          marks.setAttribute("aria-hidden", "true");
          if (past) regular.prepend(marks, " ");
          else regular.append(marks);
        }
        cell.append(regular);
        const baseline = [];
        if (forecast && typicalMinutes !== null) baseline.push("Các ngày trước thường " + typicalMinutes + "′");
        if (difference !== null) baseline.push(difference === 0 ? "hôm nay bằng mức này"
          : "hôm nay " + (difference > 0 ? "cao hơn " : "thấp hơn ") + Math.abs(difference) + "′");
        if (baseline.length) {
          const typical = node("span");
          typical.className = "stats-baseline";
          typical.append(...baseline.map(label => node("span", label)));
          cell.append(typical);
        }
        if (expressWait !== null) {
          const estimate = node("span", "Express ~" + expressWait + "′");
          estimate.className = "stats-express";
          cell.append(estimate);
        }
        const redAlertLabel = !past && redAlert ? "Red Alert"
          : alertCell ? (shown === null ? "Red Alert" : "Red Alert · chưa có mẫu") : "";
        if (redAlertLabel) {
          const variant = node("span", redAlertLabel);
          variant.className = "stats-variant";
          cell.append(variant);
        }
        const source = predicted ? "dự đoán khoảng " : actual
          ? (actual.saved ? "đã lưu lúc " + Live.jstTime(view.savedAt) + ", " : "bây giờ ") : "khoảng ";
        const missing = actual ? actual.label || "chưa có số trực tiếp" : view.today?.reason ? "chưa dự báo được" : "chưa có mẫu";
        const regularLabel = past ? "khung đã qua" : shown === null ? missing : source + shown + " phút hàng thường";
        const ticketLabel = !ticket ? "" : expressWindow.flexible ? ", dự kiến dùng Express lúc " + Schedule.clock(expressWindow.start)
          : ", có khung vé Express " + Schedule.clock(expressWindow.start) + "–" + Schedule.clock(expressWindow.end);
        cell.setAttribute("aria-label", column.label + ", " + regularLabel + (baseline.length ? ", " + baseline.join(", ") : "")
          + ticketLabel + (expressWait === null ? "" : ", Express ước tính " + expressWait + " phút")
          + (redAlertLabel ? ", " + redAlertLabel : "") + (golden ? ", giờ chờ thấp hơn thường lệ" : ""));
        row.append(cell);
      }
      body.append(row);
      if (!hourly) {
        const verdict = forecast ? todayConclusion(cells, view, expressWindow) : historicalConclusion(cells);
        const summary = node("tr");
        summary.className = "stats-row-summary";
        const cell = node("td", "Kết luận · " + verdict);
        cell.colSpan = columns.length;
        summary.append(cell);
        body.append(summary);
      }
      return body;
    });
    byId(id).replaceChildren(head, ...bodies);
  }

  function getRows(trip) {
    const route = new Map();
    const express = new Map();
    for (const visit of trip.visits) {
      for (const key of visit.activities ?? []) {
        if (WISHLIST[key]?.locked) continue;
        if (!route.has(key)) route.set(key, route.size);
        if ((visit.timedStart || visit.type === "express-anytime") && Schedule.EXPRESS_RIDES[visit.id]?.includes(key) && !express.has(key)) {
          express.set(key, visit);
        }
      }
    }
    const rows = data.rides.map(ride => {
      return { ride, expressWindow: expressTimes(express.get(ride.key)), order: route.get(ride.key) ?? Infinity,
        onRoute: route.has(ride.key), omitted: Boolean(WISHLIST[ride.key]?.locked || trip.unpicked.includes(ride.key)) };
    });
    return rows.sort((a, b) => a.order - b.order || Number(a.omitted) - Number(b.omitted) || a.ride.name.localeCompare(b.ride.name, "vi"));
  }

  function freeTime(trip, now) {
    const gaps = [];
    let origin = trip.origin;
    let ends = Math.max(trip.starts, now);
    for (const visit of trip.remaining) {
      const row = visit.forecast;
      const deadline = Math.min(row.start, row.meetBy ?? row.start);
      if (deadline > ends) gaps.push({ origin, next: visit, start: ends, end: deadline });
      origin = visit;
      ends = Math.max(ends, row.end);
    }
    if (ends < PARK_TIMES.last) gaps.push({ origin, next: null, start: ends, end: PARK_TIMES.last });
    return gaps;
  }

  function hourStats(ride, column, view) {
    const hour = ride.hours[code(column.start)];
    return { minutes: fitted(hour, view, column.start), days: hour?.days ?? null, redAlert: hour?.redAlert };
  }

  function opportunities(trip, view) {
    const firstMinute = view.mode === "forecast" ? view.today.minute : PARK_TIMES.first;
    const gaps = freeTime(trip, firstMinute);
    const rides = new Map(data.rides.map(ride => [ride.key, ride]));
    const columns = HOURS.map(start => ({ start, end: start + 1, phase: columnPhase({ start, end: start + 1 }, view.minute) }));
    const candidates = trip.candidates.filter(place => rides.has(place.key)).map(place => {
      const ride = rides.get(place.key);
      const hours = rowCells(ride, columns, hourStats, view, null, trip.ratio, true).filter(cell => cell.shown !== null);
      const peak = hours.reduce((top, cell) => !top || cell.shown > top.shown ? cell : top, null);
      return { place, ride, hours, peak };
    });
    const picks = [];
    for (const gap of gaps) {
      let best;
      // Sau chặng cuối vẫn chừa thời gian ra cổng, không coi cổng là một chặng.
      const destination = gap.next ?? trip.gate;
      const straight = Walkways.minutes(gap.origin, destination, trip.walkFactor);
      for (const window of WINDOWS) {
        const start = Math.max(gap.start, window.start);
        const end = Math.min(gap.end, window.end, view.mode === "forecast" ? view.today.closes : PARK_TIMES.last);
        if (end <= start) continue;
        for (const { place, ride, hours, peak } of candidates) {
          if (place.restrictedArea !== (gap.origin.restrictedArea ?? "")) continue;
          const outbound = Walkways.minutes(gap.origin, place, trip.walkFactor);
          const onward = Walkways.minutes(place, destination, trip.walkFactor);
          const walk = outbound + onward;
          for (const cell of hours) {
            const hour = cell.column.start;
            const arrival = Math.max(hour * 60, start + outbound);
            if (arrival >= (hour + 1) * 60 || arrival >= end) continue;
            // Xét đủ thời gian theo số phút gốc, so sánh theo đúng hai số trên bảng từng giờ.
            const wait = cell.actual ? cell.shown : fitted(ride.hours[code(hour)], view, hour);
            const saved = peak.shown - cell.shown;
            if (arrival + wait + place.dwell + onward > end || saved <= 0
                || Schedule.overlapsWindow(arrival, arrival + wait + place.dwell, trip.windows)) continue;
            const detour = Math.max(0, walk - straight);
            if (saved <= detour) continue;
            const option = { ride, window, arrival, outbound, onward, saved, cost: walk + wait + place.dwell,
              origin: gap.origin.shortName, optional: !gap.next, shown: cell.shown, peak,
              score: gap.next ? saved : saved - detour - wait / 2 };
            if (option.score > 0 && (!best || compareOptions(option, best) < 0)) best = option;
          }
        }
      }
      if (best) picks.push(best);
    }
    return picks;
  }

  function compareOptions(a, b) {
    return b.score - a.score || a.cost - b.cost || a.arrival - b.arrival;
  }

  function suggestion(option) {
    const item = node("li");
    const { window, ride, arrival, outbound, onward, saved, origin, optional, shown, peak } = option;
    const from = outbound ? "Đi bộ " + outbound + "′ từ " + origin : "Ngay tại " + origin;
    item.append(node("strong", window.label + " · " + Schedule.clock(arrival) + " · " + ride.name));
    item.append(node("p", "Chờ ~" + shown + "′ · Đỡ chờ " + saved + "′ so với đỉnh lúc "
      + hourLabel(peak.column.start) + " (~" + peak.shown + "′)."));
    item.append(node("p", (optional ? "Tùy chọn sau chặng cuối nếu còn sức. " : "") + from
      + (!optional && onward ? ", thêm " + onward + "′ đi bộ tới chặng kế." : ".")));
    return item;
  }

  function risks(trip) {
    const byKey = new Map(data.rides.map(ride => [ride.key, ride]));
    return trip.visits.flatMap(visit => {
      const start = Schedule.minutes(visit.timedStart) || visit.forecast?.start || Schedule.minutes(visit.time);
      const end = Schedule.minutes(visit.timedEnd) || start + 1;
      if (!Number.isFinite(start)) return [];
      return (visit.activities ?? []).flatMap(key => {
        const ride = byKey.get(key);
        const current = HOURS.filter(hour => hour * 60 < end && (hour + 1) * 60 > start)
          .map(hour => ({ hour, sample: ride?.hours[code(hour)] }))
          // days chỉ đếm ngày có số chờ. Mẫu số của downRate còn gồm ngày chỉ có sự cố.
          // Tỷ lệ làm tròn do một ngày sự cố không thể vượt quá 1 / days.
          .filter(({ sample }) => sample?.days && sample.downRate >= 0.25
            && sample.downRate > Math.round(100 / sample.days) / 100)
          .map(({ hour, sample }) => ({ hour, rate: sample.downRate })).sort((a, b) => b.rate - a.rate)[0];
        return current ? [{ ride, ...current }] : [];
      });
    }).sort((a, b) => b.rate - a.rate).slice(0, 2);
  }

  function renderQuick(trip, view, rows) {
    const parent = byId("stats-quick");
    const detailsOpen = parent.querySelector("details")?.open ?? false;
    parent.replaceChildren();
    // Compare the same route rides in all four blocks, so a sparse block cannot win by omission.
    const comparable = rows.filter(row => row.onRoute).map(({ ride }) => BLOCKS.map(block => blockStats(ride, block, USUAL_VIEW)))
      .filter(cells => cells.every(cell => cell.days >= MINIMUM_DAYS && cell.minutes !== null));
    if (!comparable.length) {
      parent.append(node("p", "Chưa đủ dữ liệu để kết luận khung đỡ đông nhất."));
      return;
    }
    const waits = BLOCKS.map((block, index) => median(comparable.map(cells => cells[index].minutes)));
    const shortest = Math.min(...waits);
    const best = BLOCKS.filter((block, index) => waits[index] === shortest);
    parent.append(node("p", best.length === BLOCKS.length ? "Bốn khung có mức chờ tương đương nhau."
      : "Khung đỡ đông nhất cho tuyến nhà mình · " + best.map(block => block.label).join(" / ")
        + " (" + comparable.length + " trò đủ mẫu)."));

    if (view.today?.reason) return;
    const picks = opportunities(trip, view).sort(compareOptions);
    const list = node("ul");
    list.append(...picks.slice(0, 3).map(suggestion));
    if (picks.length) parent.append(list);
    else parent.append(node("p", "Chưa có gợi ý vừa khoảng trống và khớp các mốc trong lịch."));
    if (picks.length > 3) {
      const details = node("details");
      details.open = detailsOpen;
      details.append(node("summary", "Xem các khoảng trống còn lại"));
      const all = node("ul");
      all.append(...picks.slice(3).map(suggestion));
      details.append(all);
      parent.append(details);
    }
    for (const { ride, hour, rate } of risks(trip)) {
      const warning = node("p", ride.name + " · Từng tạm dừng trong khung " + hourLabel(hour)
        + " ở " + Math.round(rate * 100) + "% số ngày có mẫu.");
      warning.className = "stats-risk";
      parent.append(warning);
    }
  }

  function renderTables(trip, view, allRows = getRows(trip)) {
    const toggle = byId("stats-all");
    toggle.setAttribute("aria-pressed", String(showAll));
    toggle.textContent = showAll ? "Chỉ trò nhà mình" : "Xem tất cả trò";
    const rows = showAll ? allRows : allRows.filter(row => row.onRoute);
    byId("stats-empty").hidden = rows.length > 0;
    byId("stats-empty").textContent = "Chưa có mẫu cho các trò trong tuyến.";
    byId("stats-table").hidden = !rows.length;
    byId("stats-hourly").hidden = !rows.length;
    drawTable("stats-table", BLOCKS, rows, blockStats, view, trip.ratio);
    if (byId("stats-hourly").open) {
      const columns = HOURS.map(hour => ({ label: hourLabel(hour), start: hour, end: hour + 1 }));
      drawTable("stats-hour-table", columns, rows, hourStats, view, trip.ratio);
    } else byId("stats-hour-table").replaceChildren();
  }

  function render(now = Date.now()) {
    const date = Live.jstDate(now);
    const time = Live.jstTime(now);
    const clock = byId("stats-clock");
    clock.dateTime = date + "T" + time + ":00+09:00";
    clock.textContent = time + " · " + dateFull(date);
    lastClock = Math.floor(now / 60000);

    const available = Boolean(data?.days);
    byId("stats-content").hidden = !available;
    byId("stats-source-note").hidden = !available;
    byId("stats-sparse-note").hidden = !available || data.days >= MINIMUM_DAYS;
    const todayNote = byId("stats-today-samples");
    todayNote.hidden = !available || date <= data.dateRange[1];
    if (!todayNote.hidden) todayNote.textContent = "Chưa có mẫu thu ngày " + dateFull(date) + ".";

    const view = displayedView = settings(now);
    const liveNote = byId("stats-live-note");
    liveNote.hidden = view.mode !== "forecast";
    liveNote.textContent = view.live ? "Giờ chờ trực tiếp lúc " + Live.jstTime(view.savedAt) + " giờ Nhật."
      : view.savedAt ? "Giờ chờ trực tiếp chưa cập nhật. Đang xem số đã lưu."
        : navigator.onLine ? "Đang chờ giờ chờ trực tiếp." : "Đang mất mạng.";
    for (const button of document.querySelectorAll("[data-stats-mode]")) {
      button.setAttribute("aria-pressed", String(button.dataset.statsMode === view.mode));
    }
    const note = byId("stats-mode-note");
    byId("stats-reading-note").textContent = view.mode === "forecast" ? "" : "Các số là phút chờ của những ngày đã thu mẫu.";
    note.dataset.unavailable = String(Boolean(view.today?.reason));
    const nowText = "Bây giờ " + time + " giờ Nhật.";
    if (view.today?.reason) {
      note.textContent = nowText + " Chưa dự báo được: " + view.today.reason;
    } else if (view.mode === "forecast") {
      const change = Math.round((view.factor - 1) * 100);
      const crowd = change ? "Giờ chờ " + (change > 0 ? "cao" : "thấp") + " hơn thường khoảng " + Math.abs(change) + "%"
        : "Giờ chờ gần như ngày thường";
      const reference = view.today.referenceHour === Math.floor(view.minute / 60) ? ""
        : " (so với mẫu giờ " + hourLabel(view.today.referenceHour) + ")";
      const upcoming = BLOCKS.filter(block => block.start * 60 > view.minute).map(block => block.label);
      note.textContent = nowText + " " + crowd + reference + "."
        + (upcoming.length ? " Số " + upcoming.join("/") + " là dự đoán, chưa xảy ra." : "");
    } else if (view.mode === "holiday") {
      note.textContent = "Mức chờ khi đông như ngày lễ." + (available && data.days < MINIMUM_DAYS ? " Mẫu còn ít nên số có thể gần bằng Ngày thường." : "");
    } else {
      note.textContent = "Mức chờ thường thấy trong các ngày đã thu.";
    }
    if (!available) return;
    const trip = context();
    const rows = getRows(trip);
    renderTables(trip, view, rows);
    renderQuick(trip, view, rows);
  }

  function open(getContext) {
    context = getContext;
    if (!initialized) {
      initialized = true;
      byId("stats-scale").replaceChildren(...CROWD_LEVELS.map(level => {
        const item = node("li", level.label);
        item.title = level.range;
        item.dataset.heat = level.tone;
        return item;
      }));
      byId("stats-retry").addEventListener("click", load);
      byId("stats-all").addEventListener("click", () => { showAll = !showAll; renderTables(context(), displayedView); });
      byId("stats-hourly").addEventListener("toggle", () => { if (byId("stats-hourly").open && displayedView) renderTables(context(), displayedView); });
      byId("stats-modes").addEventListener("click", event => {
        const button = event.target.closest("[data-stats-mode]");
        if (button) {
          modeChoice = button.dataset.statsMode;
          render();
          if (modeChoice === "forecast" && !Live.isFresh()) Live.refresh();
        }
      });
    }
    render();
    load();
    if (!Live.isFresh()) Live.refresh();
  }

  function update(clockOnly = false) {
    if (!initialized || byId("stats-view").hidden) return;
    const now = Date.now();
    if (clockOnly && lastClock === Math.floor(now / 60000)) return;
    render(now);
    if (!document.hidden && navigator.onLine && (now - lastRequest >= REFRESH_INTERVAL
      || Live.jstDate(now) !== Live.jstDate(lastRequest))) load();
  }

  return { open, update };
})();
