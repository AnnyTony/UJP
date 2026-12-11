"use strict";

const ParkWeather = (() => {
  const CACHE = "ujp-usj-weather-v1";
  const INTERVAL = 30 * 60000;
  const MAX_SAVED_AGE = 24 * 60 * 60000;
  const [lat, lon] = MAP_CENTER;
  const endpoint = "https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon
    + "&current=temperature_2m,weather_code&timezone=Asia%2FTokyo&forecast_days=1";
  const conditions = [
    { codes: [0, 1], icon: "☀️", label: "Trời quang" },
    { codes: [2], icon: "⛅", label: "Có mây" },
    { codes: [3], icon: "☁️", label: "Nhiều mây" },
    { codes: [45, 48], icon: "🌫️", label: "Sương mù" },
    { codes: [51, 53, 55, 56, 57], icon: "🌦️", label: "Mưa phùn" },
    { codes: [61, 63, 65, 66, 67, 80, 81, 82], icon: "🌧️", label: "Có mưa" },
    { codes: [71, 73, 75, 77, 85, 86], icon: "❄️", label: "Có tuyết" },
    { codes: [95, 96, 99], icon: "⛈️", label: "Có dông" }
  ];
  let sample;
  let lastAttempt = -Infinity;
  let loading = false;
  let failed = false;

  function valid(value) {
    return Number.isFinite(value?.temperature) && Number.isInteger(value.code) && Number.isFinite(value.observedAt);
  }

  function render() {
    const value = document.getElementById("weather-current");
    const icon = document.getElementById("weather-icon");
    const age = document.getElementById("weather-age");
    const usable = valid(sample) && Date.now() - sample.observedAt <= MAX_SAVED_AGE;
    const condition = usable ? conditions.find(item => item.codes.includes(sample.code)) : null;
    icon.hidden = !condition;
    icon.textContent = condition?.icon ?? "";
    value.textContent = usable
      ? Math.round(sample.temperature) + "°C" + (condition ? " · " + condition.label : "")
      : loading ? "Đang tải…" : "Chưa có dữ liệu";
    age.hidden = !usable || (!failed && navigator.onLine && Date.now() - sample.observedAt <= INTERVAL * 2);
    if (!age.hidden) {
      const day = Live.jstDate(sample.observedAt);
      age.textContent = "Đã lưu " + Live.jstTime(sample.observedAt) + " " + day.slice(8) + "/" + day.slice(5, 7);
    }
  }

  async function refresh(force = false) {
    if (document.hidden || loading) return;
    if (!navigator.onLine) {
      render();
      return;
    }
    if (!force && Date.now() - lastAttempt < INTERVAL) return;
    lastAttempt = Date.now();
    loading = true;
    render();
    const request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 6000);
    try {
      const response = await fetch(endpoint, { cache: "no-store", signal: request.signal });
      if (!response.ok) throw new Error("Không lấy được thời tiết USJ");
      const payload = await response.json();
      const current = payload?.current;
      const next = { temperature: current?.temperature_2m, code: current?.weather_code,
        observedAt: Date.parse(current?.time + ":00+09:00") };
      if (!valid(next)) throw new Error("Dữ liệu thời tiết thiếu");
      sample = next;
      failed = false;
      try { localStorage.setItem(CACHE, JSON.stringify(sample)); } catch { /* Dùng trong phiên hiện tại. */ }
    } catch {
      failed = true;
    } finally {
      clearTimeout(timeout);
      loading = false;
      render();
    }
  }

  function start() {
    try { sample = JSON.parse(localStorage.getItem(CACHE)); } catch { /* Đọc lại từ API khi có mạng. */ }
    render();
    refresh();
    setInterval(refresh, INTERVAL);
    window.addEventListener("online", () => refresh(true));
    window.addEventListener("offline", render);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  }

  return { start };
})();
