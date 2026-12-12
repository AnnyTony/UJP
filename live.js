"use strict";

const Live = (() => {
  const url = "https://api.themeparks.wiki/v1/entity/47f61fac-7586-41ac-ae80-61c9257cf33e/live";
  const hoursUrl = "https://api.themeparks.wiki/v1/entity/47f61fac-7586-41ac-ae80-61c9257cf33e/schedule";
  const key = "ujp-live:" + new URL(".", location.href).pathname;
  const hoursKey = key + ":hours";
  const interval = 5 * 60 * 1000;
  const clock = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Tokyo", hourCycle: "h23", hour: "2-digit", minute: "2-digit"
  });
  const calendar = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit"
  });
  const statusLabels = {
    OPERATING: "Đang mở", CLOSED: "Đóng cửa", DOWN: "Tạm dừng", REFURBISHMENT: "Bảo trì"
  };

  let cache = readCache();
  let hoursCache = readCache(hoursKey);
  let loadingHours = false;
  let byId = new Map();
  let byName = new Map();
  let controller = null;
  let failure = "";
  let connectionCheck = 0;
  let lastNotice = "";
  let onChange = () => {};
  indexData();

  function readCache(storageKey = key) {
    try { return JSON.parse(localStorage.getItem(storageKey)) ?? {}; }
    catch { return {}; }
  }

  function syncCache() {
    const stored = readCache();
    if ((stored.attemptedAt ?? 0) > (cache.attemptedAt ?? 0)) cache.attemptedAt = stored.attemptedAt;
    if ((stored.retryUntil ?? 0) > (cache.retryUntil ?? 0)) cache.retryUntil = stored.retryUntil;
    if (stored.fetchedAt > (cache.fetchedAt ?? 0) && Array.isArray(stored.response?.liveData)) {
      cache.response = stored.response;
      cache.fetchedAt = stored.fetchedAt;
      failure = "";
      indexData();
    }
  }

  function saveCache() {
    try { localStorage.setItem(key, JSON.stringify(cache)); }
    catch { /* Vẫn dùng được dữ liệu trong phiên hiện tại. */ }
  }

  function normalized(value) {
    return typeof value === "string"
      ? value.toLowerCase().replace(/[™®]/g, "").normalize("NFKD").replace(/[^a-z0-9]/g, "")
      : "";
  }

  function indexData() {
    const entries = Array.isArray(cache.response?.liveData) ? cache.response.liveData : [];
    byId = new Map(entries.filter(item => item?.id).map(item => [item.id, item]));
    byName = new Map(entries.filter(item => item?.name).map(item => [normalized(item.name), item]));
  }

  function entity(activity) {
    if (activity.id) return byId.get(activity.id);
    if (activity.fallbackName) return byName.get(normalized(activity.fallbackName));
    return undefined;
  }

  function jstTime(epoch) { return clock.format(epoch); }

  function jstDate(epoch = Date.now()) {
    const parts = Object.fromEntries(calendar.formatToParts(epoch).map(({ type, value }) => [type, value]));
    return [parts.year, parts.month, parts.day].join("-");
  }

  function performances(activity, date) {
    const schedule = entity(activity)?.showtimes;
    if (!Array.isArray(schedule)) return [];
    const slots = schedule.filter(item => item && (!item.type || item.type === "PERFORMANCE_TIME"))
      .map(item => ({ start: Date.parse(item.startTime), end: Date.parse(item.endTime) }))
      .filter(slot => Number.isFinite(slot.start) && jstDate(slot.start) === date);
    return [...new Map(slots.map(slot => [slot.start, slot])).values()].sort((a, b) => a.start - b.start);
  }

  function showtimes(activity, date) {
    return performances(activity, date).map(slot => slot.start);
  }

  function performanceDay(activity, now, duration = 0) {
    const slots = performances(activity, jstDate(now));
    const upcoming = slots.filter(slot => slot.start > now);
    const latest = slots[slots.length - upcoming.length - 1];
    const estimated = latest && !(latest.end > latest.start);
    const end = estimated ? latest.start + duration * 60000 : latest?.end;
    const current = now < end ? { ...latest, end, estimated } : null;
    return { latest, current, next: upcoming[0], remaining: upcoming.length };
  }

  function parkHours(date) {
    const park = cache.response;
    const hours = park?.operatingHours ?? park?.schedule;
    const forDate = item => item?.date === date && (!item.type || item.type === "OPERATING");
    return (Array.isArray(hours) ? hours.find(forDate) : null)
      ?? (Array.isArray(hoursCache.days) ? hoursCache.days.find(forDate) : null);
  }

  function opening(date) {
    const opens = Date.parse(parkHours(date)?.openingTime);
    return Number.isFinite(opens) && jstDate(opens) === date ? jstTime(opens) : "";
  }

  function parkIsOpen(now = Date.now()) {
    const hours = parkHours(jstDate(now));
    const opens = Date.parse(hours?.openingTime);
    const closes = Date.parse(hours?.closingTime);
    if (Number.isFinite(opens) && now < opens) return false;
    if (Number.isFinite(closes) && now >= closes) return false;
    const hour = Number(jstTime(now).slice(0, 2));
    return hour >= 8 && hour < 22;
  }

  function closing(date) {
    const closes = Date.parse(parkHours(date)?.closingTime);
    return Number.isFinite(closes) && jstDate(closes) === date ? jstTime(closes) : "";
  }

  function isFresh(now = Date.now()) {
    return navigator.onLine && !failure && Boolean(cache.fetchedAt)
      && now - cache.fetchedAt < interval && jstDate(now) === jstDate(cache.fetchedAt);
  }

  function wait(activity) {
    const item = entity(activity);
    const minutes = activity.noQueue ? null : standby(item);
    return { minutes, status: item?.status, label: statusLabels[item?.status] ?? "Chưa có dữ liệu" };
  }

  function standby(item) {
    const time = item?.queue?.STANDBY?.waitTime;
    return item?.status === "OPERATING" && Number.isFinite(time) && time >= 0 ? time : null;
  }

  function rankableWaits() {
    const catalog = new Map();
    for (const [key, activity] of Object.entries(ATTRACTIONS)) {
      const match = entity(activity);
      if (match?.id) catalog.set(match.id, key);
    }
    return Array.from(byId.values()).flatMap(item => {
      const minutes = standby(item);
      const key = catalog.get(item.id);
      if (minutes === null || typeof item.name !== "string" || !item.name.trim()) return [];
      return [{ id: item.id, key, name: item.name, type: item.entityType, minutes, old: !isFresh() }];
    });
  }

  function describe(activity, now = Date.now(), show = false, duration = 0) {
    const data = wait(activity);
    const old = Boolean(cache.fetchedAt) && !isFresh(now);
    const date = jstDate(now);
    const day = performanceDay(activity, now, duration);
    const next = day.latest?.start === now ? now : day.next?.start;
    const ended = day.latest && !day.current && next == null && day.latest.start < now;
    const badge = (label, short, reason, listLabel = "") => ({ ...data, label, short, reason, listLabel, old, next });
    if (data.status === "DOWN") return badge("Tạm dừng", "Tạm dừng", "Có thể mở lại trong ngày.");
    if (data.status === "REFURBISHMENT") return badge("Đóng để bảo trì", "Bảo trì", "");
    if (ended && data.minutes == null) return badge("Đã hết suất hôm nay", "Hết suất", "");
    if (data.status === "CLOSED") {
      const hours = parkHours(date);
      const opens = Date.parse(hours?.openingTime);
      const closes = Date.parse(hours?.closingTime);
      if (now >= closes) return badge("Đã hết giờ hoạt động", "Hết giờ", "Công viên đóng cửa lúc " + jstTime(closes) + " giờ Nhật.", "Hết giờ " + jstTime(closes));
      if (now < opens) return badge("Chưa tới giờ mở cổng", "Chưa mở", "Công viên mở lúc " + jstTime(opens) + " giờ Nhật.", "Mở " + jstTime(opens));
      if (next != null) return badge("Chưa tới giờ diễn", "Chưa mở", "");
      if (Number.isFinite(opens) && Number.isFinite(closes)) {
        return badge("Đóng trong giờ công viên mở", "Đóng", "Kiểm tra giờ mở lại trong app USJ.", "Đóng giữa ngày");
      }
      return badge("Đang đóng", "Đóng", "Kiểm tra giờ mở lại trong app USJ.");
    }
    if (activity.noQueue) return badge("Tham quan · Không có số giờ chờ", "", "");
    return badge(show && data.status === "OPERATING" ? "Có diễn" : data.label, "", "");
  }

  function summary({ label = false } = {}) {
    const problem = navigator.onLine ? failure : "Mất kết nối mạng";
    if (cache.fetchedAt) {
      const date = jstDate(cache.fetchedAt);
      const day = date === TRIP_DATE ? "" : " " + date.slice(8) + "/" + date.slice(5, 7);
      if (isFresh()) return (label ? "Giờ chờ trực tiếp lúc " : "Cập nhật lúc ") + jstTime(cache.fetchedAt) + " giờ Nhật" + day;
      const saved = "Giờ chờ đã lưu lúc " + jstTime(cache.fetchedAt) + " giờ Nhật" + day;
      return problem ? problem + " · " + saved : saved;
    }
    return problem || "Đang lấy giờ chờ công viên…";
  }

  function notify() {
    lastNotice = summary();
    onChange();
  }

  function retryDeadline(header, now) {
    const seconds = header && Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) return now + seconds * 1000;
    const date = Date.parse(header);
    return Number.isFinite(date) ? date : now + interval;
  }

  async function refresh(connectionChanged) {
    syncCache();
    if (summary() !== lastNotice) notify();
    const now = Date.now();
    const retryConnection = connectionChanged && now - connectionCheck >= 30000;
    const retryInterval = isFresh(now) ? interval : 60000;
    if (!navigator.onLine || document.hidden || controller || now < (cache.retryUntil ?? 0)
        || (!retryConnection && now - (cache.attemptedAt ?? 0) < retryInterval)) return;
    if (retryConnection) connectionCheck = now;

    const request = new AbortController();
    controller = request;
    cache.attemptedAt = now;
    saveCache();
    const timeout = setTimeout(() => request.abort(), 12000);
    try {
      const response = await fetch(url, { cache: "no-store", signal: request.signal });
      if (!response.ok) {
        const retry = response.headers.get("Retry-After");
        if (retry || response.status === 429) {
          cache.retryUntil = retryDeadline(retry, Date.now());
          saveCache();
        }
        failure = "Chưa tải được giờ chờ từ USJ";
      } else {
        const payload = await response.json();
        if (!Array.isArray(payload?.liveData) || !payload.liveData.some(item => item?.id && item.status)) {
          throw new Error("Phản hồi giờ chờ thiếu dữ liệu");
        }
        cache = { attemptedAt: now, fetchedAt: Date.now(), response: payload };
        failure = "";
        indexData();
        saveCache();
      }
    } catch {
      if (!document.hidden) failure = navigator.onLine ? "Chưa tải được giờ chờ từ USJ" : "Mất kết nối mạng";
    } finally {
      clearTimeout(timeout);
      controller = null;
      notify();
    }
  }

  async function refreshHours() {
    const now = Date.now();
    const stored = readCache(hoursKey);
    if ((stored.attemptedAt ?? 0) > (hoursCache.attemptedAt ?? 0)) {
      hoursCache = stored;
      if (hoursCache.days) notify();
    }
    if (document.hidden || loadingHours || jstDate(now) === jstDate(hoursCache.fetchedAt ?? 0)
        || now - (hoursCache.attemptedAt ?? 0) < 60 * 60 * 1000) return;
    hoursCache.attemptedAt = now;
    loadingHours = true;
    const request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 10000);
    try {
      const response = await fetch(hoursUrl, { cache: "no-store", signal: request.signal });
      if (!response.ok) return;
      const payload = await response.json();
      if (!Array.isArray(payload.schedule) || !payload.schedule.length) return;
      hoursCache = { attemptedAt: now, fetchedAt: Date.now(), days: payload.schedule };
      notify();
    } catch { /* Giữ giờ đã lưu nếu mất mạng. */ }
    finally {
      clearTimeout(timeout);
      loadingHours = false;
      try { localStorage.setItem(hoursKey, JSON.stringify(hoursCache)); }
      catch { /* Dùng giờ trong phiên hiện tại. */ }
    }
  }

  function poll(connectionChanged = false) {
    const update = () => Promise.all([refresh(connectionChanged === true), refreshHours()]);
    if (navigator.locks && !document.hidden) {
      return navigator.locks.request(key, { ifAvailable: true }, lock => lock ? update() : undefined)
        .catch(update);
    }
    return update();
  }

  function start(render) {
    onChange = render;
    setInterval(poll, 15000);
    window.addEventListener("online", () => poll(true));
    window.addEventListener("offline", () => poll(true));
    window.addEventListener("pagehide", () => controller?.abort());
    window.addEventListener("pageshow", poll);
    window.addEventListener("storage", event => { if (event.key === key || event.key === hoursKey) poll(); });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) controller?.abort();
      else poll();
    });
    poll();
  }

  return { start, refresh: () => poll(), wait, rankableWaits, describe, performances, performanceDay, showtimes, opening, closing, parkIsOpen, jstTime, jstDate, isFresh, summary,
    fetchedAt: () => cache.fetchedAt ?? 0, offline: () => !navigator.onLine || failure === "Mất kết nối mạng" };
})();
