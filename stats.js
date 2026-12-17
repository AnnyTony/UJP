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
  let refreshCards;
  let cached = false;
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
        downDays: row.downDays, observedDays: row.observedDays,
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
    return { days: payload.daysCollected, stamp, dateRange, rides, parkCurve: pairs(payload.parkCurve, hourKeys),
      backtest: backtestText(payload.backtest, payload.daysCollected, dateRange) };
  }

  function backtestText(result, days, range) {
    const dates = result?.testDays;
    if (!Array.isArray(dates) || !dates.length || dates.length > days - MINIMUM_DAYS
        || !Number.isInteger(result.points) || result.points < dates.length
        || !Number.isInteger(result.maeMinutes) || waitMinutes(result.maeMinutes) === null
        || dates.some((date, i) => typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)
          || date < range[0] || date > range[1] || (i && date <= dates[i - 1]))) return "";
    // Luôn làm tròn lên 5 phút để không nói giảm sai số, ví dụ 16′ thành ±20′.
    const minutes = Math.ceil(result.maeMinutes / 5) * 5;
    const recent = dates.at(-1) === range[1] && dates.length === days - MINIMUM_DAYS;
    return "Dự đoán thường lệch khoảng ±" + minutes + "′ (kiểm chứng trên " + dates.length
      + (recent ? " ngày gần nhất)." : " ngày).");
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
      cached = false;
      try { localStorage.setItem(CACHE, JSON.stringify({ source: URL, payload })); } catch { /* Dùng dữ liệu trong phiên này. */ }
      setStatus(sourceText());
    } catch {
      data ??= readCache();
      cached = Boolean(data);
      setStatus(data ? "Đang xem bản đã lưu · " + sourceText() : "Chưa tải được thống kê. Mở lại khi có mạng.", true, Boolean(data));
    } finally {
      clearTimeout(timeout);
      loading = false;
      if (!byId("stats-view").hidden) render();
      else refreshCards?.();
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
    if (!Live.parkIsOpen(now)) {
      const opens = Schedule.minutes(Live.opening(Live.jstDate(now)));
      return { outside: minute < Math.max(PARK_TIMES.first, opens || 0)
        ? "Công viên chưa mở cửa" : "Công viên đã đóng cửa" };
    }
    if (!navigator.onLine) return { reason: "đang mất mạng." };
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
    const selected = modeChoice || (date >= TRIP_DATE ? "forecast" : "usual");
    const today = selected === "forecast" ? forecast(now, minute) : null;
    // Giữ lựa chọn Hôm nay để tự trở lại số trực tiếp khi mở cửa.
    const mode = today?.outside ? "usual" : selected;
    const live = navigator.onLine && Live.isFresh(now);
    const liveAt = Live.fetchedAt();
    const savedAt = liveAt && Live.jstDate(liveAt) === date ? liveAt : 0;
    return { mode, selected, field: mode === "holiday" ? "p75" : "wMedian", minute, now, date, live, savedAt, today, factor: today?.factor ?? 1 };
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

  function expressTimes(visit, key) {
    if (!visit) return null;
    const ticket = Schedule.timedTicket(visit, key);
    if (ticket) return { start: Schedule.minutes(ticket.timedStart), end: Schedule.minutes(ticket.timedEnd) };
    const start = visit.forecast?.start ?? Schedule.minutes(visit.time);
    return Number.isFinite(start) ? { start, flexible: true } : null;
  }

  function columnPhase(column, minute) {
    if (column.end * 60 <= minute) return "past";
    return column.start * 60 > minute ? "future" : "current";
  }

  function ticketExpired(ticket, view) {
    return view.mode === "forecast" && !ticket.flexible
      && (view.date > TRIP_DATE || (view.date === TRIP_DATE && view.minute > ticket.end));
  }

  function ticketWait(ride, ticket, view) {
    const hour = Math.floor(ticket.start / 60);
    const sample = ride.hours[code(hour)];
    const today = view.mode === "forecast";
    const expired = ticketExpired(ticket, view);
    const atClosing = today && ticket.start >= view.today.closes;
    const value = expired || atClosing ? null : fitted(sample, view, hour);
    // Giờ đã qua hoặc thiếu dự báo chỉ tham chiếu mẫu cũ của chính giờ đó.
    const fallback = today && value === null;
    const minutes = fallback ? sample?.wMedian : value;
    const normal = minutes == null ? null : roundMinutes(minutes);
    const express = Schedule.expressQueueRange(normal);
    return { hour, normal, express, fallback, atClosing, predicted: today && !fallback };
  }

  function rowCells(ride, columns, readCell, view, expressWindow) {
    const today = view.mode === "forecast";
    const actual = today && columns.some(column => column.phase === "current") ? currentWait(ride, view) : null;
    const estimate = expressWindow && ticketWait(ride, expressWindow, view);
    return columns.map(column => {
      const past = today && column.phase === "past";
      const current = today && column.phase === "current";
      // Chỉ đánh dấu giờ bắt đầu vé. Ô trực tiếp vẫn giữ số thực tại thời điểm xem.
      const ticket = estimate && estimate.hour >= column.start && estimate.hour < column.end ? estimate : null;
      const typical = ticket && !current ? hourStats(ride, { start: ticket.hour }, today ? USUAL_VIEW : view)
        : readCell(ride, column, today ? USUAL_VIEW : view);
      const typicalMinutes = typical.minutes === null ? null : roundMinutes(typical.minutes);
      const projected = today && column.phase === "future" && !ticket ? readCell(ride, column, view) : null;
      const shown = !today ? typicalMinutes : current ? actual.minutes : ticket?.predicted ? ticket.normal
        : projected?.minutes != null ? roundMinutes(projected.minutes) : null;
      const days = projected ? projected.days : typical.days;
      const redAlert = current ? actual.redAlert : (projected ?? typical).redAlert;
      const expressWait = ticket && !current && !past && shown !== null && ride.key !== "jaws" ? ticket.express : null;
      const difference = current && !actual.saved && shown !== null && typicalMinutes !== null ? shown - typicalMinutes : null;
      return { column, typicalMinutes, shown, actual: current ? actual : null, difference, past,
        predicted: today && column.phase === "future" && shown !== null,
        ticket, expressWait, redAlert, days, golden: !today && shown !== null && days >= MINIMUM_DAYS && typical.golden };
    });
  }

  function expressConclusion(cells, ticket, view, key) {
    const cell = cells.find(item => item.ticket);
    const time = Schedule.clock(ticket.start);
    const jaws = key === "jaws";
    const tripDay = view.mode === "forecast" && view.date === TRIP_DATE;
    const expired = ticketExpired(ticket, view);
    const active = tripDay && !ticket.flexible && !expired && view.minute >= ticket.start;
    const band = cell?.column.label;
    // Chỉ làm tròn nhãn, giữ giờ hiển thị trong cùng khoảng lấy mẫu.
    const planned = Schedule.clock(Math.min(roundMinutes(ticket.start), (Math.floor(ticket.start / 60) + 1) * 60 - 5));
    const title = ticket.flexible
      ? "Lịch nhà mình · " + (band ?? "Ngoài khung") + (jaws ? " " + planned : "")
      : (expired ? "Đã qua giờ vé " : active ? "Vé đang mở " : "Vé nhà mình ") + time + "–" + Schedule.clock(ticket.end);
    if (!cell) return { title, detail: "Giờ dự kiến nằm ngoài các khung có mẫu." };
    const { hour, normal, express, predicted, fallback, atClosing } = cell.ticket;
    const status = atClosing ? "Sau giờ đóng cửa" : cell.actual?.unavailable && !expired ? cell.actual.label : "";
    const when = ticket.flexible && !jaws ? hourLabel(hour) + "–" + hourLabel(hour + 1)
      : "quanh " + (jaws ? planned : time);
    const prefix = predicted ? "Dự đoán hàng thường" : fallback ? "Theo mẫu, hàng thường" : "Hàng thường";
    const regular = normal === null ? "Chưa có mẫu " + when : prefix + " " + when + " khoảng " + normal + "′";
    if (jaws) {
      const early = ticket.start >= 18 * 60 && !(view.date === TRIP_DATE && view.minute >= 18 * 60);
      const ask = early ? "Hỏi nhân viên trước 18:00." : "Hỏi nhân viên trước khi xếp hàng.";
      const condition = express === null || atClosing ? "" : " Nếu Express dùng được, ước tính " + Schedule.expressLabel(express) + ".";
      return { title, status, detail: regular + "." + condition,
        note: "Choice B cho Red Alert chưa được xác nhận. " + ask };
    }
    if (normal === null || atClosing) return { title, status, detail: regular + "." };
    // Take the longer Express wait, without rounding savings up.
    const saved = normal - express.max;
    return { title, detail: regular + " · Express ước tính " + Schedule.expressLabel(express), status, saved,
      saving: saved > 0 ? "Tiết kiệm ~" + saved + "′" : "Chưa thấy lợi thế" };
  }

  function conclusion(ride, cells, ticket, view) {
    if (ride.key === "hippogriff" && WISHLIST.hippogriff.locked) return { title: ATTRACTIONS.hippogriff.hint };
    if (ticket) return expressConclusion(cells, ticket, view, ride.key);
    return view.mode === "forecast" ? { title: todayConclusion(cells) } : historicalConclusion(cells);
  }

  function bandNames(cells) {
    const names = cells.map(cell => cell.column.label);
    return names.length < 2 ? names[0] : names.slice(0, -1).join(", ") + " và " + names.at(-1);
  }

  function leastWait(cells) {
    const minutes = Math.min(...cells.map(cell => cell.shown));
    return cells.filter(cell => cell.shown === minutes);
  }

  function historicalConclusion(cells) {
    const ranked = cells.filter(cell => cell.shown !== null).sort((a, b) => a.shown - b.shown);
    if (!ranked.length) return { title: "Chưa có mẫu giờ chờ." };
    const [best] = ranked;
    const worst = ranked.at(-1);
    const sparse = ranked.some(cell => (cell.days ?? 0) < MINIMUM_DAYS) ? " Mẫu còn ít." : "";
    if (ranked.length === 1) return { title: "Mới có số khung " + best.column.label + " · " + best.shown + "′." + sparse };
    const low = leastWait(ranked);
    const high = ranked.filter(cell => cell.shown === worst.shown);
    if (best.shown === worst.shown) return { title: bandNames(low) + " cùng " + best.shown + "′." + sparse };
    const title = low.length === 1 ? best.column.label + " chờ ít nhất (" + best.shown + "′)."
      : bandNames(low) + " cùng " + best.shown + "′, thấp nhất trong các khung có số.";
    return { title, detail: "Ít hơn " + (worst.shown - best.shown) + "′ so với khung đông nhất ("
      + bandNames(high) + (high.length > 1 ? " cùng " : " ") + worst.shown + "′)." + sparse };
  }

  function todayConclusion(cells) {
    const current = cells.find(cell => cell.actual);
    const later = cells.filter(cell => cell.predicted).sort((a, b) => a.shown - b.shown);
    const best = later[0];
    const ties = leastWait(later);
    const outlook = best ? bandNames(ties) + " dự đoán ~" + best.shown + "′." : "";
    if (!current) return outlook || "Chưa có số chờ trực tiếp.";
    if (current.actual.saved) return "Đang xem giờ chờ đã lưu.";
    if (current.actual.unavailable) return current.actual.label + (best ? ". Nếu mở lại, " + outlook : ".");
    if (current.shown === null) return current.actual.label ? current.actual.label + "." : outlook || "Chưa có số chờ trực tiếp.";

    const now = current.shown;
    const delta = current.difference;
    const higher = "Hôm nay đông hơn các ngày trước.";
    if (best && now === best.shown) return "Bây giờ chờ " + now + "′. " + bandNames(ties) + " dự đoán cũng khoảng " + now + "′.";
    if (best && now - best.shown >= MEANINGFUL_WAIT) {
      const next = cells.find(cell => cell.predicted);
      const intro = delta >= MEANINGFUL_WAIT ? higher + " " : "";
      if (ties.length > 1) return intro + bandNames(ties) + " cùng dự đoán ~" + best.shown + "′, đỡ hơn bây giờ.";
      if (next !== best && now - next.shown >= MEANINGFUL_WAIT) {
        return intro + "Chờ tới " + next.column.label + " đỡ hơn (~" + next.shown + "′), "
          + best.column.label + " còn đỡ hơn (~" + best.shown + "′).";
      }
      const preview = next === best ? "" : next.column.label + " dự đoán ~" + next.shown + "′. ";
      return intro + preview + "Chờ tới " + best.column.label + " có thể đỡ hơn (~" + best.shown + "′).";
    }
    if (delta !== null && delta <= -MEANINGFUL_WAIT) return "Hôm nay đỡ hơn các ngày trước, đi bây giờ tốt.";
    if (best && now < best.shown) return "Chờ bây giờ ngắn hơn dự đoán ở các khung còn lại.";
    if (delta === null) return "Chưa có dữ liệu các ngày trước để so sánh.";
    return delta >= MEANINGFUL_WAIT ? higher : "Hôm nay gần như các ngày trước.";
  }

  // Rút gọn chữ theo chiều rộng thẻ, giữ nguyên các số được dùng trong bảng.
  function cardLines(ride, cells, ticket, view) {
    if (ticket) {
      const verdict = conclusion(ride, cells, ticket, view);
      const item = cells.find(cell => cell.ticket);
      const estimate = item?.ticket;
      const jaws = ride.key === "jaws";
      if (estimate?.normal == null || estimate.atClosing) {
        return [jaws ? "Red Alert · Hỏi nhân viên về Choice B" : verdict.status || verdict.detail];
      }
      const { normal, fallback } = estimate;
      const express = Schedule.expressLabel(estimate.express);
      const saved = verdict.saved > 0 && !verdict.status && !ticket.flexible;
      const prefix = fallback ? "Theo mẫu" : view.mode === "holiday" ? "Khi đông" : "Dự đoán";
      if (jaws) return [
        prefix + " ~" + normal + "′ · Red Alert chưa rõ Choice B · Nếu được ~" + express,
        "~" + normal + "′ · Red Alert nếu nhận Choice B ~" + express,
        "~" + normal + "′ · Red Alert chưa rõ Choice B"
      ];
      const when = ticket.flexible ? " lúc chơi" : " giờ vé";
      const shortTime = fallback ? "Mẫu" : ticket.flexible ? item.column.label : Schedule.clock(ticket.start);
      const numbers = "~" + normal + "′ · Express ~" + express;
      const waits = " · Thường " + numbers;
      const saving = saved ? " · Tiết kiệm ~" + verdict.saved + "′" : "";
      const shorter = saved ? " · Bớt ~" + verdict.saved + "′" : "";
      return [
        prefix + when + " · Hàng thường " + numbers + saving,
        prefix + when + waits + saving,
        prefix + waits + saving,
        shortTime + waits + shorter,
        shortTime + " · " + numbers + shorter,
        numbers + shorter
      ];
    }
    const today = view.mode === "forecast";
    const current = cells.find(cell => cell.actual);
    const available = cells.filter(cell => today ? cell.predicted : cell.shown !== null);
    const low = leastWait(available);
    if (current?.actual.unavailable) return [current.actual.label + " · Kiểm tra lại sau"];
    if (current?.shown != null && !current.actual.saved && (!low.length || current.shown <= low[0].shown)) {
      return [low.length ? "Bây giờ đang đỡ nhất · " + current.shown + "′" : "Hôm nay không còn khung sau để so sánh"];
    }
    if (!low.length) return [];
    const label = today ? "Dự đoán đỡ nhất" : available.length === 1 ? "Mới có mẫu"
      : view.mode === "holiday" ? "Khi đông, ít chờ nhất" : "Khung đỡ nhất";
    const minutes = " ~" + low[0].shown + "′";
    return [label + " · " + bandNames(low) + minutes, low.map(c => c.column.label).join("/") + minutes];
  }

  function predictions(keys) {
    const lines = new Map();
    if (keys.has("hippogriff")) lines.set("hippogriff", [ATTRACTIONS.hippogriff.hint, "Vé 13:50–14:20 · Nhà mình không chơi"]);
    if (!data?.days || !context) return lines;
    const trip = context();
    const view = settings(Date.now());
    const columns = BLOCKS.map(block => ({ ...block, phase: columnPhase(block, view.minute) }));
    for (const { ride, expressWindow } of getRows(trip)) {
      const key = ride.key ?? "live:" + ride.id;
      if (!keys.has(key) || lines.has(key)) continue;
      const useHistory = !expressWindow && view.today?.reason;
      const cardView = useHistory ? USUAL_VIEW : view;
      const cells = rowCells(ride, columns, blockStats, cardView, expressWindow);
      const text = cardLines(ride, cells, expressWindow, cardView);
      const source = cached || !navigator.onLine ? "Đã lưu · " : useHistory ? "Theo mẫu · " : "";
      if (text.length) lines.set(key, text.map(t => source + t));
    }
    return lines;
  }

  function summaryRow(ride, cells, ticket, view) {
    const verdict = conclusion(ride, cells, ticket, view);
    const row = node("tr");
    row.className = "stats-row-summary";
    const cell = node("td");
    cell.colSpan = cells.length;
    const line = node("div");
    line.className = "stats-verdict";
    if (ticket) {
      cell.className = "stats-ticket-summary";
      line.append(node("strong", verdict.title));
      if (verdict.status) line.append(" ", node("strong", verdict.status));
      else if (verdict.saving) line.append(" ", node("b", verdict.saving));
    } else if (verdict.detail) line.append(node("strong", verdict.title));
    else line.textContent = verdict.title;
    cell.append(line);
    if (verdict.detail) cell.append(" ", node("span", verdict.detail));
    if (verdict.note) cell.append(" ", node("small", verdict.note));
    row.append(cell);
    return row;
  }

  function drawTable(id, columns, rides, readCell, view) {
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
      if (column.phase === "current" && !view.today?.outside) th.setAttribute("aria-current", "time");
      if (forecast) {
        th.dataset.phase = column.phase;
        const label = node("span", phaseLabels[column.phase]);
        label.className = "stats-phase";
        th.append(label);
      }
      headings.append(th);
    }
    head.append(headings);
    if (!forecast && !hourly) {
      const row = node("tr");
      const hint = node("th", "Ô viền tím tính theo giờ vé hoặc giờ dự kiến");
      hint.className = "stats-column-hint";
      hint.colSpan = columns.length;
      row.append(hint);
      head.append(row);
    }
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
      const cells = rowCells(ride, timeline, readCell, view, expressWindow);
      for (const { column, shown, actual, typicalMinutes, difference, days, past, predicted, ticket, golden, expressWait, redAlert } of cells) {
        const cell = node("td");
        const alertCell = !hourly && ride.key === "jaws" && column.key === "evening" && !past && !actual && !view.today?.reason;
        const sparse = !actual && shown !== null && (days === null || days < MINIMUM_DAYS);
        if (past || predicted) cell.dataset.phase = column.phase;
        if (actual) cell.dataset.waitSource = actual.saved ? "saved" : "current";
        cell.classList.toggle("stats-sparse", sparse);
        if (ticket) cell.dataset.ticket = expressWindow.flexible ? "flexible" : "timed";
        cell.dataset.heat = shown === null ? "empty" : crowdLevel(shown).tone;
        const empty = actual?.label || (alertCell ? "Chưa có mẫu" : "—");
        const regular = node("span", past ? "Đã qua" : shown === null ? empty : (predicted ? "~" : "") + shown + "′");
        regular.className = "stats-regular";
        if (shown === null) regular.classList.add("stats-no-wait");
        if (shown !== null && (actual || predicted)) {
          const source = actual?.saved ? "Đã lưu " + Live.jstTime(view.savedAt) + " ·" : actual ? "Bây giờ" : "Dự đoán";
          const label = node("span", source);
          label.className = "stats-wait-label";
          regular.prepend(label, " ");
        } else if (!forecast && shown !== null) {
          const source = node("span", view.mode === "holiday" ? "Khi đông như ngày lễ" : "Các ngày trước thường");
          source.className = "stats-history-label";
          cell.append(source);
        }
        if (golden) {
          const marks = node("span", "★");
          marks.className = "stats-marks";
          marks.setAttribute("aria-hidden", "true");
          regular.append(marks);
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
        if (ticket) {
          const mark = node("span", ride.key === "jaws" ? "Kiểm tra vé"
            : expressWindow.flexible ? "Linh hoạt" : "🎫 " + Schedule.clock(expressWindow.start));
          mark.className = "stats-ticket-time";
          cell.append(mark);
        }
        if (expressWait !== null) {
          const estimate = node("span", "Express ");
          estimate.append(node("span", "~" + Schedule.expressLabel(expressWait)));
          estimate.title = "Ước tính từ hàng thường. API không đo trực tiếp Express.";
          estimate.className = "stats-express";
          cell.append(estimate);
        }
        const redAlertLabel = !past && redAlert ? (actual ? "Red Alert" : "Có mẫu Red Alert")
          : alertCell ? (shown === null ? "Red Alert" : "Red Alert · chưa có mẫu") : "";
        if (redAlertLabel) {
          const variant = node("span", redAlertLabel);
          variant.className = "stats-variant";
          cell.append(variant);
        }
        const source = predicted ? "dự đoán khoảng " : actual
          ? (actual.saved ? "đã lưu lúc " + Live.jstTime(view.savedAt) + ", " : "bây giờ ")
          : view.mode === "holiday" ? "khi đông như ngày lễ " : "các ngày trước thường ";
        const missing = actual ? actual.label || "chưa có số trực tiếp" : view.today?.reason ? "chưa dự báo được" : "chưa có mẫu";
        const regularLabel = past ? "khung đã qua" : shown === null ? missing : source + shown + " phút hàng thường";
        const ticketLabel = !ticket ? "" : ride.key === "jaws" ? ", cần hỏi nhân viên về Choice B cho Red Alert"
          : expressWindow.flexible ? ", dự kiến dùng Express linh hoạt lúc " + hourLabel(ticket.hour)
          : ", có khung vé Express " + Schedule.clock(expressWindow.start) + "–" + Schedule.clock(expressWindow.end);
        cell.setAttribute("aria-label", column.label + ", " + regularLabel + (baseline.length ? ", " + baseline.join(", ") : "")
          + ticketLabel + (expressWait === null ? "" : ", Express ước tính từ hàng thường " + Schedule.expressLabel(expressWait))
          + (redAlertLabel ? ", " + redAlertLabel : "") + (golden ? ", giờ chờ thấp hơn thường lệ" : ""));
        row.append(cell);
      }
      body.append(row);
      if (!hourly) body.append(summaryRow(ride, cells, expressWindow, view));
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
      const visit = express.get(ride.key) ?? STOPS.find(stop => Schedule.timedTicket(stop, ride.key));
      return { ride, expressWindow: expressTimes(visit, ride.key), order: route.get(ride.key) ?? Infinity,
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
      const cutoff = visit.timedStart ? Schedule.minutes(visit.timedStart) : Math.min(row.start, row.meetBy ?? row.start);
      const deadline = cutoff - (row.anchor ? Schedule.GAP_BUFFER : 0);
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
      const hours = rowCells(ride, columns, hourStats, view, null).filter(cell => cell.shown !== null);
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
            const option = { ride, arrival, outbound, onward, saved, cost: walk + wait + place.dwell,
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

  function suggestion(option, view) {
    const item = node("li");
    const { ride, arrival, outbound, onward, saved, origin, optional, shown, peak } = option;
    const block = BLOCKS.find(b => b.start * 60 <= arrival && arrival < b.end * 60);
    const forecast = view.mode === "forecast";
    const current = forecast && columnPhase(block, view.minute) === "current";
    const typical = blockStats(ride, block, current ? USUAL_VIEW : view).minutes;
    const from = outbound ? "Đi bộ " + outbound + "′ từ " + origin : "Ngay tại " + origin;
    const hourly = current && Math.floor(arrival / 60) === Math.floor(view.minute / 60)
      ? "Bây giờ chờ " : forecast ? "Dự đoán chờ ~" : view.mode === "holiday" ? "Khi đông chờ ~" : "Thường chờ ~";
    const band = typical === null ? "" : " (cả khung " + block.label
      + (current ? " các ngày trước" : forecast ? " dự đoán" : view.mode === "holiday" ? " khi đông" : " thường")
      + " " + (forecast && !current ? "~" : "") + roundMinutes(typical) + "′)";
    const peakTime = peak.actual ? Live.jstTime(view.now) : hourLabel(peak.column.start);
    item.append(node("strong", Schedule.clock(arrival) + " · " + ride.name));
    item.append(node("p", hourly + shown + "′" + band + ". Ít hơn khoảng " + saved
      + "′ so với giờ đông nhất" + (forecast ? " còn lại" : "") + " lúc " + peakTime + " (" + (peak.actual ? "" : "~") + peak.shown + "′)."));
    item.append(node("p", (optional ? "Tùy chọn sau chặng cuối nếu còn sức. " : "") + from
      + (!optional && onward ? ", thêm " + onward + "′ đi bộ tới chặng kế." : ".")));
    return item;
  }

  function downCounts(sample) {
    if (!sample) return null;
    const { downDays, observedDays, downRate, days } = sample;
    if (Number.isInteger(observedDays) && observedDays >= days && observedDays > 0
        && Number.isInteger(downDays) && downDays >= 0 && downDays <= observedDays) {
      return { downDays, observedDays };
    }
    // Bản cũ chỉ có tỷ lệ làm tròn. Ngày chỉ có DOWN không nằm trong days.
    // Chỉ khôi phục khi tìm được đúng một cặp số nguyên phù hợp với mẫu.
    if (!days || !(downRate > 0)) return null;
    let match;
    for (let total = days; total <= Math.min(data.days, 31); total++) {
      const count = Math.round(downRate * total);
      if (count < total - days || Math.round(count * 100 / total) !== Math.round(downRate * 100)) continue;
      if (match) return null;
      match = { downDays: count, observedDays: total };
    }
    return match;
  }

  function risks(trip) {
    const byKey = new Map(data.rides.map(ride => [ride.key, ride]));
    return trip.visits.flatMap(visit => (visit.activities ?? []).flatMap(key => {
      const ride = byKey.get(key);
      if (!ride || WISHLIST[key]?.locked) return [];
      const ticket = Schedule.timedTicket(visit, key);
      const start = ticket ? Schedule.minutes(ticket.timedStart) : visit.forecast?.start ?? Schedule.minutes(visit.time);
      const end = ticket ? Schedule.minutes(ticket.timedEnd) : start + 1;
      return HOURS.filter(hour => hour * 60 < end && (hour + 1) * 60 > start).flatMap(hour => {
        const counts = downCounts(ride.hours[code(hour)]);
        if (!counts || counts.downDays < 2 || counts.downDays / counts.observedDays < 0.25) return [];
        return [{ ride, hour, ...counts, rate: counts.downDays / counts.observedDays }];
      }).sort((a, b) => b.rate - a.rate).slice(0, 1);
    })).sort((a, b) => b.rate - a.rate).slice(0, 2);
  }

  function renderQuick(trip, view, rows) {
    const parent = byId("stats-quick");
    const detailsOpen = parent.querySelector("details")?.open ?? false;
    parent.replaceChildren();
    // Chỉ so các trò tự chọn giờ, có đủ mẫu ở cả bốn khung.
    const comparable = rows.filter(row => row.onRoute && !row.expressWindow)
      .map(({ ride }) => BLOCKS.map(block => blockStats(ride, block, view.mode === "forecast" ? USUAL_VIEW : view)))
      .filter(cells => cells.every(cell => cell.days >= MINIMUM_DAYS && cell.minutes !== null));
    if (!comparable.length) {
      parent.append(node("p", "Chưa đủ mẫu để so sánh cả bốn khung giờ."));
    } else {
      const waits = BLOCKS.map((block, index) => median(comparable.map(cells => roundMinutes(cells[index].minutes))));
      const best = BLOCKS.filter((block, index) => waits[index] === Math.min(...waits));
      const source = view.mode === "holiday" ? "Khi đông" : "Theo mẫu đã thu";
      parent.append(node("p", best.length === BLOCKS.length ? "Bốn khung có mức chờ tương đương nhau."
        : source + ", " + best.map(block => block.label).join(" và ") + " có mức chờ chung thấp nhất ("
          + comparable.length + " trò ngoài vé đủ mẫu)."));
      if (!view.today?.reason) {
        const picks = opportunities(trip, view).sort(compareOptions);
        const list = node("ul");
        list.append(...picks.slice(0, 3).map(option => suggestion(option, view)));
        if (picks.length) parent.append(list);
        else parent.append(node("p", "Chưa có trò nào vừa khoảng trống trong lịch."));
        if (picks.length > 3) {
          const details = node("details");
          details.open = detailsOpen;
          details.append(node("summary", "Xem các khoảng trống còn lại"));
          const all = node("ul");
          all.append(...picks.slice(3).map(option => suggestion(option, view)));
          details.append(all);
          parent.append(details);
        }
      }
    }
    for (const { ride, hour, downDays, observedDays } of risks(trip)) {
      const warning = node("p", ride.name + " · Từng tạm dừng trong giờ " + hourLabel(hour)
        + " ở " + downDays + " trong " + observedDays + " ngày có mẫu.");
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
    drawTable("stats-table", BLOCKS, rows, blockStats, view);
    if (byId("stats-hourly").open) {
      const columns = HOURS.map(hour => ({ label: hourLabel(hour), start: hour, end: hour + 1 }));
      drawTable("stats-hour-table", columns, rows, hourStats, view);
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
    const backtest = byId("stats-backtest");
    backtest.textContent = data?.backtest ?? "";
    backtest.hidden = !backtest.textContent;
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
      button.setAttribute("aria-pressed", String(button.dataset.statsMode === view.selected));
    }
    const note = byId("stats-mode-note");
    byId("stats-reading-note").textContent = "Số lớn là hàng thường. Express ước tính từ hàng thường, API không đo trực tiếp. Phút tiết kiệm tính theo mức chờ Express cao nhất."
      + (view.mode === "forecast" && view.date !== TRIP_DATE ? " Giờ vé theo lịch 25/12." : "");
    note.dataset.unavailable = String(Boolean(view.today?.reason));
    const nowText = "Bây giờ " + time + " giờ Nhật.";
    if (view.today?.outside) {
      note.textContent = view.today.outside + (available ? " · Đang xem mức chờ thường thấy các ngày trước." : ".");
    } else if (view.today?.reason) {
      note.textContent = nowText + " Chưa dự báo được vì " + view.today.reason;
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
    byId("stats-view").style.setProperty("--stats-top", Math.ceil(byId("view-tools").getBoundingClientRect().height) + "px");
    if (!available) return;
    const trip = context();
    const rows = getRows(trip);
    renderTables(trip, view, rows);
    renderQuick(trip, view, rows);
  }

  function start(getContext, onCards) {
    context = getContext;
    refreshCards = onCards;
    data = readCache();
    cached = Boolean(data);
    if (cached) {
      setStatus("Đang xem bản đã lưu · " + sourceText(), false, true);
      refreshCards();
    }
    window.addEventListener("online", load);
    window.addEventListener("offline", () => {
      if (data) {
        cached = true;
        setStatus("Đang xem bản đã lưu · " + sourceText(), true, true);
      }
      if (byId("stats-view").hidden) refreshCards();
      else render();
    });
    load();
  }

  function open() {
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
    if (!data || cached || Date.now() - lastRequest >= REFRESH_INTERVAL) load();
    if (!Live.isFresh()) Live.refresh();
  }

  function update(clockOnly = false) {
    if (!context) return;
    const now = Date.now();
    if (clockOnly && lastClock === Math.floor(now / 60000)) return;
    lastClock = Math.floor(now / 60000);
    if (!byId("stats-view").hidden) render(now);
    else if (clockOnly) refreshCards();
    if (!document.hidden && navigator.onLine && (now - lastRequest >= REFRESH_INTERVAL
      || Live.jstDate(now) !== Live.jstDate(lastRequest))) load();
  }

  return { start, open, update, predictions };
})();
