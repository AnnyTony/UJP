"use strict";

const WaitStats = (() => {
  const URL = "https://raw.githubusercontent.com/AnnyTony/UJP/stats-data/wait-history.json";
  const CACHE = "ujp_wait_history_v2";
  const REFRESH_INTERVAL = 15 * 60000;
  const MINIMUM_DAYS = 3;
  const HOURS = Array.from({ length: 14 }, (_, index) => index + 8);
  const BLOCKS = [
    { key: "morning", label: "Sáng", start: 8, end: 10 },
    { key: "midday", label: "Trưa", start: 10, end: 14 },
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
    return "Mẫu " + data.days + " ngày (" + period + ") · cập nhật " + Live.jstTime(data.stamp) + " giờ Nhật.";
  }

  function forecast(now) {
    const minute = Schedule.minutes(Live.jstTime(now));
    const reference = data.parkCurve[code(Math.floor(minute / 60))]?.wMedian;
    if (!(reference > 0) || !navigator.onLine || !Live.isFresh(now) || !Live.parkIsOpen(now)) return null;
    const waits = CROWD_SAMPLE.map(key => Live.wait(ATTRACTIONS[key]).minutes).filter(Number.isFinite);
    if (!waits.length) return null;
    const average = waits.reduce((total, wait) => total + wait, 0) / waits.length;
    const closes = Schedule.minutes(Live.closing(Live.jstDate(now))) || PARK_TIMES.last;
    return { minute, closes, factor: Math.min(1.8, Math.max(0.6, average / reference)) };
  }

  function forecastAvailability(now) {
    if (!Live.parkIsOpen(now)) return "Có dự báo trong giờ công viên mở cửa.";
    const hour = Number(Live.jstTime(now).slice(0, 2));
    const reference = data.parkCurve[code(hour)]?.wMedian;
    if (!(reference > 0)) return "Cần thêm mẫu giờ " + hourLabel(hour) + " để dự báo.";
    return "Đang chờ số Bây giờ để dự báo.";
  }

  function settings(now) {
    const today = forecast(now);
    const requested = modeChoice || (Live.jstDate(now) >= TRIP_DATE ? "forecast" : "usual");
    const mode = requested === "forecast" && !today ? "holiday" : requested;
    return { requested, mode, field: mode === "holiday" ? "p75" : "wMedian", minute: Schedule.minutes(Live.jstTime(now)),
      today, live: navigator.onLine && Live.isFresh(now), factor: mode === "forecast" ? today.factor : 1 };
  }

  function fitted(row, view, hour) {
    if (!row || (view.mode === "forecast" && (hour < Math.floor(view.today.minute / 60) || hour * 60 >= view.today.closes))) return null;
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
    return {
      minutes: forecast ? (rows.length ? median(hours.map(hour => fitted(ride.hours[code(hour)], view, hour))) : null)
        : fitted(baseline, view),
      days: forecast ? sampleDays(rows) : baseline?.days ?? sampleDays(rows),
      golden: !forecast && baseline?.golden,
      redAlert: forecast ? rows.some(row => row.redAlert) : baseline?.redAlert
    };
  }

  function liveChip(ride, view) {
    const activity = ATTRACTIONS[ride.key] ?? { id: ride.id };
    let wait = view.live ? Live.wait(activity) : null;
    let variant = "";
    if (wait && ride.key === "jaws" && wait.status !== "OPERATING") {
      const redAlert = Live.wait({ id: activity.redAlertId });
      if (redAlert.status === "OPERATING") {
        wait = redAlert;
        variant = " · Red Alert";
      }
    }
    const label = wait?.minutes != null ? " " + roundMinutes(wait.minutes) + "′" : wait?.status ? ": " + wait.label.toLowerCase() : " —";
    const chip = node("span", "Bây giờ" + label + variant);
    chip.className = "stats-live";
    chip.dataset.available = String(Boolean(wait?.status));
    if (!wait?.status) chip.title = "Chưa có dữ liệu trực tiếp";
    return chip;
  }

  function expressTimes(visit) {
    return visit?.timedStart ? [Schedule.minutes(visit.timedStart), Schedule.minutes(visit.timedEnd)] : null;
  }

  function drawTable(id, columns, rides, readCell, view, ratio) {
    const head = node("thead");
    const headings = node("tr");
    const hourly = id === "stats-hour-table";
    if (hourly) {
      const name = node("th", "Trò");
      name.scope = "col";
      headings.append(name);
    }
    for (const column of columns) {
      const th = node("th", column.label);
      th.scope = "col";
      th.classList.toggle("stats-past", view.mode === "forecast" && column.end * 60 <= view.minute);
      if (!hourly) th.append(node("span", hourLabel(column.start) + "–" + hourLabel(column.end)));
      if (column.start * 60 <= view.minute && view.minute < column.end * 60) {
        th.setAttribute("aria-current", "time");
        const current = node("span", "Hiện tại");
        current.className = "stats-current";
        th.append(current);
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
        const label = node("span", ride.name);
        const heading = node("span");
        heading.className = "stats-ride-heading";
        heading.append(label, liveChip(ride, view));
        name.replaceChildren(heading);
        title.append(name);
        body.append(title);
      }
      for (const column of columns) {
        const { minutes, days, golden: lowWait, redAlert } = readCell(ride, column);
        const shown = minutes === null ? null : roundMinutes(minutes);
        const ticket = expressWindow && expressWindow[0] < column.end * 60 && expressWindow[1] > column.start * 60;
        const golden = minutes !== null && days >= MINIMUM_DAYS && lowWait;
        const expressWait = ticket && minutes !== null ? roundMinutes(Schedule.estimateExpress(minutes, ratio)) : null;
        const cell = node("td");
        const past = view.mode === "forecast" && column.end * 60 <= view.minute;
        const alertCell = !hourly && ride.key === "jaws" && column.key === "evening" && !past;
        const sparse = minutes !== null && (days === null || days < MINIMUM_DAYS);
        cell.classList.toggle("stats-past", past);
        cell.classList.toggle("stats-sparse", sparse);
        cell.dataset.heat = shown === null ? "empty" : crowdLevel(shown).tone;
        const regular = node("span", shown === null ? (alertCell ? "Chưa có mẫu" : "—") : shown + "′");
        regular.className = "stats-regular";
        if (minutes === null) regular.classList.add("stats-no-wait");
        if (ticket || golden) {
          const marks = node("span", (ticket ? "🎫" : "") + (golden ? "★" : ""));
          marks.className = "stats-marks";
          marks.setAttribute("aria-hidden", "true");
          regular.append(marks);
        }
        cell.append(regular);
        if (expressWait !== null) {
          const estimate = node("span", "Express ~" + expressWait + "′");
          estimate.className = "stats-express";
          cell.append(estimate);
        }
        const redAlertLabel = redAlert ? "Red Alert" : alertCell ? (minutes === null ? "Red Alert" : "Red Alert · chưa có mẫu") : "";
        if (redAlertLabel) {
          const variant = node("span", redAlertLabel);
          variant.className = "stats-variant";
          cell.append(variant);
        }
        const regularLabel = past ? ", khung đã qua" : shown === null ? ", chưa có mẫu" : ", khoảng " + shown + " phút hàng thường";
        cell.setAttribute("aria-label", column.label + regularLabel
          + (ticket ? ", có khung vé Express" : "") + (expressWait === null ? "" : ", Express ước tính " + expressWait + " phút")
          + (redAlertLabel ? ", " + redAlertLabel : "") + (golden ? ", giờ chờ thấp hơn thường lệ" : ""));
        row.append(cell);
      }
      body.append(row);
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
        if (visit.timedStart && Schedule.EXPRESS_RIDES[visit.id]?.includes(key) && !express.has(key)) express.set(key, visit);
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
    if (ends < PARK_TIMES.last) gaps.push({ origin, next: trip.gate, start: ends, end: PARK_TIMES.last });
    return gaps;
  }

  function opportunities(trip, view) {
    const firstMinute = view.mode === "forecast" ? view.today.minute : PARK_TIMES.first;
    const gaps = freeTime(trip, firstMinute);
    const rides = new Map(data.rides.map(ride => [ride.key, ride]));
    const candidates = trip.candidates.filter(place => rides.has(place.key));
    return WINDOWS.map(window => {
      const best = new Map();
      for (const gap of gaps) {
        const start = Math.max(gap.start, window.start);
        const end = Math.min(gap.end, window.end, view.mode === "forecast" ? view.today.closes : PARK_TIMES.last);
        if (end <= start) continue;
        const straight = Walkways.minutes(gap.origin, gap.next, trip.walkFactor);
        for (const place of candidates) {
          if (place.restrictedArea !== (gap.origin.restrictedArea ?? "")) continue;
          const ride = rides.get(place.key);
          const worst = Math.max(...Object.values(ride.hours).map(row => Math.round(row[view.field] * view.factor)));
          const outbound = Walkways.minutes(gap.origin, place, trip.walkFactor);
          const onward = Walkways.minutes(place, gap.next, trip.walkFactor);
          const walk = outbound + onward;
          for (const hour of HOURS) {
            const arrival = Math.max(hour * 60, start + outbound);
            if (arrival >= (hour + 1) * 60 || arrival >= end) continue;
            const wait = fitted(ride.hours[code(hour)], view, hour);
            if (wait === null || (view.mode === "forecast" && place.liveDown && hour === Math.floor(view.today.minute / 60))) continue;
            const saved = worst - wait;
            const cost = walk + wait + place.dwell;
            if (arrival + wait + place.dwell + onward > end || saved <= 0
                || Schedule.overlapsWindow(arrival, arrival + wait + place.dwell, trip.windows)) continue;
            const option = { ride, window, arrival, outbound, onward, saved, cost, origin: gap.origin.shortName,
              score: saved - Math.max(0, walk - straight) };
            const prior = best.get(place.key);
            if (option.score > 0 && (!prior || compareOptions(option, prior) < 0)) best.set(place.key, option);
          }
        }
      }
      return { window, options: [...best.values()].sort(compareOptions).slice(0, 2) };
    });
  }

  function compareOptions(a, b) {
    return b.score - a.score || a.cost - b.cost || a.arrival - b.arrival;
  }

  function suggestion(option) {
    const item = node("li");
    const { window, ride, arrival, outbound, onward, saved, origin } = option;
    const duration = minutes => roundMinutes(minutes) ? "khoảng " + roundMinutes(minutes) + " phút" : "dưới 5 phút";
    const from = outbound ? "Đi bộ " + duration(outbound) + " từ " + origin : "Ngay tại " + origin;
    item.append(node("strong", window.label + " · " + Schedule.clock(arrival) + " · " + ride.name));
    item.append(node("p", "Đỡ chờ " + duration(saved) + " so với giờ đông nhất. " + from
      + (onward ? ", thêm " + duration(onward) + " đi bộ tới chặng kế." : ".")));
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
          .map(hour => ({ hour, rate: ride?.hours[code(hour)]?.downRate }))
          .filter(({ rate }) => rate >= 0.25).sort((a, b) => b.rate - a.rate)[0];
        return current ? [{ ride, visit, ...current }] : [];
      });
    }).sort((a, b) => b.rate - a.rate).slice(0, 2);
  }

  function renderQuick(trip, view, rows) {
    const parent = byId("stats-quick");
    const detailsOpen = parent.querySelector("details")?.open ?? false;
    parent.replaceChildren();
    const historical = { mode: "usual", field: "wMedian", factor: 1 };
    // Compare the same route rides in all four blocks, so a sparse block cannot win by omission.
    const comparable = rows.filter(row => row.onRoute).map(({ ride }) => BLOCKS.map(block => blockStats(ride, block, historical)))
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

    const groups = opportunities(trip, view).filter(group => group.options.length);
    const picks = groups.map(group => group.options[0]).sort(compareOptions);
    const list = node("ul");
    list.append(...picks.slice(0, 3).map(suggestion));
    if (picks.length) parent.append(list);
    else parent.append(node("p", "Chưa có gợi ý vừa khoảng trống và khớp các mốc trong lịch."));
    if (groups.length > 3 || groups.some(group => group.options.length > 1)) {
      const details = node("details");
      details.open = detailsOpen;
      details.append(node("summary", "Xem gợi ý theo từng khoảng trống"));
      const all = node("ul");
      all.append(...groups.flatMap(group => group.options.map(suggestion)));
      details.append(all);
      parent.append(details);
    }
    for (const { ride, visit, hour, rate } of risks(trip)) {
      const warning = node("p", ride.name + " từng tạm dừng ở khung " + hourLabel(hour) + " trong "
        + Math.round(rate * 100) + "% số ngày có quan sát. "
        + (visit.timedStart ? "Kiểm tra giờ chờ trực tiếp trước đầu khung vé " + visit.timedStart + "."
          : "Kiểm tra trạng thái trong tab Lịch trình trước khi đi."));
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
    drawTable("stats-table", BLOCKS, rows, (ride, block) => blockStats(ride, block, view), view, trip.ratio);
    if (byId("stats-hourly").open) {
      const columns = HOURS.map(hour => ({ label: hourLabel(hour), start: hour, end: hour + 1 }));
      drawTable("stats-hour-table", columns, rows, (ride, column) => {
        const hour = ride.hours[code(column.start)];
        return { minutes: fitted(hour, view, column.start), days: hour?.days ?? null, redAlert: hour?.redAlert };
      }, view, trip.ratio);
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
    if (!available) return;

    const view = displayedView = settings(now);
    for (const button of document.querySelectorAll("[data-stats-mode]")) {
      const selected = button.dataset.statsMode === view.requested;
      button.setAttribute("aria-pressed", String(selected));
      if (button.dataset.statsMode === "forecast") button.disabled = !view.today && !selected;
    }
    const fallback = view.requested === "forecast" && !view.today;
    const note = byId("stats-mode-note");
    note.dataset.fallback = String(fallback);
    if (fallback) {
      note.textContent = "Tạm xem mức Ngày lễ đông. " + forecastAvailability(now);
    } else if (view.mode === "forecast") {
      const change = Math.round((view.factor - 1) * 100);
      const crowd = change ? "Giờ chờ " + (change > 0 ? "cao" : "thấp") + " hơn thường khoảng " + Math.abs(change) + "%."
        : "Giờ chờ gần như ngày thường.";
      note.textContent = "Ước tính các khung còn lại theo giờ chờ bây giờ. " + crowd;
    } else if (view.mode === "holiday") {
      note.textContent = "Mức chờ khi đông như ngày lễ." + (data.days < MINIMUM_DAYS ? " Mẫu còn ít nên số có thể gần với Ngày thường." : "");
    } else {
      note.textContent = "Mức chờ thường thấy trong các ngày đã thu.";
    }
    const today = byId("stats-modes").querySelector('[data-stats-mode="forecast"]');
    today.title = today.disabled ? forecastAvailability(now) : "";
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
        if (button && !button.disabled) {
          modeChoice = button.dataset.statsMode;
          render();
        }
      });
    }
    render();
    load();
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
