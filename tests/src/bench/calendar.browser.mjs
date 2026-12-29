/* global getComputedStyle, process, URL, console, document */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { finishTalk, playOpening } from "../../support/start-life.mjs";
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(30000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
  await page.goto(`http://localhost:${process.env.BENCH_PORT ?? 3000}/play`);
  await ready;
  // Always a fresh life: a continued one has moved on from its opening day.
  {
    const response = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/newlife",
      { timeout: 300000 },
    );
    await page.locator("#new-life").click();
    await page.locator("#new-advanced").click();
    await page.locator("#new-world").click();
    // The opening plays first, as a player sees it (start-life.mjs).
    await playOpening(
      page,
      (await (await response).json()).sceneMomentId ?? null,
    );
    const r = await response;
    assert.equal(r.status(), 200);
    console.log("Seed:", new URL(r.url()).searchParams.get("seed"));
  }
  await page.waitForFunction(
    () =>
      document.getElementById("card-name").textContent.trim() &&
      document.getElementById("card-clock").textContent.trim(),
  );
  const name = await page.locator("#card-name").innerText();
  const clock = await page.locator("#card-clock").textContent();
  console.log(
    "Player:",
    name,
    "Place:",
    await page.locator("#card-place").innerText(),
  );
  await page
    .locator('[data-tab="calendar"]')
    .first()
    .evaluate((e) => e.click());
  await page.locator(".calendar-board").waitFor();
  const tabs = page.locator(".week-tab");
  const rows = page.locator(".week-row");
  // Three weeks and Later along the top, seven days under them, today among them
  // and one day open (owner, Dec 29: the week-rows drawing).
  assert.equal(await tabs.count(), 4);
  assert.equal((await tabs.nth(3).innerText()).trim().toLowerCase(), "later");
  assert.equal(await rows.count(), 7);
  assert.equal(await page.locator(".week-row.today").count(), 1);
  assert.equal(await page.locator(".week-row.open").count(), 1);
  // Every tab and every page of Later, one after another.
  const eachPage = async (see) => {
    for (let tab = 0; tab < 4; tab += 1) {
      await tabs.nth(tab).click();
      const seen = new Set();
      for (;;) {
        const next = page.locator(".week-next-dates");
        const first = await rows.first().getAttribute("data-date");
        if (seen.has(first)) break;
        seen.add(first);
        await see();
        if (!(await next.count())) break;
        await next.click();
      }
    }
    await tabs.nth(0).click();
  };
  // Nothing scrolls as a page, and no row or thing on it is cut off.
  const fits = async () => {
    const out = await page.evaluate(() => {
      const body = document.querySelector("#sheet-body");
      const inside = (node, box) => {
        const r = node.getBoundingClientRect();
        const o = box.getBoundingClientRect();
        return r.bottom <= o.bottom + 1 && r.right <= o.right + 1;
      };
      return [
        ...(body.scrollHeight > body.clientHeight + 1 ? ["page scrolls"] : []),
        ...[...body.querySelectorAll(".week-row, .week-foot")]
          .filter((node) => !inside(node, body))
          .map((node) => `outside the panel: ${node.textContent.slice(0, 60)}`),
        ...[...body.querySelectorAll(".week-row .calendar-entry, .week-date")]
          .filter((node) => !inside(node, node.closest(".week-row")))
          .map((node) => `outside its row: ${node.textContent.slice(0, 60)}`),
      ];
    });
    assert.deepEqual(out, []);
  };
  const lines = [];
  await eachPage(async () => {
    await fits();
    for (const row of await rows.evaluateAll((nodes) =>
      nodes.map((r) => ({
        date: r.dataset.date,
        label: r.querySelector(".week-date").getAttribute("aria-label"),
        entries: [...r.querySelectorAll(".calendar-entry .what")].map((w) =>
          w.textContent.trim(),
        ),
      })),
    )) {
      // A day that holds something names it on its row.
      if (row.label.includes(". "))
        assert.ok(row.entries.length, `${row.date}: nothing named on its row`);
      lines.push(...row.entries.map((what) => `${row.date}|${what}`));
    }
  });
  console.log("Shown:", lines.join(" | "));
  assert.ok(lines.length, "nothing on the calendar");
  for (const line of lines)
    assert.ok(!/takes? effect|undefined/i.test(line), line);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: `${process.env.SHOTS ?? "test-results/proof/calendar"}/calendar-today.png`,
  });
  // More than birthdays (owner, Nov 1): the town's meetings and the holidays
  // stand with the family's birthdays, each kind named in a key (never a color),
  // and a kind can be hidden and shown again.
  const kinds = await page
    .locator(".calendar-key .key-chip")
    .evaluateAll((nodes) => nodes.map((n) => n.dataset.kind));
  console.log("Kinds:", kinds.join(", "));
  assert.ok(kinds.includes("holiday"), "no holidays on the calendar");
  assert.ok(kinds.includes("birthday"), "no birthdays on the calendar");
  assert.ok(kinds.length >= 3, `only ${kinds.join(", ")}`);
  // The owner's ruling (Nov 8: no colored dots and stripes per kind).
  assert.equal(
    await page.locator('[class*="kind-"]').count(),
    0,
    "a calendar element still carries a per-kind color class",
  );
  const chips = await page
    .locator(".calendar-key .key-chip")
    .evaluateAll((nodes) => nodes.map((n) => n.textContent.trim()));
  assert.ok(
    chips.every(Boolean) && new Set(chips).size === chips.length,
    "a kind in the key has no name of its own",
  );
  const stripes = await page
    .locator(".calendar-entry")
    .evaluateAll((nodes) =>
      nodes.map((n) => getComputedStyle(n).borderLeftWidth),
    );
  assert.ok(
    stripes.every((width) => width === "0px"),
    "an entry still has a colored stripe",
  );
  const holidays = async () => {
    let found = 0;
    await eachPage(async () => {
      found += await page
        .locator('.calendar-entry[data-kind="holiday"]')
        .count();
    });
    return found;
  };
  const before = await holidays();
  assert.ok(before > 0, "no holiday is shown");
  await page.locator('.calendar-key [data-kind="holiday"]').click();
  assert.equal(await holidays(), 0, "a hidden kind still shows");
  assert.equal(
    await page
      .locator('.calendar-key [data-kind="holiday"]')
      .getAttribute("aria-pressed"),
    "false",
  );
  await page.screenshot({
    path: `${process.env.SHOTS ?? "test-results/proof/calendar"}/calendar-holidays-hidden.png`,
  });
  await page.locator('.calendar-key [data-kind="holiday"]').click();
  assert.equal(await holidays(), before, "a shown kind did not come back");
  // The open row of an empty future day offers the skip, and the clock does not
  // move until it is pressed.
  await tabs.nth(2).click();
  const far = page
    .locator('.week-row:not(.open) .week-date:not([aria-label*=". "])')
    .first();
  await far.click();
  const open = page.locator(".week-row.open");
  assert.equal(await open.locator(".calendar-empty").count(), 1);
  const skip = open.locator(".go-to-day");
  assert.equal(await skip.count(), 1);
  assert.equal((await skip.innerText()).trim(), "Go to this day");
  assert.equal(await page.locator("#card-clock").textContent(), clock);
  // A future day with something on it lists it on its open row.
  let marked = false;
  for (let tab = 0; tab < 3 && !marked; tab += 1) {
    await tabs.nth(tab).click();
    const day = page.locator(
      '.week-row:not(.today):not(.past):has(.week-date[aria-label*=". "]) .week-date',
    );
    if (!(await day.count())) continue;
    await day.first().click();
    marked = true;
  }
  assert.ok(marked, "no future day in three weeks holds anything");
  assert.ok(
    (await open.locator(".calendar-entry .what").count()) > 0,
    "the open row lists what its day holds",
  );
  await fits();
  await page.screenshot({
    path: `${process.env.SHOTS ?? "test-results/proof/calendar"}/calendar-day.png`,
  });
  await page.setViewportSize({ width: 1024, height: 768 });
  const box = await page.locator("#sheet").boundingBox();
  assert.ok(
    box.x >= 0 &&
      box.y >= 0 &&
      box.x + box.width <= 1024 &&
      box.y + box.height <= 768,
  );
  const target = await page.locator(".week-row.open").getAttribute("data-date");
  await page.locator(".week-row.open .go-to-day").click();
  // Living weeks ahead runs the world day by day, which takes longer than a click.
  await page.waitForFunction(
    (before) =>
      document.getElementById("card-clock").innerText.trim() !== before,
    clock,
    { timeout: 180000 },
  );
  // The clock moves before the stop that ended the jump is drawn. A jump can end
  // on a stop (Continue), a scene's talk, or the day it asked for; stops can come
  // one after another, so each is answered until Week is ready again.
  const settled = () =>
    page.waitForFunction(
      () =>
        !document.getElementById("continue").hidden ||
        !document.getElementById("talk").hidden ||
        !document.getElementById("week").disabled,
      undefined,
      { timeout: 120000 },
    );
  await settled();
  const jumped = await page.locator("#card-clock").innerText();
  console.log("Calendar jump to", target, "->", jumped.replace("\n", " "));
  // It reached that day, or something the director fired stopped it on an earlier one.
  const stopped =
    (await page.locator("#continue").isVisible()) ||
    (await page.locator("#talk").isVisible());
  assert.ok(jumped.includes(String(Number(target.slice(-2)))) || stopped);
  // A stop that holds the clock offers no jump: Go to this day is not drawn while Continue shows.
  if (
    (await page.locator("#continue").isVisible()) &&
    !(await page.locator("#talk").isVisible())
  ) {
    await page.locator('.side-button[data-tab="calendar"]').click();
    await page.locator(".calendar-board").waitFor();
    await page.locator(".week-tab").nth(1).click();
    await page.locator(".week-row .week-date").first().click();
    assert.equal(
      await page.locator(".week-row.open .go-to-day").count(),
      0,
      "a stop is open, yet the calendar offers Go to this day",
    );
    await page.getByTestId("sheet-close").click();
  }
  // Week advances seven days, Day one.
  for (let i = 0; i < 8; i++) {
    const answered = await page.evaluate(
      () =>
        document.getElementById("talk").hidden &&
        document.getElementById("continue").hidden,
    );
    if (answered) break;
    // A stop's scene can open its talk a moment after Continue shows, hiding
    // Continue: click whichever is on screen when the click lands.
    // A button seen a moment ago can be gone by the click (a scene moves on): a missed click is
    // not a failure, the loop looks again.
    // An open talk is played to its end as a player would (its lines, a
    // reply, Leave); only Leave or Continue left it open on every try.
    if (await page.locator("#talk").isVisible()) await finishTalk(page);
    else
      await page
        .locator("#continue:visible")
        .first()
        .click({ timeout: 5000 })
        .catch(() => {});
    await settled();
  }
  const week = page.locator("#week");
  assert.ok((await week.innerText()).trim());
  await week.waitFor();
  await page.waitForFunction(() => !document.getElementById("week").disabled);
  const beforeWeek = await page.locator("#card-clock").innerText();
  await week.click();
  await page.waitForFunction(
    (before) =>
      document.getElementById("card-clock").innerText.trim() !== before,
    beforeWeek,
  );
  console.log("Week ->", await page.locator("#card-clock").innerText());
  assert.deepEqual(errors, []);
  console.log(
    "PASS week rows, Later, nothing cut off, key chips, day selection, unchanged clock, responsive panel, Go to this day, Week",
  );
} finally {
  await browser.close();
}
