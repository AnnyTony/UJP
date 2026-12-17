"use strict";

const Schedule = (() => {
  const PARK_END = PARK_TIMES.last;
  const EXPRESS_RIDES = { 3: ["mario", "yoshi"], 4: ["mine"], 5: ["forbidden"], 7: ["jaws"], 8: ["blast", "mayhem"] };
  const EXPRESS_SOURCE = Object.fromEntries(Object.entries(EXPRESS_RIDES).map(([id, rides]) => [id, rides[0]]));
  const MAX_TRIM_SHORTFALL = 15;
  const GAP_BUFFER = 5;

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

  function reservedWindows(visits) {
    return visits.flatMap(visit => {
      const start = visit.eventStart ?? minutes(visit.timedStart);
      const end = visit.timedEnd ? minutes(visit.timedEnd) : start + visit.dwellMinutes;
      return Number.isFinite(start) && end > start ? [{ key: visit.key, start, end }] : [];
    });
  }

  function overlapsWindow(start, end, windows, key) {
    return windows.some(slot => slot.key !== key && start < slot.end && end > slot.start);
  }

  function standbyMinutes(keys, waits, fallback = 0) {
    const available = (keys ?? []).map(key => waits[key]).filter(Number.isFinite);
    return available.length ? Math.min(...available) : fallback;
  }

  function waitRatio(finished) {
    const samples = Object.values(finished)
      .filter(item => Number.isFinite(item.wait) && item.wait >= 0 && item.standby > 0)
      .map(item => item.wait / item.standby);
    if (!samples.length) return 0.2;
    return clamp(samples.reduce((sum, sample) => sum + sample, 0) / samples.length, 0.05, 0.5);
  }

  // Preserve the original time budget for route optimization and quick completion.
  // The separate risk check below never moves an itinerary stop.
  function itineraryQueueBudget(standby, ratio) {
    return standby == null ? 15 : clamp(Math.round(standby * ratio), 10, 25);
  }

  function expressQueueRange(standby) {
    if (!Number.isFinite(standby) || standby < 0) return null;
    return { min: clamp(Math.round(standby * 0.14), 10, 25), max: clamp(Math.round(standby * 0.24), 15, 40) };
  }

  function expressLabel(range) {
    return range ? range.min + "–" + range.max + "′" : "—";
  }

  function targetGateArrival(waits, plan) {
    return minutes(plan === "B" || waits.mario >= 150 || waits.mine >= 200 ? "10:15" : "10:20");
  }

  const FAMILY_BUFFER = 3;
  function leaveBy(origin, destination, target, now, factor) {
    const walk = Walkways.minutes(origin, destination, factor);
    const meters = Math.round(Walkways.pathMeters(origin, destination));
    const leave = target - walk - FAMILY_BUFFER;
    const remaining = leave - now;
    return { walk, meters, target, leave, remaining, buffer: FAMILY_BUFFER,
      level: remaining > 20 ? "safe" : remaining >= 5 ? "soon" : "urgent" };
  }

  // Fallback only for the risk preview. Rounded historical standby medians on
  // 17 Dec for Mario/Yoshi (10h) and Mine Cart (11h), never shown as live data.
  const sampleStandby = { mario: 155, yoshi: 105, mine: 170 };
  const rideCycleMinutes = { mario: 12, yoshi: 8, mine: 6 };
  const NINTENDO_KEYS = Object.keys(rideCycleMinutes);
  const INTERNAL_WALK = 2, DK_WALK = 5;
  function nintendoSequence({ now, walk, walkToMine = DK_WALK, waits, entered = {}, played = [], down = [], omitted = [] }) {
    const [zone, dk] = [3, 4].map(id => STOPS.find(stop => stop.id === id));
    const limits = { mario: minutes(zone.timedEnds.mario), yoshi: minutes(zone.timedEnd), mine: minutes(dk.timedEnd) };
    const safeMine = limits.mine - 15;
    // A later queue entry supersedes earlier reminders but never marks a ride played.
    const reached = NINTENDO_KEYS.findLastIndex(key => entered[key] != null || played.includes(key));
    const active = key => !played.includes(key) && !omitted.includes(key)
      && NINTENDO_KEYS.indexOf(key) >= reached && (now <= limits[key] || entered[key] != null);
    const queue = Object.fromEntries(NINTENDO_KEYS.map(key => [key, expressQueueRange(waits[key] ?? sampleStandby[key])]));
    const pressure = Math.max(...NINTENDO_KEYS.map(key => waits[key] ?? 0));
    const areaScanBuffer = pressure >= 180 ? 10 : pressure >= 150 ? 8 : 5;
    const entryTime = Math.max(minutes(zone.timedStart), now + walk);
    const rows = {};
    function ride(key, expected) {
      if (!active(key)) return now;
      const entry = entered[key] ?? expected;
      const finish = entry + queue[key].max + rideCycleMinutes[key];
      rows[key] = { entry, finish, deadline: limits[key], margin: limits[key] - entry,
        queued: entered[key] != null, range: queue[key] };
      return Math.max(now, finish);
    }
    const marioFinish = ride("mario", entryTime + areaScanBuffer);
    const yoshiEntry = active("mario") || played.includes("mario") ? marioFinish + INTERNAL_WALK : entryTime + areaScanBuffer;
    const yoshiFinish = ride("yoshi", yoshiEntry);
    const direct = Math.max(minutes(dk.timedStart), active("mario") || played.includes("mario")
      ? marioFinish + DK_WALK : now + walkToMine);
    const mineEntry = active("yoshi") ? yoshiFinish + DK_WALK : active("mario") ? marioFinish + DK_WALK : now + walk;
    ride("mine", Math.max(minutes(dk.timedStart), mineEntry));
    const stopped = down.filter(active);
    const canDecide = !down.length && active("yoshi") && active("mine") && !omitted.includes("mario")
      && entered.yoshi == null && entered.mine == null;
    const cutoff = safeMine - DK_WALK - rideCycleMinutes.yoshi - queue.yoshi.max - INTERNAL_WALK;
    const urgent = ["mario", "mine"].find(key => active(key) && entered[key] == null
      && now >= limits[key] - (key === "mario" ? 10 : 15) && now <= limits[key]);
    return { rows, entryTime, areaScanBuffer, safeMine, direct, stopped, urgent,
      fallback: NINTENDO_KEYS.some(key => active(key) && waits[key] == null),
      earlyWarning: !stopped.length && active("mario") && now >= minutes("09:30") && now <= minutes("10:15") && waits.mario >= 180,
      cutoff: canDecide ? cutoff : null };
  }

  // Giờ của cả chặng có thể bao gồm nhiều vé khác nhau.
  function timedTicket(visit, key) {
    if (!visit?.timedStart || !EXPRESS_RIDES[visit.id]?.includes(key) || visit.flexibleRides?.includes(key)) return null;
    return { timedStart: visit.timedStart, timedEnd: visit.timedEnds?.[key] ?? visit.timedEnd };
  }

  function timing(visit, waits, ratio, start) {
    const open = Number.isFinite(visit.eventStart) ? visit.eventStart : minutes(visit.timedStart);
    const planStart = visit.forecastStart ?? (Number.isFinite(open) ? open : start);
    const expressKeys = (EXPRESS_RIDES[visit.id] ?? []).filter(key => !visit.deferred?.includes(key) && !visit.playedHere?.includes(key));
    const standby = standbyMinutes(visit.waitsFor, waits, visit.defaultWait);
    const originalStandby = visit.originalWaitsFor
      ? standbyMinutes(visit.originalWaitsFor, waits, visit.originalDefaultWait) : standby;
    const dwell = Math.max(0, visit.dwellMinutes ?? 15);
    const anchor = Number.isFinite(open);
    const meetAhead = visit.event === "parade" || visit.event === "christmas" ? 15 : visit.showExtra ? 5 : 0;
    const deadline = visit.timedEnd ? minutes(visit.timedEnd)
      : open - (visit.event === "christmas" ? 0 : meetAhead);
    return {
      planStart, dwell, minDwell: Math.min(dwell, visit.minDwell ?? dwell), open, anchor, deadline,
      meetBy: visit.timedEnd ? deadline : open - meetAhead,
      express: expressKeys.length ? itineraryQueueBudget(waits[expressKeys[0]], ratio) : 0,
      standby: visit.extraWait ?? Math.min(standby, originalStandby)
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
    const minionIndex = visits.findIndex(visit => visit.id === 8);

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
        // Tick trò đã chơi và thời gian đã trôi có thể mô tả cùng một phần của chặng.
        const elapsed = Math.max(0, request.start - info.planStart - (visit.playedDwell ?? 0));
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
        // Tính phần trò đã bỏ cả khi vòng chơi đã được rút ngắn để kịp vé Nintendo.
        const available = latest - arrival - row.standby - (visit.childDwellCut ?? 0);
        row.dwell = Math.min(row.dwell, Math.max(0, available));
      }
      if (visit.oneShow) {
        // Giữ nguyên thời lượng cả suất. Nếu không kịp, chỉ dừng nghỉ trên đường sang Minion.
        const cutoff = minionIndex > rows.length ? minutes(visits[minionIndex].timedStart) - 10 : Infinity;
        if (!visit.indoorKey || (!inProgress && start + row.standby + row.dwell >= cutoff)) {
          row.standby = 0;
          row.dwell = minDwell = Math.max(0, Math.min(10, cutoff - 1 - start));
        } else row.indoorKey = visit.indoorKey;
      }
      if (info.anchor) {
        row.anchor = true;
        row.anchorStart = info.open;
        row.deadline = info.deadline;
        row.meetBy = info.meetBy;
        row.late = inProgress ? 0 : Math.max(0, arrival - info.deadline);
        if (row.late) {
          row.reason = "late";
          breaches++;
          totalLate += row.late;
          if (visit.event !== "parade" || arrival >= info.open + info.dwell) {
            rows.push({ ...row, excluded: true });
            if (Number.isFinite(visit.eventStart) && !visit.extra) now = Math.max(now, info.open + info.dwell);
            continue;
          }
        }
        start = Math.max(start, info.open);
        if (visit.event === "parade") row.dwell = Math.max(0, info.open + info.dwell - start);
      }

      row.trim = Math.min(cuts.get(row.key) ?? 0, Math.max(0, row.dwell - minDwell));
      row.dwell -= row.trim;
      row.trimmable = Math.max(0, row.dwell - minDwell);
      row.gap = Math.max(0, start - arrival);
      row.start = start;
      row.end = start + row.gateQueue + row.dwell + row.express + row.standby;
      if (visit.extra && overlapsWindow(arrival, row.end, request.windows ?? [], visit.key)) {
        rows.push({ ...row, excluded: true, reason: "window" });
        continue;
      }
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

  // deadline là giờ mở vé hoặc giờ cần có mặt (đã trừ thời gian giữ chỗ).
  function gapTiming({ now, deadline, windows = [] }, { place, depart = now, outbound, wait, dwell, back }) {
    if (![now, deadline, depart, outbound, wait, dwell, back].every(value => Number.isFinite(value) && value >= 0)
        || depart < now || dwell === 0 || ((place.scheduled || place.slots) && wait < 5)) return null;
    const arrival = depart + outbound;
    const starts = arrival + wait;
    const end = starts + dwell;
    const returns = end + back;
    if (returns + GAP_BUFFER > deadline || overlapsWindow(depart, returns + GAP_BUFFER, windows, place.key)) return null;
    return { place, outbound, arrival, wait, starts, dwell, end, back, returns };
  }

  function gapOptions(context) {
    const { origin, anchor, now, deadline, crowded, candidates } = context;
    const ranked = candidates.filter(place => place.kind !== "wc").flatMap(place => {
      const outbound = Walkways.minutes(origin, place, crowded);
      const back = Walkways.minutes(place, anchor, crowded);
      const arrival = now + outbound;
      if (!place.scheduled && !place.slots) {
        return gapTiming(context, { place, outbound, back, wait: place.wait, dwell: place.dwell }) ?? [];
      }
      for (const slot of (place.slots ?? []).slice().reverse()) {
        const fit = gapTiming(context, { place, outbound, back, dwell: slot.dwell, wait: slot.start - arrival });
        if (fit) return fit;
      }
      return [];
    }).sort((a, b) => b.returns - a.returns || a.outbound + a.back - b.outbound - b.back || a.wait - b.wait);
    const top = ranked.slice(0, 3);
    if (deadline - now >= 25 && !top.some(option => option.place.kind === "food")) {
      const meal = ranked.find(option => option.place.kind === "food");
      if (meal) top.splice(2, 1, meal);
    }
    return top;
  }

  function wishlistBuckets(rows, places, request, opening) {
    const buckets = [];
    let origin = request.origin;
    let start = Math.max(opening, request.start + request.rest);
    let entries = [];
    for (const row of rows) {
      const place = places.get(row.key);
      if (row.excluded) {
        if (Number.isFinite(place.eventStart) && !place.extra) {
          buckets.push({ origin, start, entries, end: null, deadline: row.meetBy, boundary: row, windows: request.windows });
          origin = places.get(row.previousKey) ?? origin;
          start = Math.max(start, entries.at(-1)?.row.end ?? 0, place.eventStart + place.dwellMinutes);
          entries = [];
        }
        continue;
      }
      if (row.anchor || place.id === 1 || row.key === request.inProgress) {
        if (place.id !== 1 && row.key !== request.inProgress) {
          const deadline = Math.min(row.anchorStart - (place.id === 3 ? 10 : 0), row.meetBy ?? row.start);
          buckets.push({ origin, start, entries, end: place, deadline, boundary: row, windows: request.windows });
        }
        origin = place;
        start = Math.max(opening, row.end, minutes(place.timedEnd) || 0);
        entries = [];
      } else {
        entries.push({ place, row });
      }
    }
    buckets.push({ origin, start, entries, end: null, deadline: PARK_END, windows: request.windows });
    return buckets;
  }

  function wishlistLayout(bucket, entries, walk, render = false) {
    let now = bucket.start;
    let previous = bucket.origin;
    let totalWalk = 0;
    let idle = 0;
    const rows = render ? [] : null;
    for (const { place, row, slot } of entries) {
      const travel = walk(previous, place);
      const arrival = now + travel;
      const standby = row?.standby ?? (slot ? slot.start - arrival : place.wait);
      if (slot && standby < 5) return null;
      const start = row ? Math.max(arrival, row.start) : slot?.start ?? arrival;
      const dwell = slot?.dwell ?? row?.dwell ?? place.dwell;
      const end = row ? start + row.end - row.start : slot ? start + dwell : start + standby + dwell;
      if (place.extra && overlapsWindow(arrival, end, bucket.windows ?? [], place.key)) return null;
      if (place.urgent && !place.kind && (slot?.start ?? arrival + standby) > PARK_END - 15) return null;
      idle = Math.max(idle, start - arrival - (slot ? 5 : 0));
      if (render) {
        const times = { walk: travel, arrival, start, end, previousKey: previous?.key ?? "", gap: start - arrival };
        if (row) rows.push({ ...row, ...times });
        else rows.push({ ...times, key: place.key, id: place.key, originalStart: start,
          express: 0, standby: slot ? 0 : standby, dwell, gateQueue: 0,
          ...(slot ? { anchor: true, anchorStart: start, meetBy: start - 5, deadline: start - 5 } : {}) });
      }
      totalWalk += travel;
      previous = place;
      now = end;
    }
    const onward = bucket.end ? walk(previous, bucket.end) : 0;
    return { reaches: now + onward, walk: totalWalk + onward, rows, previous, onward, idle };
  }

  function reorderWishlist(bucket, walk) {
    const entries = bucket.entries;
    const indices = entries.flatMap((entry, index) => !entry.row && !entry.slot && !entry.place.urgent ? [index] : []).slice(0, 4);
    if (indices.length < 2) return;
    const options = indices.map(index => entries[index]);
    let best = entries.slice();
    let bestWalk = wishlistLayout(bucket, entries, walk).walk;
    const trial = entries.slice();
    function search(depth, remaining) {
      if (depth === indices.length) {
        const result = wishlistLayout(bucket, trial, walk);
        if (result && result.reaches <= bucket.deadline - 5 && result.walk < bestWalk) {
          best = trial.slice();
          bestWalk = result.walk;
        }
        return;
      }
      for (const entry of remaining) {
        trial[indices[depth]] = entry;
        search(depth + 1, remaining.filter(item => item !== entry));
      }
    }
    search(0, options);
    bucket.entries = best;
  }

  function planWishlist(result, route, request, candidates, { opening, crowded, rain }) {
    if (!candidates.length) return result;
    const places = new Map(route.map(place => [place.key, place]));
    const buckets = wishlistBuckets(result.rows, places, request, opening);
    const walk = (from, to) => Walkways.minutes(from, to, crowded);
    const placed = new Map();
    const unplaced = {};

    function insertion(place) {
      let best;
      let openSlots = 0;
      let largest = 0;
      for (const bucket of buckets) {
        const insideNintendo = bucket.origin?.restrictedArea === "nintendo";
        if (Boolean(place.restrictedArea) !== insideNintendo) continue;
        const entries = bucket.entries;
        const current = wishlistLayout(bucket, entries, walk);
        if (!current) continue;
        largest = Math.max(largest, current.idle, bucket.deadline - 5 - current.reaches);
        const slots = place.slots?.filter(slot => slot.start >= bucket.start + 5 && slot.start + slot.dwell <= bucket.deadline - 5) ?? [null];
        for (const slot of slots) {
          let fits = false;
          const entry = { place, slot };
          for (let index = 0; index <= entries.length; index++) {
            const previous = entries[index - 1]?.place ?? bucket.origin;
            const next = entries[index]?.place ?? bucket.end;
            const deltaWalk = walk(previous, place) + (next ? walk(place, next) - walk(previous, next) : 0);
            const trial = [...entries.slice(0, index), entry, ...entries.slice(index)];
            const checked = wishlistLayout(bucket, trial, walk, place.urgent);
            if (!checked || checked.reaches > bucket.deadline - 5) continue;
            fits = true;
            const score = 1.5 * deltaWalk + (slot ? 0 : place.wait) - (rain && place.indoor ? 20 : 0);
            const starts = place.urgent ? checked.rows.find(row => row.key === place.key).start : 0;
            if (!best || starts < best.starts || (starts === best.starts
                && (score < best.score || (score === best.score && checked.reaches < best.reaches)))) {
              best = { bucket, trial, score, reaches: checked.reaches, starts };
            }
          }
          if (fits) openSlots++;
        }
      }
      return { place, best, openSlots, largest };
    }

    function commit({ place, best, largest }) {
      if (best) {
        best.bucket.entries = best.trial;
        placed.set(place.key, best.bucket);
      } else {
        unplaced[place.key] = place.slots ? (place.slots.length ? "Suất diễn không vừa trước mốc kế tiếp." : "Chưa có suất ngày 25/12.")
          : "Chưa xếp vừa do chờ " + place.wait + "′ (khoang trống lớn nhất " + largest + "′).";
      }
    }

    for (const place of candidates.filter(item => item.urgent)) commit(insertion(place));
    let shows = candidates.filter(place => !place.urgent && place.slots);
    let flex = candidates.filter(place => !place.urgent && !place.slots);
    while (shows.length) {
      const choices = shows.map(insertion).sort((a, b) => a.openSlots - b.openSlots);
      for (const choice of choices.filter(item => !item.best)) commit(choice);
      const next = choices.find(item => item.best);
      if (!next) break;
      commit(next);
      shows = choices.filter(item => item.best && item !== next).map(item => item.place);
    }
    while (flex.length) {
      const choices = flex.map(insertion);
      for (const choice of choices.filter(item => !item.best)) commit(choice);
      const next = choices.filter(item => item.best).sort((a, b) => a.best.score - b.best.score)[0];
      if (!next) break;
      commit(next);
      flex = choices.filter(item => item.best && item !== next).map(item => item.place);
    }
    if (!placed.size) return { ...result, unplaced };

    const rows = new Map();
    const before = new Map();
    let trailing = [];
    for (const bucket of buckets) {
      if (!bucket.entries.some(entry => placed.has(entry.place.key))) continue;
      reorderWishlist(bucket, walk);
      const layout = wishlistLayout(bucket, bucket.entries, walk, true);
      let added = [];
      for (const row of layout.rows) {
        if (placed.has(row.key)) added.push(row);
        else {
          rows.set(row.key, row);
          if (added.length) before.set(row.key, added);
          added = [];
        }
      }
      if (bucket.boundary) {
        if (!bucket.boundary.excluded) rows.set(bucket.boundary.key, { ...bucket.boundary, walk: layout.onward,
          arrival: layout.reaches, gap: bucket.boundary.start - layout.reaches, previousKey: layout.previous.key });
        if (added.length) before.set(bucket.boundary.key, added);
      } else trailing = added;
    }
    const merged = [...result.rows.flatMap(row => [...(before.get(row.key) ?? []), rows.get(row.key) ?? row]), ...trailing];
    return { ...result, rows: merged, unplaced, walk: merged.reduce((sum, row) => sum + (row.excluded ? 0 : row.walk), 0) };
  }

  return { optimize, planWishlist, gapOptions, gapTiming, GAP_BUFFER, reservedWindows, overlapsWindow,
    minutes, clock, EXPRESS_SOURCE, EXPRESS_RIDES, timedTicket, expressQueueRange, expressLabel,
    targetGateArrival, leaveBy, nintendoSequence, NINTENDO_KEYS };
})();
