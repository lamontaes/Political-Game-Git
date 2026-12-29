/* global process, console, URL, document */
// The finish line of play-stop-11: in a place drawn on the bench (npm run bench), a grown resident
// files for a local seat and, the first week after filing, gives a speech, asks for an interview
// and calls donors. Each result must show a scene or a result line; Call donors raises money from
// a named person; a grayed action says why. Photographed at 1440x900 into CAMPAIGN_SHOTS.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { URLSearchParams } from "node:url";
import { fileWhenFilingOpens } from "../../support/start-life.mjs";
import { boardButton, openCampaign } from "../../support/campaign-board.mjs";

const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(60000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const shots = process.env.CAMPAIGN_SHOTS;
try {
  const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
  await page.goto(`${base}/play`);
  await ready;
  const person = JSON.stringify({
    givenName: "Pat",
    familyName: "Candidate",
    gender: "nonbinary",
    birthYear: 1980,
    birthMonth: 6,
    birthDay: 15,
  });
  // A seed the game draws, a date a grown resident can file from (as campaign.browser.mjs does).
  const seed =
    process.env.GOLDEN_PATH_SEED ??
    (await (await page.request.get(`${base}/api/seed`)).json()).seed;
  const made = await page.request.post(
    `${base}/api/newlife?${new URLSearchParams({ seed, date: "2026-10-12", person })}`,
    { timeout: 300000 },
  );
  assert.equal(made.status(), 200);
  const world = { seed };
  await page.reload();
  await page.locator("#front-continue").waitFor();
  await page.locator("#front-continue").click();
  await page.waitForFunction(() =>
    document.getElementById("card-name").textContent.trim(),
  );
  console.log(
    "Place:",
    await page.locator("#card-place").innerText(),
    "seed",
    world.seed,
  );
  const { contestId } = await fileWhenFilingOpens(page);
  assert.ok(contestId, "the player could file for nothing in this town");
  console.log("Filed for:", contestId);
  const results = [];
  // Give a speech. With no stand set the button says why it can't be given; once one is set on
  // Where I stand, x goes back to Campaign and the speech is about that stand.
  {
    await openCampaign(page);
    assert.ok(
      await boardButton(page, "speech").isDisabled(),
      "a speech with no stand set",
    );
    assert.ok(await boardButton(page, "speech").getAttribute("data-reason"));
    await boardButton(page, "where-i-stand").click();
    // The player's column is headed by their own first name, as every rival's is by theirs.
    await page.locator(".stand-table").waitFor();
    assert.equal(
      await page.locator(".stand-table .head-card b").first().textContent(),
      JSON.parse(person).givenName,
      `Where I stand doesn't head the player's column with their first name`,
    );
    const question = await page
      .locator(".stand-question")
      .first()
      .getAttribute("data-question");
    const press = async (side) => {
      const set = page.waitForResponse(
        (r) => new URL(r.url()).pathname === "/api/campaign/platform",
      );
      await page.locator(`[data-testid="stand-${side}"]`).first().click();
      assert.equal((await set).status(), 200);
    };
    // Pressing the side already taken takes the stand off; then it is set for good.
    await press("for");
    await press("for");
    await press("against");
    await page.locator('[data-testid="sheet-close"]').click();
    await page.locator(".campaign-board").first().waitFor();
    await boardButton(page, "speech").click();
    const about = page.locator(".speech-about .pick");
    await about.first().waitFor();
    assert.equal(await about.count(), 1, "one stand is set, so one is offered");
    assert.equal(await about.first().getAttribute("data-value"), question);
    assert.match(await about.first().innerText(), /^Against /);
    const gave = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/campaign/speech",
      { timeout: 60000 },
    );
    await page.locator('[data-testid="speech-give"]').click();
    const response = await gave;
    assert.equal(response.status(), 200);
    const body = await response.json();
    console.log(
      "Give a speech",
      JSON.stringify({
        reached: body.reached,
        place: body.scene.place,
      }),
    );
    assert.ok(body.scene.backdrop.url, "the speech shows where it was given");
    results.push({ name: "Give a speech", body });
  }
  for (const name of ["interview", "calls"]) {
    await openCampaign(page);
    const go = boardButton(page, name);
    if (await go.isDisabled()) {
      const why = await go.getAttribute("data-reason");
      assert.ok(why, `${name} is grayed and does not say why`);
      console.log(`${name}: grayed: ${why}`);
      results.push({ name, grayed: true });
      continue;
    }
    const day = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/campaign/day",
      { timeout: 60000 },
    );
    await go.click();
    let picked;
    if (name === "calls") {
      picked = await page
        .locator('.phone-who .roster-row[aria-pressed="true"]')
        .getAttribute("data-key");
      assert.ok(picked);
      await page.locator('[data-testid="phone-who-call"]').click();
      await page.locator("#talk-choices button.reply").first().click();
    }
    const response = await day;
    assert.equal(response.status(), 200);
    const body = await response.json();
    if (name === "calls") {
      const query = new URL(response.url()).searchParams;
      assert.equal(query.get("oneCall"), "1");
      assert.equal(query.get("personId"), picked);
      if (!body.paused && body.kind) {
        assert.equal(body.calls.length, 1);
        assert.equal(body.calls[0].personId, picked);
      }
    }
    console.log(name, JSON.stringify(body).slice(0, 500));
    await page.waitForTimeout(600);
    if (shots)
      await page.screenshot({
        path: `${shots}/campaign-${name}.png`,
      });
    results.push({ name, body });
  }
  assert.ok(results.length === 3);
  assert.deepEqual(errors, []);
  console.log("DONE");
} finally {
  await browser.close();
}
