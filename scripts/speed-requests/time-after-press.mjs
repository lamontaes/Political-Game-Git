/* global process, console, document, window, performance, setTimeout */
/**
 * What a player waits for right after pressing Day (Speed, Dec 1): the press, then
 * a click on Politics a moment later, then Politics again once the page has settled.
 * The page's reads after a press (scene, card, journal, news) queue on a
 * single-threaded server, so a screen opened during them waits behind the slowest.
 *
 *   BENCH_PORT=3100 node scripts/speed-requests/time-after-press.mjs \
 *     --save <saved life id in the bench's OCD_SAVE_DIR> --out <result.json> [--presses 3]
 *
 * Needs a bench server already running on BENCH_PORT with the save in its
 * OCD_SAVE_DIR. Measurement only.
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
const presses = Number(flag("presses") ?? 3);
if (!save || !out) throw new Error("Usage: --save <id> --out <file>");
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;

const browser = await chromium.launch(
  process.env.BENCH_BROWSER
    ? { executablePath: process.env.BENCH_BROWSER }
    : {},
);
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(180_000);
const loaded = await page.request.post(
  `${base}/api/load?save=${encodeURIComponent(save)}`,
  { timeout: 1_800_000 },
);
if (!loaded.ok()) throw new Error(`load ${loaded.status()}`);
await page.goto(`${base}/play`);
await page.waitForSelector("#front-continue:not([hidden])");
await page.evaluate(() => {
  const probe = (window.__probe = { pending: 0, last: 0, fetches: [] });
  const original = window.fetch;
  window.fetch = async (...input) => {
    const start = performance.now();
    probe.pending += 1;
    const url = typeof input[0] === "string" ? input[0] : input[0].url;
    try {
      return await original(...input);
    } finally {
      probe.pending -= 1;
      probe.fetches.push({
        url: url.replace(/\?.*$/, ""),
        method: input[1]?.method ?? "GET",
        start,
        end: performance.now(),
      });
      probe.last = performance.now();
    }
  };
});

/** Clicks one element and resolves when nothing is in flight for 400 ms. */
const click = (selector, nth = 0) =>
  page.evaluate(
    async ({ selector, nth }) => {
      const probe = window.__probe;
      probe.fetches = [];
      const el = document.querySelectorAll(selector)[nth];
      if (!el || el.disabled) return { missing: !el, disabled: Boolean(el) };
      const t0 = performance.now();
      probe.last = t0;
      el.click();
      await new Promise((resolve) => {
        const poll = () => {
          if (probe.pending === 0 && performance.now() - probe.last > 400)
            resolve();
          else if (performance.now() - t0 > 170_000) resolve();
          else setTimeout(poll, 25);
        };
        setTimeout(poll, 25);
      });
      return {
        settledMs: Math.round(probe.last - t0),
        requests: probe.fetches.map((f) => ({
          m: f.method,
          url: f.url,
          from: Math.round(f.start - t0),
          to: Math.round(f.end - t0),
        })),
      };
    },
    { selector, nth },
  );

/** A press, then Politics clicked `afterMs` later while the press's reads may still run. */
async function pressThenPolitics(label, afterMs) {
  const result = await page.evaluate(
    async ({ afterMs }) => {
      const probe = window.__probe;
      probe.fetches = [];
      // An open stop holds the clock: Continue is the press then, and Day is off.
      const go = document.getElementById("continue");
      const day =
        go && !go.hidden && go.offsetParent
          ? go
          : document.getElementById("day");
      const politics = document.querySelector('#rings [data-tab="politics"]');
      const t0 = performance.now();
      probe.last = t0;
      day.click();
      await new Promise((r) => setTimeout(r, afterMs));
      const t1 = performance.now();
      politics.click();
      // A second press while the first still runs: is the button off, and does it send anything?
      const secondPressSawDisabled = day.disabled;
      day.click();
      let politicsDoneAt = 0;
      await new Promise((resolve) => {
        const poll = () => {
          if (probe.pending === 0 && performance.now() - probe.last > 400) {
            politicsDoneAt = probe.last;
            resolve();
          } else if (performance.now() - t0 > 170_000) resolve();
          else setTimeout(poll, 25);
        };
        setTimeout(poll, 25);
      });
      return {
        pressed: day.id,
        secondPressSawDisabled,
        clickedAtMs: Math.round(t1 - t0),
        allSettledMs: Math.round(politicsDoneAt - t0),
        requests: probe.fetches.map((f) => ({
          m: f.method,
          url: f.url,
          from: Math.round(f.start - t0),
          to: Math.round(f.end - t0),
        })),
      };
    },
    { afterMs },
  );
  console.log(
    `${label}: pressed ${result.pressed}, a second press saw it ${result.secondPressSawDisabled ? "disabled" : "pressable"}; Politics clicked ${result.clickedAtMs} ms after the press, everything settled ${result.allSettledMs} ms after it`,
  );
  for (const r of result.requests)
    console.log(`    ${r.m} ${r.url} ${r.from}-${r.to} ms`);
  return { label, ...result };
}

const rows = [];
const opened = await click("#front-continue");
console.log(
  `Title Continue: ${opened.settledMs} ms; ${opened.requests.map((r) => `${r.m} ${r.url} ${r.from}-${r.to}`).join("; ")}`,
);
console.log(
  `date on the page: ${await page.evaluate(() => document.querySelector("#clock, #card-date")?.textContent ?? "")}`,
);
await page.waitForTimeout(1000);
for (let n = 0; n < presses; n += 1) {
  // Politics must open fresh each time, not toggle: start from another screen.
  await click('#rings [data-tab="news"]');
  rows.push(await pressThenPolitics(`press ${n + 1}, Politics at 1.5 s`, 1500));
  await page.waitForTimeout(1000);
  await click('#rings [data-tab="news"]');
  const idle = await click('#rings [data-tab="politics"]');
  console.log(`  Politics when idle: ${idle.settledMs} ms`);
  rows.push({ label: `idle Politics after press ${n + 1}`, ...idle });
}
writeFileSync(out, JSON.stringify({ save, rows }, null, 1));
await browser.close();
