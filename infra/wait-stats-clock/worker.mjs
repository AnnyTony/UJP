const MINUTE = 60000;
const REPO = "AnnyTony/UJP";
const FIRST_DAY = "2026-12-12";
const LAST_DAY = "2026-12-24";
const USER_AGENT = "UJP-wait-stats-clock";

export default {
  async scheduled(event, env) {
    const jst = new Date(event.scheduledTime + 9 * 60 * MINUTE).toISOString();
    const day = jst.slice(0, 10);
    const hour = Number(jst.slice(11, 13));
    if (day < FIRST_DAY || day > LAST_DAY || hour < 8 || hour >= 22) return;

    const slot = jst.slice(11, 14) + String(Math.floor(Number(jst.slice(14, 16)) / 15) * 15).padStart(2, "0");
    const slotEnd = Math.floor(event.scheduledTime / (15 * MINUTE)) * (15 * MINUTE) + 15 * MINUTE;
    if (Date.now() >= slotEnd) {
      console.warn("Missed live-sampling interval", day, slot);
      return;
    }

    try {
      const url = `https://raw.githubusercontent.com/${REPO}/stats-data/daily/${day}.json?slot=${slot}`;
      const history = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(6000) });
      if (history.ok && (await history.json()).sampleSlots?.[slot]) {
        console.log("GitHub already published", day, slot);
        return;
      }
      if (!history.ok && history.status !== 404) console.warn("Stats read returned HTTP", history.status);
    } catch {
      console.warn("Could not check stats-data. The collector will check for duplicates.");
    }

    if (!env.GITHUB_DISPATCH_TOKEN) throw new Error("Missing GitHub Actions dispatch secret");
    const url = `https://api.github.com/repos/${REPO}/actions/workflows/collect-wait-stats.yml/dispatches`;
    const dispatch = await fetch(url, {
      method: "POST",
      headers: { "Authorization": "Bearer " + env.GITHUB_DISPATCH_TOKEN, "Accept": "application/vnd.github+json",
        "Content-Type": "application/json", "User-Agent": USER_AGENT, "X-GitHub-Api-Version": "2026-03-10" },
      body: JSON.stringify({ ref: "main" }),
      signal: AbortSignal.timeout(12000)
    });
    if (!dispatch.ok) throw new Error("GitHub workflow dispatch returned HTTP " + dispatch.status);
    const run = dispatch.status === 200 ? await dispatch.json() : null;
    console.log("GitHub accepted dispatch", day, slot, run?.html_url ?? "");
  }
};
