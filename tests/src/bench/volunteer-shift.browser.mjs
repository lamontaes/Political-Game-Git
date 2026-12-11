/* global process, URL, URLSearchParams, console, document */
// Asking for volunteers is a scene (owner: every campaign act is a scene): the
// campaign office with the player at it, each person asked the next Continue
// with what they said, then the total; the campaign record's volunteer count
// moves by the yeses. Usage: SEED=<seed> node tests/src/bench/volunteer-shift.browser.mjs [screenshot-dir]
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { chooseTrailAct } from "../../support/trail-act.mjs";
import { fileWhenFilingOpens } from "../../support/start-life.mjs";
import { openCampaignTrail } from "../../support/campaign-trail.mjs";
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
  const seed =
    process.env.SEED ??
    (await (await page.request.get(`${base}/api/seed`)).json()).seed;
  await page.request.post(
    `${base}/api/newlife?${new URLSearchParams({ seed, date: "2026-10-12", person })}`,
    { timeout: 300000 },
  );
  await page.reload();
  await page.locator("#front-continue").click();
  await page.waitForFunction(() =>
    document.getElementById("card-name").textContent.trim(),
  );
  console.log(
    "Seed:",
    seed,
    "Place:",
    await page.locator("#card-place").innerText(),
  );
  // Filing opens on a set day: the weeks go by until a race is open.
  const filed = (await fileWhenFilingOpens(page)).contestId;
  assert.ok(filed, "the player could file for nothing in this town");
  // The people the ask reaches are cast yes, through their own decision (dev mode, on the Calendar).
  await devModeOn(page);
  assert.ok(await devEveryoneSaysYes(page), "the player knows no one to ask");
  await openCampaignTrail(page);
  const ask = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/campaign/act",
  );
  await (await chooseTrailAct(page, /^Volunteers$/)).click();
  const result = await (await ask).json();
  const asked = result.answers;
  console.log(
    `Asked ${asked.length}, ${asked.filter((a) => a.yes).length} said yes, ${result.volunteers} volunteers`,
  );
  assert.ok(asked.length > 0, "nobody was asked");
  // The scene: one person per Continue, in the order asked, then the total. Everyone asked has
  // their own words, a no as much as a yes: campaignAnswer words a decline as it words an agree,
  // and main's screen drew each one asked with their line. A silent one fails here by name.
  assert.deepEqual(
    asked
      .filter((a) => !a.line)
      .map((a) => `${a.name} (${a.yes ? "yes" : "no"})`),
    [],
    "asked, with nothing to say",
  );
  const heard = asked.filter((a) => a.line);
  assert.ok(heard.length > 0, "nobody was heard");
  const said = [];
  for (let i = 0; i <= heard.length; i += 1) {
    await page.locator("#talk:visible").waitFor();
    await page.waitForTimeout(900);
    said.push({
      who: (await page.locator("#talk-name").innerText()).trim(),
      text: (await page.locator("#talk-lines").innerText()).trim(),
    });
    if (shots && i < 3)
      await page.screenshot({
        path: `${shots}/volunteers-${i + 1}-1440x900.png`,
      });
    if (i < heard.length) await page.locator("#talk-next").click();
  }
  assert.ok(
    said.every((step) => step.text),
    "a speech block with nothing in it",
  );
  for (const [at, answer] of heard.entries()) {
    assert.equal(said[at].text, answer.line, `ask ${at + 1}`);
    assert.equal(said[at].who, answer.name, `who ${at + 1}`);
    // The name is the speaker label above the line, never narrated inside it
    // (campaign-asks-spoken.test.ts keeps the family name out of the line).
    assert.ok(
      !/undefined|\{/.test(answer.line) && !answer.line.includes(answer.name),
      answer.line,
    );
  }
  // Each yes is named again before the count, in the Campaign bank's own words.
  assert.deepEqual(
    heard
      .filter((a) => a.yes && !(a.said && said.at(-1).text.includes(a.said)))
      .map((a) => a.name),
    [],
    "said yes, and not named before the count",
  );
  // The total is the campaign record's count, worded, with no "asked N, M said yes" counter.
  console.log("total block:", JSON.stringify(said.at(-1).text));
  assert.match(said.at(-1).text, /volunteer/, "no total after the last ask");
  assert.doesNotMatch(said.at(-1).text, /Asked \d+/, "a counter line");
  assert.deepEqual(errors, []);
  console.log("volunteer shift: pass");
} finally {
  await browser.close();
}
