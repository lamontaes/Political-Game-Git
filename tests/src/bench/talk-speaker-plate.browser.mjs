/* global document, performance, requestAnimationFrame, getComputedStyle, DOMMatrixReadOnly, window, MutationObserver, process, console */
// The speaker of a talk stands on the same dark glass plate as the corner's people and fades in
// where it stands (owner, Nov 24: "they're just pasted on there, they need some kind of box"; Dec 1
// sitting, P53, S10, S16, S30: a bust "pasted" on the picture, dropping in "jarring", floating
// faded over the porch and then jumping down). It stays put from line to line. Plays a new life in
// a drawn place, one talk. Run with BENCH_PORT and BENCH_BROWSER; BENCH_SHOT names a screenshot prefix.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startLife, someoneToTalkTo } from "../../support/start-life.mjs";
const port = process.env.BENCH_PORT ?? "3000";
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(120000);
try {
  const life = await startLife(page, {
    url: `http://localhost:${port}/play`,
    fresh: true,
  });
  console.log("Place:", life.placeName, "Seed:", life.seed);
  const talkable = await someoneToTalkTo(page);
  // The strip's first 700 ms, frame by frame, as the speaker arrives.
  await page.evaluate(() => {
    window.__arrival = [];
    const watch = new MutationObserver(() => {
      const t0 = performance.now();
      const tick = () => {
        const node = document.querySelector("#talk-strip .talk-speaker");
        if (node) {
          const style = getComputedStyle(node);
          window.__arrival.push({
            lift: Math.abs(new DOMMatrixReadOnly(style.transform).m42),
            opacity: Number(style.opacity),
          });
        }
        if (performance.now() - t0 < 700) requestAnimationFrame(tick);
      };
      tick();
    });
    watch.observe(document.getElementById("talk-strip"), { childList: true });
  });
  await talkable.first().click();
  await page.locator("#talk-strip .talk-speaker").waitFor();
  await page.waitForTimeout(900);
  const arrival = await page.evaluate(() => window.__arrival);
  assert.ok(arrival.length > 3, "the arrival was not watched");
  const lift = Math.max(...arrival.map((f) => f.lift));
  assert.ok(lift <= 24, `the speaker arrives from ${Math.round(lift)}px away`);
  assert.ok(arrival[0].opacity < 0.2, "the speaker does not fade in");
  assert.ok(arrival.at(-1).opacity === 1, "the speaker does not settle");

  // On a dark glass plate, like the corner's.
  const plate = await page.evaluate(() => {
    const strip = document.querySelector("#talk-strip .bust-strip");
    const style = getComputedStyle(strip);
    return {
      blur: style.backdropFilter || style.webkitBackdropFilter,
      border: style.borderImageSource,
    };
  });
  assert.ok(
    plate.blur && plate.blur !== "none",
    "the speaker is not on a glass plate",
  );
  assert.ok(
    plate.border && plate.border !== "none",
    "the speaker's plate has no panel edge",
  );
  if (process.env.BENCH_SHOT)
    await page.screenshot({ path: `${process.env.BENCH_SHOT}-plate.png` });

  // The same speaker is not drawn again at the next lines.
  await page.evaluate(() => {
    document.querySelector("#talk-strip .talk-speaker").dataset.kept = "yes";
  });
  for (let i = 0; i < 4; i += 1) {
    const next = page
      .locator("#talk-next:visible, #talk-choices .reply:visible")
      .first();
    if (!(await next.count())) break;
    await next.click().catch(() => {});
    await page.waitForTimeout(700);
    const kept = await page.evaluate(() => {
      const node = document.querySelector("#talk-strip .talk-speaker");
      return node ? node.dataset.kept : "gone";
    });
    if (kept === "gone") break;
    assert.equal(kept, "yes", "the speaker was drawn again at the next line");
  }
  console.log("PASS the speaker fades in on a plate and stays put");
} finally {
  await browser.close();
}
