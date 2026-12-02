/* global document, console, process */
// Every disabled button on the creator, the date card's time buttons and the talk box says why on
// hover, on the one plate (owner, Dec 1: "put the reason on the disabled button itself. but in the
// way where you hover over it and then it tells you"), and carries no native title. A button that is
// pressable carries no reason. Plays a new life in a drawn place. Run with BENCH_PORT and BENCH_BROWSER.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startLife, someoneToTalkTo } from "../../support/start-life.mjs";
const port = process.env.BENCH_PORT ?? "3000";
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(120000);

/** A disabled button names its reason, a pressable one names none, and neither has a native title. */
async function agreesOn(page, id) {
  const state = await page.evaluate((id) => {
    const node = document.getElementById(id);
    return {
      disabled: node.disabled,
      reason: node.dataset.reason ?? "",
      title: node.getAttribute("title"),
    };
  }, id);
  assert.equal(state.title, null, `${id} carries a native title`);
  if (state.disabled)
    assert.ok(state.reason.length > 0, `${id} is disabled and says nothing`);
  else assert.equal(state.reason, "", `${id} is pressable but has a reason`);
  return state;
}

/** Resting the pointer on a visible button shows its reason on the plate. */
async function hoverOn(page, id, reason) {
  const box = await page.locator(`#${id}`).boundingBox();
  assert.ok(box, `${id} is not on screen to hover`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const plate = page.locator(".reason-plate:not([hidden])");
  await plate.waitFor();
  assert.equal((await plate.innerText()).trim(), reason);
  if (process.env.BENCH_SHOT)
    await page.screenshot({ path: `${process.env.BENCH_SHOT}-${id}.png` });
  await page.mouse.move(4, 4);
  await page.locator(".reason-plate").waitFor({ state: "hidden" });
}

try {
  const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
  await page.goto(`http://localhost:${port}/play`);
  await ready;
  // The creator: nothing changed yet, so Reset and Undo are disabled and say why.
  await page.locator("#new-life").click();
  await page.locator("#new-start").click();
  await page.locator("#cr-screen:not([hidden])").waitFor();
  await page.waitForTimeout(800);
  for (const id of ["cr-reset", "cr-undo"]) {
    const state = await agreesOn(page, id);
    assert.equal(
      state.disabled,
      true,
      `${id} is pressable with nothing to undo`,
    );
  }
  // Before a gender is chosen the look column is not drawn: resting the pointer where its
  // buttons would be shows no plate (a reason is never given for a button nobody can see).
  const hidden = await page.locator("#cr-undo").boundingBox();
  await page.mouse.move(
    hidden.x + hidden.width / 2,
    hidden.y + hidden.height / 2,
  );
  await page.waitForTimeout(400);
  assert.equal(
    await page.locator(".reason-plate:not([hidden])").count(),
    0,
    "a reason is shown for a button that is not drawn",
  );
  await page.mouse.move(4, 4);
  // Once drawn, with nothing changed, each says why on hover.
  await page
    .locator("#cr-screen button", { hasText: "Female" })
    .first()
    .click();
  const options = page.locator("#cr-rows button");
  await options.first().waitFor();
  await page.waitForTimeout(600);
  for (const id of ["cr-reset", "cr-undo"]) {
    const state = await agreesOn(page, id);
    await hoverOn(page, id, state.reason);
  }
  // A change in the look makes both pressable, and a pressable button names no reason.
  for (
    let at = 0;
    at < 12 && (await page.locator("#cr-undo").isDisabled());
    at += 1
  ) {
    await options.nth(at).click();
    await page.waitForTimeout(500);
  }
  for (const id of ["cr-reset", "cr-undo"]) {
    const state = await agreesOn(page, id);
    assert.equal(state.disabled, false, `${id} is disabled after a change`);
  }
  await page.context().close();

  // The room: the date card's time buttons and the talk box's scales.
  const lifePage = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  lifePage.setDefaultTimeout(120000);
  const life = await startLife(lifePage, {
    url: `http://localhost:${port}/play`,
    fresh: true,
  });
  console.log("Place:", life.placeName, "Seed:", life.seed);
  for (const id of ["hour", "day", "week"]) await agreesOn(lifePage, id);
  const talkable = await someoneToTalkTo(lifePage);
  await talkable.first().click();
  await lifePage.locator("#talk-strip .talk-speaker").waitFor();
  await lifePage.waitForTimeout(800);
  const scales = await agreesOn(lifePage, "talk-lie");
  console.log("Scales disabled:", scales.disabled, "reason:", scales.reason);
  if (scales.disabled) await hoverOn(lifePage, "talk-lie", scales.reason);
  console.log("PASS disabled buttons say why on hover");
} finally {
  await browser.close();
}
