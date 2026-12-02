/* global process, console, document, getComputedStyle */
// The creator's locks, date picker and typed town (owner, Dec 1: "Randomize ... lock things
// that do or do not get randomized"; "the native Apple UI menu ... or the scroll wheels"), in a
// real browser on the bench (npm run bench) at 1440x900:
//   - the button reads Randomize, and every row has a lock;
//   - three rows locked and Randomize pressed twice leave those rows as they were, while an
//     unlocked row changes;
//   - the birthday is the game's own date picker, the town is typed, and nothing in the creator is
//     a system pop-up or a scrolling list;
//   - the panel does not move or resize when a gender is picked, a look row appears or a tab flips.
// Run: BENCH_BROWSER=/opt/pw-browsers/chromium node tests/src/bench/creator-locks.browser.mjs [shots dir]
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const [shots] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const panel = () =>
  page.evaluate(() => {
    const r = document.getElementById("cr-screen").getBoundingClientRect();
    return [r.left, r.top, r.width, r.height].map(Math.round).join(",");
  });
const read = () =>
  page.evaluate(() => ({
    given: document.getElementById("cr-given").value,
    family: document.getElementById("cr-family").value,
    birthday: document.querySelector(".date-trigger").textContent,
    place: document.getElementById("cr-place-summary-name").textContent,
    gender: document
      .querySelector("[data-gender][aria-pressed=true]")
      ?.getAttribute("data-gender"),
    skin: document
      .querySelector(
        "[data-testid=engine-appearance-skin] .swatch-button[aria-pressed=true]",
      )
      ?.getAttribute("data-swatch"),
    hair: document
      .querySelector(
        "[data-testid=engine-appearance-hair] .pick-picture[aria-pressed=true]",
      )
      ?.getAttribute("data-pick"),
  }));
try {
  await page.goto(`${base}/play`);
  await page.locator("#new-life").click();
  await page.locator("#new-start").click();
  await page.locator("#cr-screen:not([hidden])").waitFor();
  const opened = await panel();
  assert.equal(
    (await page.locator("#cr-random").innerText()).trim(),
    "Randomize",
  );

  // A person to lock: Randomize once, so every row holds something.
  await page.locator("#cr-random").click();
  await page.waitForFunction(
    () =>
      document.getElementById("cr-given").value &&
      document.querySelector(".look-row"),
  );
  assert.equal(
    await panel(),
    opened,
    "the panel moved when the person arrived",
  );

  // Every lockable row has a lock: gender, name, birthday, town and each look row.
  const locks = await page
    .locator(".lock-toggle")
    .evaluateAll((nodes) => nodes.map((n) => n.dataset.lock));
  for (const id of ["gender", "name", "birthday", "town", "skin", "hair"])
    assert.ok(locks.includes(id), `no lock on ${id}: ${locks.join(",")}`);
  const rowCount = await page.locator(".look-row").count();
  assert.equal(locks.length, 4 + rowCount, "a look row has no lock");

  // The panel is the same size however the look changes.
  for (const gender of ["male", "nonbinary", "female"]) {
    await page.locator(`[data-gender=${gender}]`).click();
    await page.waitForFunction(
      (g) =>
        document.querySelector("[data-gender][aria-pressed=true]")?.dataset
          .gender === g && document.querySelector(".look-row"),
      gender,
    );
    await page.waitForTimeout(800);
    assert.equal(await panel(), opened, `the panel moved for ${gender}`);
    await page.locator(".look-tabs .tab").nth(1).click();
    await page.waitForTimeout(300);
    assert.equal(
      await panel(),
      opened,
      `the panel moved on ${gender}'s formal tab`,
    );
    await page.locator(".look-tabs .tab").nth(0).click();
  }

  // Lock the name, the birthday and the skin; Randomize twice: those stay, the town changes.
  const before = await read();
  for (const id of ["name", "birthday", "skin"])
    await page.locator(`[data-lock=${id}]`).click();
  const towns = new Set([before.place]);
  for (let press = 0; press < 2; press++) {
    await page.locator("#cr-random").click();
    await page.waitForFunction(
      (was) =>
        document.getElementById("cr-place-summary-name").textContent !== was,
      [...towns].at(-1),
    );
    await page.waitForTimeout(1500);
    const after = await read();
    assert.equal(after.given, before.given, "a locked name changed");
    assert.equal(after.family, before.family, "a locked name changed");
    assert.equal(after.birthday, before.birthday, "a locked birthday changed");
    assert.equal(after.skin, before.skin, "a locked skin changed");
    assert.equal(
      after.gender,
      before.gender,
      "a locked look row changed the gender",
    );
    towns.add(after.place);
  }
  assert.ok(towns.size >= 2, "Randomize never changed the unlocked town");
  // Unlock the name: it is drawn again.
  await page.locator("[data-lock=name]").click();
  await page.locator("#cr-random").click();
  await page.waitForTimeout(1500);
  const redrawn = await read();
  assert.ok(
    redrawn.given !== before.given || redrawn.family !== before.family,
    "an unlocked name was not redrawn",
  );

  // The birthday: the game's own picker, no system list.
  await page.locator(".date-trigger").click();
  await page.locator("[data-testid=birth-month-3]").click();
  await page.waitForFunction(() =>
    document.querySelector(".date-trigger").textContent.startsWith("March"),
  );
  await page.locator("[data-testid=birth-day-14]").click();
  await page.waitForFunction(() =>
    document.querySelector(".date-trigger").textContent.startsWith("March 14,"),
  );
  assert.match(
    await page.locator(".date-trigger").innerText(),
    /^March 14, \d{4} \(age \d+\)$/,
  );

  // The town is typed, from every state, and picked from a short list.
  await page.locator("#cr-town-search").fill("Marietta, Ohio");
  await page.locator("#cr-towns button").first().waitFor();
  assert.match(
    await page.locator("#cr-towns button").first().innerText(),
    /Marietta, Ohio/,
  );
  if (shots) await page.screenshot({ path: `${shots}/creator-town.png` });
  await page.locator("#cr-towns button").first().click();
  assert.match(
    await page.locator("#cr-place-summary-name").innerText(),
    /Marietta, Ohio/,
  );

  // Nothing in the creator is a system pop-up or a scrolling list.
  const bad = await page.evaluate(() => {
    const found = [];
    for (const node of document.querySelectorAll("#front *")) {
      if (/^(SELECT|DATALIST|OPTION|OPTGROUP)$/.test(node.tagName))
        found.push(`native ${node.tagName}`);
      if (
        node.tagName === "INPUT" &&
        /date|time|month|week|color/.test(node.type)
      )
        found.push(`native input ${node.type}`);
      if (node.getAttribute?.("list")) found.push("input list");
      const y = getComputedStyle(node).overflowY;
      if (
        /auto|scroll/.test(y) &&
        node.offsetParent &&
        node.scrollHeight > node.clientHeight + 1
      )
        found.push(`scrolls: ${node.id || node.className}`);
    }
    return found;
  });
  assert.deepEqual(
    bad,
    [],
    "a system pop-up or a scrolling list in the creator",
  );
  assert.deepEqual(errors, []);
  console.log("PASS locks, date picker, typed town; the panel never moved");
} finally {
  await browser.close();
}
