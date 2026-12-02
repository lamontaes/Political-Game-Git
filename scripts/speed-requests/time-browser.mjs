/* global process, console, document, window, performance, PerformanceObserver, MutationObserver, setTimeout */
/**
 * Times what a player waits for in the browser (Speed, Dec 1): from a click to
 * the screen settled, and every request the click fired with its own start and
 * end, so server time and draw time can be told apart.
 *
 *   BENCH_PORT=3100 node scripts/speed-requests/time-browser.mjs \
 *     --save <saved life id in the bench's OCD_SAVE_DIR> --out <result.json>
 *
 * Needs a bench server already running on BENCH_PORT with the save in its
 * OCD_SAVE_DIR. It loads the save (a replay), opens the game on Continue, then
 * clicks the rail's screens and each screen's tabs, then Day, Week and the
 * Continue that follows each. Measurement only: nothing here is shipped.
 */
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? undefined : args[at + 1];
};
const save = flag("save");
const out = flag("out");
if (!save || !out) throw new Error("Usage: --save <id> --out <file>");
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const settleMs = 400;

// The cloud container keeps its own Chromium; the repo pins another Playwright build.
const browser = await chromium.launch(
  process.env.BENCH_BROWSER
    ? { executablePath: process.env.BENCH_BROWSER }
    : {},
);
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(180_000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

const loadStart = Date.now();
const loaded = await page.request.post(
  `${base}/api/load?save=${encodeURIComponent(save)}`,
  { timeout: 1_800_000 },
);
const loadMs = Date.now() - loadStart;
if (!loaded.ok()) throw new Error(`load ${loaded.status()}`);
const cover = await loaded.json();

await page.goto(`${base}/play`);
// The probe: every fetch with its own start and end, the long tasks (the main
// thread held, which is draw and script time), and the last change to the page.
await page.evaluate(() => {
  const probe = (window.__probe = {
    fetches: [],
    pending: 0,
    last: 0,
    longtasks: [],
  });
  const original = window.fetch;
  window.fetch = async (...input) => {
    const start = performance.now();
    probe.pending += 1;
    const url = typeof input[0] === "string" ? input[0] : input[0].url;
    const method = input[1]?.method ?? "GET";
    try {
      return await original(...input);
    } finally {
      probe.pending -= 1;
      probe.fetches.push({ method, url, start, end: performance.now() });
      probe.last = performance.now();
    }
  };
  new PerformanceObserver((list) => {
    for (const e of list.getEntries())
      probe.longtasks.push({ start: e.startTime, duration: e.duration });
  }).observe({ entryTypes: ["longtask"] });
  new MutationObserver(() => {
    probe.last = performance.now();
  }).observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
});

/** Click by selector (or the nth match) and wait until nothing is in flight and the page has been quiet. */
async function timed(label, selector, nth = 0) {
  const result = await page.evaluate(
    async ({ selector, nth, settleMs }) => {
      const probe = window.__probe;
      probe.fetches = [];
      probe.longtasks = [];
      const el = document.querySelectorAll(selector)[nth];
      if (!el) return { missing: true };
      if (el.disabled) return { disabled: true };
      const t0 = performance.now();
      probe.last = t0;
      el.click();
      await new Promise((resolve) => {
        const poll = () => {
          if (probe.pending === 0 && performance.now() - probe.last > settleMs)
            resolve();
          else if (performance.now() - t0 > 170_000) resolve();
          else setTimeout(poll, 25);
        };
        setTimeout(poll, 25);
      });
      const rel = (t) => Math.round(t - t0);
      return {
        settledMs: Math.round(probe.last - t0),
        fetches: probe.fetches.map((f) => ({
          method: f.method,
          url: f.url.replace(/\?.*$/, "") + (f.url.includes("?") ? "?…" : ""),
          startMs: rel(f.start),
          endMs: rel(f.end),
          ms: Math.round(f.end - f.start),
        })),
        longtasks: probe.longtasks
          .filter((t) => t.start >= t0)
          .map((t) => ({ startMs: rel(t.start), ms: Math.round(t.duration) })),
      };
    },
    { selector, nth, settleMs },
  );
  return { label, ...result };
}

const rows = [];
const record = async (label, selector, nth) => {
  const row = await timed(label, selector, nth);
  rows.push(row);
  const fetched = (row.fetches ?? []).reduce((s, f) => Math.max(s, f.endMs), 0);
  console.log(
    `${String(row.settledMs ?? "-").padStart(7)} ms  ${label}  (requests end ${fetched} ms, ${row.fetches?.length ?? 0} requests)${row.missing ? " MISSING" : ""}${row.disabled ? " DISABLED" : ""}`,
  );
  return row;
};

// Open the game on the saved life, as the title's Continue does.
await page.waitForSelector("#front-continue:not([hidden])");
await record("Title Continue as the saved life", "#front-continue");
await page.waitForTimeout(1000);

const railTabs = await page.$$eval("#rings [data-tab]", (els) =>
  els.map((el) => el.dataset.tab),
);
for (const tab of railTabs) {
  await record(`Rail: ${tab}`, `#rings [data-tab="${tab}"]`);
  const tabs = await page.$$eval("#sheet-tabs button", (els) =>
    els.map((el) => el.textContent.trim()),
  );
  for (let i = 0; i < tabs.length; i += 1)
    await record(`Rail ${tab}, tab ${tabs[i]}`, "#sheet-tabs button", i);
}
// Politics again from a different tab: does it reopen where it was?
await record("Rail: politics again", '#rings [data-tab="politics"]');

// Day, Week, and any Continue that a stop asks for after each.
for (const [name, id] of [
  ["Day", "#day"],
  ["Week", "#week"],
  ["Week", "#week"],
  ["Day", "#day"],
]) {
  await record(name, id);
  for (let n = 0; n < 6; n += 1) {
    const stop = await page.evaluate(() => {
      const el = document.getElementById("continue");
      return Boolean(el && !el.hidden && el.offsetParent);
    });
    if (!stop) break;
    await record(`  Continue after ${name}`, "#continue");
  }
}
const date = await page.evaluate(
  () => document.querySelector("#clock, #card-date")?.textContent ?? "",
);
writeFileSync(
  out,
  JSON.stringify(
    { save, loadMs, cover: cover.date, date, errors, rows },
    null,
    1,
  ),
);
console.log(`load ${loadMs} ms, errors ${errors.length}, date ${date}`);
await browser.close();
