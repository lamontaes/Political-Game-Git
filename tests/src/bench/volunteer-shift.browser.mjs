/* global process, URL, console */
// Asking for volunteers: the campaign board stays open and shows the count and the name of everyone
// who said yes, and no empty talk box opens over it. Usage:
// SEED=<seed> node tests/src/bench/volunteer-shift.browser.mjs [screenshot-dir]
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { filedInANewLife } from "../../support/start-life.mjs";
import { boardButton, openCampaign } from "../../support/campaign-board.mjs";
import { devModeOn, devEveryoneSaysYes } from "../../support/dev-setup.mjs";

const shots = process.argv[2];
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER || undefined,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(60000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto(`${base}/play`);
  const person = JSON.stringify({
    givenName: "Pat",
    familyName: "Candidate",
    gender: "nonbinary",
    birthYear: 1980,
    birthMonth: 6,
    birthDay: 15,
  });
  // A town with a race to file for within the two years the check waits. Filing opens on a set day:
  // the weeks go by until a race is open.
  await filedInANewLife(page, base, person);
  // The people the ask reaches are cast yes, through their own decision (dev mode, on the Calendar).
  await devModeOn(page);
  assert.ok(await devEveryoneSaysYes(page), "the player knows no one to ask");
  await openCampaign(page);
  const ask = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/campaign/act",
  );
  await boardButton(page, "volunteer").click();
  const result = await (await ask).json();
  const asked = result.answers;
  console.log(
    `Asked ${asked.length}, ${asked.filter((a) => a.yes).length} said yes, ${result.volunteers} volunteers`,
  );
  assert.ok(asked.length > 0, "nobody was asked");
  const yes = asked.filter((a) => a.yes).map((a) => a.name);
  assert.ok(yes.length > 0, "nobody said yes");
  await page.locator(".campaign-board").first().waitFor();
  await page.waitForTimeout(900);
  const board = await page.locator("#sheet-body").innerText();
  assert.deepEqual(
    yes.filter((name) => !board.includes(name)),
    [],
    "said yes, and not named on the board",
  );
  assert.ok(
    board.includes(String(result.volunteers)),
    "the board has no volunteer count",
  );
  assert.equal(
    await page.locator("#talk:visible").count(),
    0,
    "a talk box with nobody speaking",
  );
  if (shots)
    await page.screenshot({ path: `${shots}/volunteers-1440x900.png` });
  assert.deepEqual(errors, []);
  console.log("volunteer shift: pass");
} finally {
  await browser.close();
}
