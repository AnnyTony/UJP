"use strict";

const Schedule = (() => {
  const WALK_SPEED = 65;
  const LAKE_FACTOR = 1.35;
  const PARK_END = 22 * 60;
  const GATE_OPEN_ESTIMATE = 8 * 60;
  const NINTENDO_READY = 10 * 60 + 20;
  const WONDERLAND_LATEST = 10 * 60 + 10;
  const EXPRESS_RIDES = { 3: ["mario", "yoshi"], 4: ["mine"], 5: ["forbidden"], 7: ["jaws"], 8: ["blast", "mayhem"] };
  const EXPRESS_SOURCE = Object.fromEntries(Object.entries(EXPRESS_RIDES).map(([id, rides]) => [id, rides[0]]));
  const DWELL = { 3: 45, 4: 15, 7: 15, 8: 30, 12: 20, 13: 45 };
  const MAX_TRIM_SHORTFALL = 15;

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

  function estimateExpress(standby, ratio) {
    return standby == null ? 15 : clamp(Math.round(standby * ratio), 10, 25);
  }

  function timing(visit, waits, ratio) {
    const planStart = minutes(visit.time);
    const planEnd = minutes(visit.time.split("–")[1]);
    const hasExpress = Boolean(EXPRESS_SOURCE[visit.id]);
    const standby = waits[EXPRESS_SOURCE[visit.id]];
    const dwell = visit.dwellMinutes ?? DWELL[visit.id] ?? (Number.isFinite(planEnd) ? Math.max(0, planEnd - planStart) : 0);
    return {
      planStart, dwell, minDwell: Math.min(dwell, visit.minDwell ?? dwell),
      express: hasExpress ? estimateExpress(standby, ratio) : 0,
      appointment: visit.id === 9 || visit.id === 11 || visit.id === 13,
      meetAhead: visit.id === 11 ? 15 : 0,
      window: visit.timedStart ? [minutes(visit.timedStart), minutes(visit.timedEnd) - 1] : null
    };
  }

  function simulate(visits, request, config, cuts = new Map()) {
    let now = request.start + request.rest;
    let position = request.origin;
    let totalWalk = 0;
    let totalWait = 0;
    let breaches = 0;
    let totalLate = 0;
    let previousKey = request.origin?.key ?? "";
    const rows = [];

    for (const visit of visits) {
      const info = config.timings.get(visit.key);
      const inProgress = visit.key === request.inProgress;
      const walk = inProgress ? 0 : walking(position, visit, config.crowded);
      const arrival = now + walk;
      const row = { key: visit.key, id: visit.id, original: visit.time, originalStart: info.planStart,
        walk, arrival, express: info.express, dwell: info.dwell, gateQueue: 0, gap: 0, previousKey };
      let start = arrival;
      let minDwell = info.minDwell;
      if (inProgress) {
        const elapsed = Math.max(0, request.start - info.planStart);
        row.express = Math.max(0, info.express - elapsed);
        row.dwell = Math.max(0, info.dwell - Math.max(0, elapsed - info.express));
        minDwell = Math.max(0, info.minDwell - Math.max(0, elapsed - info.express));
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
        row.meetBy = deadline - info.meetAhead;
        row.late = Math.max(0, arrival - deadline);
        if (row.late) {
          rows.push({ ...row, excluded: true, reason: "late" });
          breaches++;
          totalLate += row.late;
          continue;
        }
        start = Math.max(start, open);
      }

      row.trim = Math.min(cuts.get(row.key) ?? 0, Math.max(0, row.dwell - minDwell));
      row.dwell -= row.trim;
      row.trimmable = Math.max(0, row.dwell - minDwell);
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
      previousKey = visit.key;
      rows.push(row);
    }
    return { rows, score: [breaches, totalWalk, totalWait, totalLate], walk: totalWalk };
  }

  function evaluate(order, request, config) {
    const cuts = new Map();
    let result = simulate(order, request, config, cuts);
    let segmentStart = 0;
    for (let index = 0; index < result.rows.length; index++) {
      const anchor = result.rows[index];
      if (!anchor.anchor) continue;
      const deficit = anchor.arrival - anchor.meetBy;
      const target = deficit > 0 && deficit <= MAX_TRIM_SHORTFALL ? anchor.meetBy : anchor.deadline;
      const missing = anchor.arrival - target;
      if (missing > 0 && missing <= MAX_TRIM_SHORTFALL) {
        const trial = new Map(cuts);
        let remaining = missing;
        for (let before = index - 1; before >= segmentStart && remaining; before--) {
          const row = result.rows[before];
          if (row.excluded || !row.trimmable) continue;
          const trim = Math.min(remaining, row.trimmable);
          trial.set(row.key, (trial.get(row.key) ?? 0) + trim);
          remaining -= trim;
        }
        if (!remaining) {
          const revised = simulate(order, request, config, trial);
          if (revised.rows[index].arrival <= target) {
            for (const [key, cut] of trial) cuts.set(key, cut);
            result = revised;
          }
        }
      }
      segmentStart = index + 1;
    }

    const active = result.rows.filter(row => !row.excluded);
    let inversions = 0;
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        if (config.order.get(active[i].key) <= config.order.get(active[j].key)) continue;
        inversions++;
        if (!active[i].anchor) active[i].moved = true;
        if (!active[j].anchor) active[j].moved = true;
      }
    }
    result.score.splice(1, 0, inversions);
    return result;
  }

  function better(candidate, best) {
    if (!best) return true;
    const difference = candidate.score.findIndex((score, index) => score !== best.score[index]);
    return difference >= 0 && candidate.score[difference] < best.score[difference];
  }

  function optimize(visits, request, { waits, finished, crowded, gateArrival }) {
    const ratio = waitRatio(finished);
    const timings = new Map(visits.map(visit => [visit.key, timing(visit, waits, ratio)]));
    const order = new Map(visits.map((visit, index) => [visit.key, index]));
    const config = { timings, order, crowded, gateArrival, nintendo: visits.find(visit => visit.id === 3) ?? STOPS.find(stop => stop.id === 3) };
    const morning = visits.filter(visit => visit.id <= 5);
    const fixed = visits.filter(visit => visit.id > 5 && (timings.get(visit.key).window || timings.get(visit.key).appointment))
      .sort((a, b) => timings.get(a.key).planStart - timings.get(b.key).planStart);
    const flexible = visits.filter(visit => visit.id > 5 && !fixed.includes(visit));

    // Chỉ đánh đổi thứ tự quen thuộc khi tuyến khác giữ được nhiều mốc hơn.
    const baseline = evaluate(visits, request, config);
    let best = baseline;
    function search(order, lockIndex, remaining) {
      if (lockIndex === fixed.length && remaining.length === 0) {
        const candidate = evaluate([...morning, ...order], request, config);
        if (better(candidate, best)) best = candidate;
        return;
      }
      if (lockIndex < fixed.length) search([...order, fixed[lockIndex]], lockIndex + 1, remaining);
      for (const visit of remaining) {
        search([...order, visit], lockIndex, remaining.filter(item => item !== visit));
      }
    }
    search([], 0, flexible);
    const protectedAnchor = best.rows.find(row => row.anchor && !row.excluded
      && baseline.rows.some(original => original.key === row.key && original.excluded));
    for (const row of best.rows) {
      if (row.moved && protectedAnchor) row.movedFor = protectedAnchor.key;
      if (row.reason !== "late" || ![9, 11].includes(row.id)) continue;
      const target = fixed.find(visit => visit.key === row.key);
      const earlier = fixed.filter(visit => timings.get(visit.key).planStart < row.originalStart);
      row.earliest = simulate([...morning, ...earlier, target], request, config).rows.at(-1).arrival;
    }
    return best;
  }

  return { optimize, minutes, clock, distance, EXPRESS_SOURCE, EXPRESS_RIDES, estimateExpress, waitRatio };
})();
