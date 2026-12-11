# UJP wait-time stats

Auto-collected by `.github/workflows/collect-wait-stats.yml` (Muse, Part 1 of the Statistics tab plan).

- `daily/YYYY-MM-DD.json` — raw valid wait-time samples per ride x JST hour.
- `wait-history.json` — aggregated stats read by the UJP app (lazy-load).

Never edit by hand; the Action rewrites these files every 15 minutes during park hours (08:00-22:00 JST).
