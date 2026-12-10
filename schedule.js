"use strict";

const Schedule = (() => {
  const WALK_SPEED = 65;
  const LAKE_FACTOR = 1.35;
  const PARK_END = 22 * 60;
  const GATE_OPEN_ESTIMATE = 8 * 60;
  const NINTENDO_READY = 10 * 60 + 20;
  const WONDERLAND_LATEST = 10 * 60 + 10;
  const EXPRESS_SOURCE = { 3: "mario", 4: "mine", 5: "forbidden", 7: "jaws", 8: "blast" };
  const DWELL = { 3: 45, 4: 15, 5: 75, 7: 15, 8: 30, 10: 45, 12: 20, 13: 45 };

  function minutes(time) {
    const parts = /^(\d{2}):(\d{2})/.exec(time ?? "");
    return parts ? Number(parts[1]) * 60 + Number(parts[2]) : NaN;
  }

  function clock(minute) {
    const time = ((Math.round(minute) % 1440) + 1440) % 1440;
    return String(Math.floor(time / 60)).padStart(2, "0") + ":" + String(time % 60).padStart(2, "0");
  }

  function distance(a, b) {
    const radians = Math.PI / 180;
    const lat = (b.lat - a.lat) * radians;
    const lng = (b.lng - a.lng) * radians;
    const arc = Math.sin(lat / 2) ** 2
      + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(lng / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(arc)));
  }

  function walking(a, b, crowded) {
    if (!a) return 0;
    const estimate = distance(a, b) * LAKE_FACTOR / WALK_SPEED;
    // Khu kiểm vé và lối ra Hollywood tạo thêm đoạn đi bộ từ cổng đến Wonderland.
    const base = a.id === 1 && b.id === 2 ? Math.max(10, estimate) : estimate;
    return Math.ceil(base * (crowded ? 1.3 : 1));
  }

  function clamp(value, low, high) {
    return Math.max(low, Math.min(high, value));
  }

  function waitRatio(finished) {
    const samples = Object.values(finished)
      .filter(item => Number.isFinite(item.wait) && item.wait >= 0 && item.standby > 0)
      .map(item => item.wait / item.standby);
    if (!samples.length) return 0.2;
    return clamp(samples.reduce((sum, sample) => sum + sample, 0) / samples.length, 0.05, 0.5);
  }

  function timing(visit, waits, ratio) {
    const planStart = minutes(visit.time);
    const planEnd = minutes(visit.time.split("–")[1]);
    const hasExpress = Boolean(EXPRESS_SOURCE[visit.id]);
    const standby = waits[EXPRESS_SOURCE[visit.id]];
    const express = hasExpress ? (standby == null ? 15 : clamp(Math.round(standby * ratio), 10, 25)) : 0;
    return {
      planStart,
      dwell: DWELL[visit.id] ?? (Number.isFinite(planEnd) ? Math.max(0, planEnd - planStart) : 0),
      express,
      appointment: visit.id === 9 || visit.id === 11 || visit.id === 13,
      window: visit.timedStart ? [minutes(visit.timedStart), minutes(visit.timedEnd)] : null
    };
  }

  function simulate(visits, request, config) {
    let now = request.start + request.rest;
    let position = request.origin;
    let totalWalk = 0;
    let totalWait = 0;
    let breaches = 0;
    let totalLate = 0;
    const rows = [];

    for (const visit of visits) {
      const info = config.timings.get(visit.key);
      const inProgress = visit.key === request.inProgress;
      const walk = inProgress ? 0 : walking(position, visit, config.crowded);
      const arrival = now + walk;
      const row = { key: visit.key, id: visit.id, original: visit.time, originalStart: info.planStart,
        walk, arrival, express: info.express, dwell: info.dwell, gateQueue: 0, gap: 0 };
      let start = arrival;
      if (inProgress) {
        const elapsed = Math.max(0, request.start - info.planStart);
        row.express = Math.max(0, info.express - elapsed);
        row.dwell = Math.max(0, info.dwell - Math.max(0, elapsed - info.express));
      }

      if (visit.id === 1) {
        start = Math.max(arrival, GATE_OPEN_ESTIMATE, config.gateArrival ?? 0);
        row.gateQueue = clamp(25 - Math.max(0, start - (9 * 60 + 30)), 15, 25);
        row.dwell = 0;
      }
      if (visit.id === 2) {
        const latest = Math.min(WONDERLAND_LATEST, NINTENDO_READY - walking(visit, config.nintendo, config.crowded));
        if (arrival >= 10 * 60 + 5 || latest - arrival < 5) {
          rows.push({ ...row, excluded: true, reason: "wonderland" });
          continue;
        }
        row.dwell = Math.min(row.dwell, latest - arrival);
      }
      if (visit.id === 12) start = Math.max(arrival, info.planStart);

      if (info.appointment || info.window) {
        const [open, deadline] = info.window ?? [info.planStart, info.planStart];
        row.anchor = true;
        row.deadline = deadline;
        row.late = Math.max(0, arrival - deadline);
        if (row.late) {
          rows.push({ ...row, excluded: true, reason: "late" });
          breaches++;
          totalLate += row.late;
          continue;
        }
        start = Math.max(start, open);
      }

      row.gap = Math.max(0, start - arrival);
      row.start = start;
      row.end = start + row.gateQueue + row.dwell + row.express;
      if (row.end > PARK_END) {
        rows.push({ ...row, excluded: true, reason: "closing", late: row.end - PARK_END });
        breaches++;
        totalLate += row.end - PARK_END;
        continue;
      }
      totalWalk += walk;
      totalWait += row.gap + row.gateQueue + row.express;
      now = row.end;
      position = visit;
      rows.push(row);
    }
    return { rows, score: [breaches, totalWalk, totalWait, totalLate], walk: totalWalk };
  }

  function better(candidate, best) {
    if (!best) return true;
    const difference = candidate.score.findIndex((score, index) => score !== best.score[index]);
    return difference >= 0 && candidate.score[difference] < best.score[difference];
  }

  function optimize(visits, request, { waits, finished, crowded, gateArrival }) {
    const ratio = waitRatio(finished);
    const timings = new Map(visits.map(visit => [visit.key, timing(visit, waits, ratio)]));
    const config = { timings, crowded, gateArrival, nintendo: visits.find(visit => visit.id === 3) ?? STOPS.find(stop => stop.id === 3) };
    const morning = visits.filter(visit => visit.id <= 5);
    const fixed = visits.filter(visit => visit.id > 5 && (timings.get(visit.key).window || timings.get(visit.key).appointment))
      .sort((a, b) => timings.get(a.key).planStart - timings.get(b.key).planStart);
    const flexible = visits.filter(visit => visit.id > 5 && !fixed.includes(visit));

    // Thử thứ tự gốc trước để giữ nguyên tuyến nếu các chi phí bằng nhau.
    let best = simulate(visits, request, config);
    function search(order, lockIndex, remaining) {
      if (lockIndex === fixed.length && remaining.length === 0) {
        const candidate = simulate([...morning, ...order], request, config);
        if (better(candidate, best)) best = candidate;
        return;
      }
      if (lockIndex < fixed.length) search([...order, fixed[lockIndex]], lockIndex + 1, remaining);
      for (const visit of remaining) {
        search([...order, visit], lockIndex, remaining.filter(item => item !== visit));
      }
    }
    search([], 0, flexible);
    for (const row of best.rows) {
      if (row.reason !== "late" || ![9, 11].includes(row.id)) continue;
      const target = fixed.find(visit => visit.key === row.key);
      const earlier = fixed.filter(visit => timings.get(visit.key).planStart < row.originalStart);
      row.earliest = simulate([...morning, ...earlier, target], request, config).rows.at(-1).arrival;
    }
    return best;
  }

  return { optimize, minutes, clock, distance, EXPRESS_SOURCE };
})();
