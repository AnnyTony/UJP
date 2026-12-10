"use strict";

const Live = (() => {
  const url = "https://api.themeparks.wiki/v1/entity/47f61fac-7586-41ac-ae80-61c9257cf33e/live";
  const key = "ujp-live:" + new URL(".", location.href).pathname;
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
  let byId = new Map();
  let byName = new Map();
  let controller = null;
  let failure = "";
  let lastNotice = "";
  let onChange = () => {};
  indexData();

  function readCache() {
    try { return JSON.parse(localStorage.getItem(key)) ?? {}; }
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

  function opening(date) {
    const park = cache.response;
    const hours = park?.operatingHours ?? park?.schedule;
    if (!Array.isArray(hours)) return "";
    const entry = hours.find(item => item?.date === date && (!item.type || item.type === "OPERATING"));
    const opens = Date.parse(entry?.openingTime);
    return Number.isFinite(opens) && jstDate(opens) === date ? jstTime(opens) : "";
  }

  function isFresh(now = Date.now()) {
    return navigator.onLine && !failure && Boolean(cache.fetchedAt)
      && now - cache.fetchedAt < interval && jstDate(now) === jstDate(cache.fetchedAt);
  }

  function wait(activity) {
    const item = entity(activity);
    const time = item?.queue?.STANDBY?.waitTime;
    const minutes = item?.status === "OPERATING" && Number.isFinite(time) && time >= 0 ? time : null;
    return { minutes, status: item?.status, label: statusLabels[item?.status] ?? "Chưa có dữ liệu" };
  }

  function summary() {
    if (cache.fetchedAt) {
      const date = jstDate(cache.fetchedAt);
      const day = date === TRIP_DATE ? "" : " " + date.slice(8) + "/" + date.slice(5, 7);
      if (isFresh()) return "Cập nhật lúc " + jstTime(cache.fetchedAt) + " giờ Nhật" + day;
      return "Dữ liệu cũ lúc " + jstTime(cache.fetchedAt) + " giờ Nhật" + day;
    }
    if (!navigator.onLine) return "Ngoại tuyến · Chưa có giờ chờ đã lưu";
    return failure || "Đang lấy giờ chờ công viên…";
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

  async function refresh() {
    syncCache();
    if (summary() !== lastNotice) notify();
    const now = Date.now();
    if (!navigator.onLine || document.hidden || controller
        || now < Math.max((cache.attemptedAt ?? 0) + interval, cache.retryUntil ?? 0)) return;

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
        failure = response.status === 429 ? "Nguồn giờ chờ đang giới hạn yêu cầu" : "Chưa tải được giờ chờ";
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
      if (!document.hidden && navigator.onLine) failure = "Chưa tải được giờ chờ";
    } finally {
      clearTimeout(timeout);
      controller = null;
      notify();
    }
  }

  function poll() {
    if (navigator.locks && navigator.onLine && !document.hidden) {
      return navigator.locks.request(key, { ifAvailable: true }, lock => lock ? refresh() : undefined)
        .catch(refresh);
    }
    return refresh();
  }

  function start(render) {
    onChange = render;
    setInterval(poll, 15000);
    window.addEventListener("online", poll);
    window.addEventListener("offline", () => { controller?.abort(); notify(); });
    window.addEventListener("pagehide", () => controller?.abort());
    window.addEventListener("pageshow", poll);
    window.addEventListener("storage", event => { if (event.key === key) poll(); });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) controller?.abort();
      else poll();
    });
    poll();
  }

  return { start, wait, performances, showtimes, opening, jstTime, jstDate, isFresh, summary,
    fetchedAt: () => cache.fetchedAt ?? 0 };
})();
