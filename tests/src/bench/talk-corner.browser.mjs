/* global process, console, document, getComputedStyle */
// The talk corner (owner, Dec 1 sitting, S20 and the "Dark glass plate" ruling), on the bench
// (npm run bench): the people in the top-right corner stand on one dark, see-through glass plate
// (the menu panels' art), no two names run into each other however long they are, and the plate
// is gone when the one person on it has moved to the talk box. The corner is drawn with the
// game's own strip (ui/bust-strip.mjs) on the title page, so no world is built. Run:
//   BENCH_BROWSER=/opt/pw-browsers/chromium node tests/src/bench/talk-corner.browser.mjs [shot.png]
import assert from "node:assert/strict";
import { chromium } from "playwright";

const [shot] = process.argv.slice(2);
const NAMES = [
  "Elizabeth Thompson",
  "James Torres",
  "Alexandria Montgomery-Fitzgerald",
  "Christopher Washington",
];
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(60000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto("http://localhost:3000/play");
  await page.locator("#new-life").waitFor();
  await page.evaluate(async (names) => {
    const { bustStrip } = await import("/ui/bust-strip.mjs");
    document.getElementById("front").hidden = true;
    document.getElementById("here").replaceChildren(
      bustStrip({
        people: names.map((name, i) => ({ personId: `p${i}`, name })),
      }),
    );
  }, NAMES);

  // No two names touch, and a long name stays inside its own cell.
  const boxes = await page.evaluate(() =>
    [...document.querySelectorAll("#here .busts-name")].map((n) => {
      const r = n.getBoundingClientRect();
      const cell = n.closest(".busts-person").getBoundingClientRect();
      return {
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
        cellLeft: cell.left,
        cellRight: cell.right,
        name: n.textContent,
      };
    }),
  );
  for (const [i, a] of boxes.entries()) {
    assert.ok(
      a.left >= a.cellLeft - 0.5 && a.right <= a.cellRight + 0.5,
      `${a.name} stays in its own cell`,
    );
    for (const b of boxes.slice(i + 1))
      assert.ok(
        a.right <= b.left || b.right <= a.left,
        `${a.name} runs into ${b.name}`,
      );
  }
  // One plate behind the group: the menu panels' art, see-through, holding every person.
  const plate = await page.evaluate(() => {
    const strip = document.querySelector("#here .bust-strip");
    const look = getComputedStyle(strip);
    const at = strip.getBoundingClientRect();
    return {
      art: look.borderImageSource,
      blur: look.backdropFilter,
      inside: [...strip.querySelectorAll(".busts-person")].every((cell) => {
        const r = cell.getBoundingClientRect();
        return r.left >= at.left && r.right <= at.right;
      }),
    };
  });
  assert.match(
    plate.art,
    /panel/,
    `the corner wears the panel art: ${plate.art}`,
  );
  assert.match(plate.blur, /blur/, "the plate is see-through glass");
  assert.ok(plate.inside, "every person stands inside the plate");

  if (shot) await page.screenshot({ path: shot });

  // Someone speaking moves to the box: the one person left, the plate goes with them.
  const gone = await page.evaluate(async () => {
    const { bustStrip } = await import("/ui/bust-strip.mjs");
    document
      .getElementById("here")
      .replaceChildren(
        bustStrip({ people: [{ personId: "only", name: "Only Person" }] }),
      );
    document.getElementById("talk").hidden = false;
    document.querySelector("#here .busts-person").classList.add("in-talk");
    return getComputedStyle(document.querySelector("#here .bust-strip"))
      .display;
  });
  assert.equal(gone, "none", "no plate with nobody on it");
  assert.deepEqual(errors, []);
  console.log("TALK CORNER BROWSER: ok");
} finally {
  await browser.close();
}
