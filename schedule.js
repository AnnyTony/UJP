"use strict";

const Schedule = (() => {
  const PARK_END = PARK_TIMES.last;
  const EXPRESS_RIDES = { 3: ["mario", "yoshi"], 4: ["mine"], 5: ["forbidden"], 7: ["jaws"], 8: ["blast", "mayhem"] };
  const EXPRESS_SOURCE = Object.fromEntries(Object.entries(EXPRESS_RIDES).map(([id, rides]) => [id, rides[0]]));
  const MAX_TRIM_SHORTFALL = 15;

  function minutes(time) {
    const parts = /^(\d{2}):(\d{2})/.exec(time ?? "");
    return parts ? Number(parts[1]) * 60 + Number(parts[2]) : NaN;
  }

  function clock(minute) {
    if (!Number.isFinite(minute)) return "";
    const time = ((Math.round(minute) % 1440) + 1440) % 1440;
    return String(Math.floor(time / 60)).padStart(2, "0") + ":" + String(time % 60).padStart(2, "0");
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

  function timing(visit, waits, ratio, start) {
    const open = Number.isFinite(visit.eventStart) ? visit.eventStart : minutes(visit.timedStart);
    const planStart = visit.forecastStart ?? (Number.isFinite(open) ? open : start);
    const expressKeys = (EXPRESS_RIDES[visit.id] ?? []).filter(key => !visit.deferred?.includes(key));
    const standby = (visit.waitsFor ?? []).map(key => waits[key]).filter(Number.isFinite);
    const dwell = Math.max(0, visit.dwellMinutes ?? 15);
    const anchor = Number.isFinite(open);
    const meetAhead = visit.event === "parade" || visit.event === "christmas" ? 15 : visit.showExtra ? 5 : 0;
    const deadline = visit.timedEnd ? minutes(visit.timedEnd) - 1
      : open - (visit.event === "christmas" ? 0 : meetAhead);
    return {
      planStart, dwell, minDwell: Math.min(dwell, visit.minDwell ?? dwell), open, anchor, deadline,
      meetBy: visit.timedEnd ? deadline : open - meetAhead,
      express: expressKeys.length ? estimateExpress(waits[expressKeys[0]], ratio) : 0,
      standby: visit.extraWait ?? (standby.length ? Math.min(...standby) : visit.defaultWait ?? 0)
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
      const walk = inProgress ? 0 : Walkways.minutes(position, visit, config.crowded);
      const arrival = now + walk;
      const row = { key: visit.key, id: visit.id, originalStart: info.planStart,
        walk, arrival, express: info.express, standby: info.standby, dwell: info.dwell, gateQueue: 0, gap: 0, previousKey };
      let start = arrival;
      let minDwell = info.minDwell;
      if (inProgress) {
        const elapsed = Math.max(0, request.start - info.planStart);
        row.express = Math.max(0, info.express - elapsed);
        row.standby = Math.max(0, info.standby - elapsed);
        row.dwell = Math.max(0, info.dwell - Math.max(0, elapsed - info.express - info.standby));
        minDwell = Math.max(0, info.minDwell - Math.max(0, elapsed - info.express - info.standby));
      }

      if (visit.id === 1) {
        start = Math.max(arrival, config.gateArrival);
        row.gateQueue = Math.max(clamp(25 - Math.max(0, start - (PARK_TIMES.publishedOpen + 30)), 15, 25),
          (config.gateOpen ?? start) - start);
        row.dwell = 0;
      }
      if (visit.id === 2) {
        const latest = minutes(config.nintendo.timedStart) - 10 - Walkways.minutes(visit, config.nintendo, config.crowded);
        if (latest - arrival < 5) {
          rows.push({ ...row, excluded: true, reason: "wonderland" });
          continue;
        }
        row.standby = Math.min(row.standby, Math.max(0, latest - arrival - 5));
        row.dwell = Math.min(row.dwell, latest - arrival - row.standby);
      }
      if (info.anchor) {
        row.anchor = true;
        row.anchorStart = info.open;
        row.deadline = info.deadline;
        row.meetBy = info.meetBy;
        row.late = inProgress ? 0 : Math.max(0, arrival - info.deadline);
        if (row.late) {
          rows.push({ ...row, excluded: true, reason: "late" });
          breaches++;
          totalLate += row.late;
          continue;
        }
        start = Math.max(start, info.open);
      }

      row.trim = Math.min(cuts.get(row.key) ?? 0, Math.max(0, row.dwell - minDwell));
      row.dwell -= row.trim;
      row.trimmable = Math.max(0, row.dwell - minDwell);
      row.gap = Math.max(0, start - arrival);
      row.start = start;
      row.end = start + row.gateQueue + row.dwell + row.express + row.standby;
      const softShow = (visit.softShows ?? []).flatMap(key => config.shows[key] ?? [])
        .filter(slot => {
          const detour = Walkways.minutes(visit, slot.place, config.crowded);
          return start + row.express + detour <= slot.start - 5
            && slot.start + slot.dwell + detour <= row.end;
        }).sort((a, b) => a.start - b.start)[0];
      if (softShow) {
        row.showKey = softShow.key;
        row.showStart = softShow.start;
      }
      if (row.end > PARK_END) {
        rows.push({ ...row, excluded: true, reason: "closing", late: row.end - PARK_END });
        breaches++;
        totalLate += row.end - PARK_END;
        continue;
      }
      totalWalk += walk;
      totalWait += row.gap + row.gateQueue + row.express + row.standby;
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
      // Có thể rút ngắn thời gian chơi sau giờ vào vé, kể cả tại mốc Express.
      segmentStart = index;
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
    result.score.splice(1, 0, inversions, -active.filter(row => row.showKey).length);
    return result;
  }

  function better(candidate, best) {
    if (!best) return true;
    const difference = candidate.score.findIndex((score, index) => score !== best.score[index]);
    return difference >= 0 && candidate.score[difference] < best.score[difference];
  }

  function optimize(visits, request, { waits, finished, crowded, gateArrival = request.start, gateOpen, shows = {}, keepOrder = false, lockKey = "" }) {
    const ratio = waitRatio(finished);
    const timings = new Map(visits.map(visit => [visit.key, timing(visit, waits, ratio, request.start)]));
    const order = new Map(visits.map((visit, index) => [visit.key, index]));
    const config = { timings, order, crowded, gateArrival, gateOpen, shows, nintendo: STOPS.find(stop => stop.id === 3) };
    const locked = visits.find(visit => visit.key === lockKey);
    const morning = visits.filter(visit => visit.id <= 5 && visit !== locked);
    const prefix = locked ? [locked, ...morning] : morning;
    const fixed = visits.filter(visit => visit.id > 5 && visit !== locked && timings.get(visit.key).anchor)
      .sort((a, b) => timings.get(a.key).open - timings.get(b.key).open);
    const flexible = visits.filter(visit => visit.id > 5 && visit !== locked && !fixed.includes(visit));

    // Chỉ đánh đổi thứ tự quen thuộc khi tuyến khác giữ được nhiều mốc hơn.
    const baseline = evaluate(visits, request, config);
    let best = baseline;
    function search(order, lockIndex, remaining) {
      if (lockIndex === fixed.length && remaining.length === 0) {
        const candidate = evaluate([...prefix, ...order], request, config);
        if (better(candidate, best)) best = candidate;
        return;
      }
      if (lockIndex < fixed.length) search([...order, fixed[lockIndex]], lockIndex + 1, remaining);
      for (const visit of remaining) {
        search([...order, visit], lockIndex, remaining.filter(item => item !== visit));
      }
    }
    if (!keepOrder) search([], 0, flexible);
    const protectedAnchor = best.rows.find(row => row.anchor && !row.excluded
      && baseline.rows.some(original => original.key === row.key && original.excluded));
    for (const row of best.rows) {
      if (row.moved && protectedAnchor) row.movedFor = protectedAnchor.key;
      if (row.reason !== "late" || ![9, 11].includes(row.id)) continue;
      const target = visits.find(visit => visit.key === row.key);
      const earlier = fixed.filter(visit => timings.get(visit.key).open < timings.get(target.key).open);
      const approach = prefix.filter(visit => visit !== target);
      row.earliest = Math.min(row.arrival, simulate([...approach, ...earlier, target], request, config).rows.at(-1).arrival);
    }
    return best;
  }

  function gapOptions({ origin, anchor, now, deadline, crowded, candidates }) {
    const due = deadline - 5;
    return candidates.flatMap(place => {
      const outbound = Walkways.minutes(origin, place, crowded);
      const back = Walkways.minutes(place, anchor, crowded);
      const arrival = now + outbound;
      const slots = place.slots ?? [{ start: arrival + place.wait, dwell: place.dwell }];
      const fits = slots.map(slot => ({
        place, outbound, back, arrival, starts: slot.start, dwell: slot.dwell, wait: slot.start - arrival,
        returns: slot.start + slot.dwell + back
      })).filter(option => option.returns <= due && option.wait >= (place.slots ? 5 : 0));
      return fits.length ? [fits.at(-1)] : [];
    }).sort((a, b) => b.returns - a.returns || a.outbound + a.back - b.outbound - b.back || a.wait - b.wait)
      .slice(0, 3);
  }

  return { optimize, gapOptions, minutes, clock, EXPRESS_SOURCE, EXPRESS_RIDES, estimateExpress, waitRatio };
})();
