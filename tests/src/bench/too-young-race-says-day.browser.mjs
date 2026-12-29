/* global process, console, document */
// A race the player is too young to file for says on its disabled File for it, on hover, the age
// to file, the player's age and the day they reach it (E23, Dec 4: the day was in the filing
// overlay until the Oct 28 sitting removed that rules panel; the Dec 1 ruling puts a refusal's
// reason on the disabled button). A fresh life on the bench (npm run bench) at a drawn place,
// the Elections page, each race's page in turn. Every race the player is too young for names a
// day in the reason; a place whose races are all open to the player is reported, not passed.
//   BENCH_BROWSER=/opt/pw-browsers/chromium node tests/src/bench/too-young-race-says-day.browser.mjs [shots dir]
import assert from "node:assert/strict";
import { URLSearchParams } from "node:url";
import { chromium } from "playwright";
import { finishTalk, startLife } from "../../support/start-life.mjs";

const [shots] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(900000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
/** Opens Politics, Campaigns and reads, race by race, the hover reason of each disabled File for it that is an age refusal. */
async function tooYoungReasons(page, shotPath) {
  await page.locator('.side-button[data-tab="politics"]').click();
  await page.locator("#sheet:not([hidden])").waitFor();
  await page.locator('#sheet-tabs [data-tab="campaigns"]').click();
  await page.locator("#sheet-body .roster-row").first().waitFor();
  const rows = page.locator("#sheet-body .roster-row[data-contest]");
  const count = await rows.count();
  const reasons = [];
  for (let at = 0; at < count; at += 1) {
    await rows.nth(at).click();
    await page.locator("#sheet-body .roster-page").waitFor();
    await page.waitForTimeout(300);
    const reason = await page.evaluate(() => {
      const stuck = [
        ...document.querySelectorAll(
          '#sheet-body [data-testid="file-for-it-disabled"]',
        ),
      ].find((b) => /age to file/i.test(b.dataset.reason ?? ""));
      return stuck ? stuck.dataset.reason : null;
    });
    if (reason) {
      reasons.push(reason);
      if (shotPath && reasons.length === 1) {
        const stuck = page
          .locator('#sheet-body [data-testid="file-for-it-disabled"]')
          .first();
        const box = await stuck.boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.locator(".reason-plate:not([hidden])").waitFor();
        await page.screenshot({ path: shotPath });
        await page.mouse.move(4, 4);
      }
    }
  }
  console.log(`${count} races, ${reasons.length} too young:`);
  for (const reason of reasons) console.log(`   ${reason}`);
  return reasons;
}

try {
  const life = await startLife(page, { fresh: true });
  console.log("Place:", life.placeName, "Seed:", life.seed);
  await finishTalk(page);
  const close = page.locator("#sheet-close");
  if (await close.isVisible()) await close.click();
  const reasons = await tooYoungReasons(
    page,
    shots ? `${shots}/too-young-race.png` : null,
  );
  assert.ok(
    reasons.length > 0,
    "no race the new player is too young for at this place",
  );
  // A life at 18 starts on January 20, 2025 and no minimum age is reached in 2025, so the year
  // is printed (the words drop it only for a day in the year the game is in).
  for (const reason of reasons)
    assert.match(
      reason,
      /You reach it on [A-Z][a-z]+ \d{1,2}, \d{4}\.$/,
      `no day in: ${reason}`,
    );
  // The other form: a day in the year the game is in is said without its year. A life that begins
  // at 23 and turns 25 in May of the game's second year, looked at in January of that year, is
  // too young on the House's last filing day (April), and May 15 is in the year it is. Play there
  // week by week (the server's own advance, as the page's Week does) until the House race says so.
  const person = JSON.stringify({
    givenName: "Pat",
    familyName: "Candidate",
    gender: "nonbinary",
    birthYear: 2001,
    birthMonth: 5,
    birthDay: 15,
  });
  const seed = (await (await page.request.get(`${base}/api/seed`)).json()).seed;
  const made = await page.request.post(
    `${base}/api/newlife?${new URLSearchParams({ seed, date: "2025-01-20", person })}`,
    { timeout: 300000 },
  );
  assert.equal(made.status(), 200);
  const post = async (path) => {
    const res = await page.request.post(base + path, { timeout: 300000 });
    return { ok: res.ok(), body: await res.json().catch(() => ({})) };
  };
  const heldStops = async (packet) => {
    let held = packet;
    for (let n = 0; held?.kind === "stop" && n < 50; n += 1)
      held = (
        await post(
          `/api/resume?${new URLSearchParams({ pauseId: held.pauseId ?? "" })}`,
        )
      ).body.packet;
  };
  const week = async () => {
    let { ok, body } = await post("/api/advance?mode=week");
    for (
      let n = 0;
      ok &&
      body.packet &&
      !["complete", "choice"].includes(body.packet.kind) &&
      n < 50;
      n += 1
    )
      ({ ok, body } = await post(
        `/api/resume?${new URLSearchParams({ pauseId: body.packet.pauseId ?? "" })}`,
      ));
    if (!ok && /polling place first/.test(JSON.stringify(body))) {
      await post("/api/polling-place/leave");
      await heldStops(
        (await (await page.request.get(`${base}/api/title`)).json()).life
          ?.packet,
      );
    } else if (!ok)
      throw new Error(`A week of play failed: ${JSON.stringify(body)}`);
  };
  let day = null;
  for (let weeks = 0; weeks < 80 && !day; weeks += 1) {
    const date = (await (await page.request.get(`${base}/api/title`)).json())
      .life?.date;
    const races = await (
      await page.request.get(`${base}/api/government/local-races`)
    ).json();
    day = (races.races ?? races).find(
      (r) =>
        r.cannotFile?.rule === "minimum-age" &&
        r.cannotFile.metOn.slice(0, 4) === date.slice(0, 4) &&
        (r.playerMayFile || r.cannotFile.metOn > r.filingDeadline),
    );
    if (!day) await week();
  }
  assert.ok(
    day,
    "no race this life is too young for, reached in the year the game is in",
  );
  await page.reload();
  await page.locator("#front-continue").waitFor();
  await page.locator("#front-continue").click();
  await page.waitForFunction(() =>
    document.getElementById("card-name").textContent.trim(),
  );
  await finishTalk(page).catch(() => {});
  console.log(
    "Second life, begun at 23, seed",
    seed,
    "Place:",
    await page.locator("#card-place").innerText(),
    "on",
    await page.locator("#card-clock").innerText(),
  );
  const later = await tooYoungReasons(
    page,
    shots ? `${shots}/too-young-race-this-year.png` : null,
  );
  for (const reason of later)
    assert.match(
      reason,
      /You reach it on [A-Z][a-z]+ \d{1,2}(, \d{4})?\.$/,
      `no day in: ${reason}`,
    );
  assert.ok(
    later.some((r) => /You reach it on [A-Z][a-z]+ \d{1,2}\.$/.test(r)),
    "no race whose age is reached this year, said without a year",
  );
  assert.deepEqual(errors, [], "page errors");
  console.log("PASS a too-young race says the day the player reaches the age");
} finally {
  await browser.close();
}
