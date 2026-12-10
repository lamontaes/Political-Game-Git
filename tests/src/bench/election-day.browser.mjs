/* global process, URLSearchParams, console, document, fetch, innerHeight, getComputedStyle */
// Election day and night in the bench (npm run bench): a grown player in a
// place drawn from all 56 files for the soonest race they may enter, jumps
// the calendar to the week before, and plays Day by Day. Election morning
// opens with the canvass (Go canvassing), then the choice (Go vote, the
// ballot, marked for the first candidate). That night the returns pop-up
// steps through every place to the call; then the concession or victory
// scene. Each beat is photographed at 1440x900 into EDAY_SHOTS. EDAY_SEED
// replays a place; BENCH_PORT picks the server.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { drawPlace } from "../../../scripts/core2-year/place.ts";
import { devModeOn, devRunUntilMayFile } from "../../support/dev-setup.mjs";

// Pinned: without EDAY_SEED the check plays the place the polling check plays
// (Hampstead, Maryland); the check files for the race asking the fewest
// signatures and gathers them at the doors, so the player is on the ballot. EDAY_SEED draws up to
// six places from that seed.
const PINNED_SEED = "39ec0fdc-2c02-4e33-a7b7-e193551af953";
const runSeed = process.env.EDAY_SEED ?? PINNED_SEED;
const drawn = Boolean(process.env.EDAY_SEED);
const shots = process.env.EDAY_SHOTS;
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(180000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const shot = async (name) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};
// The ballot at the polls, the player's or a household member's: it fits the window, and a mark far
// down a long paper keeps the voter's place.
async function checkBallotFits() {
  // What I know about them comes from the player's own record a moment
  // after the paper: the picture waits for its first candidate.
  await page
    .locator("#ballot .ballot-know .ballot-person")
    .first()
    .waitFor({ timeout: 15000 })
    .catch(() => {});
  // The ballot fits the window (pl-ballot): a long one scrolls inside its
  // paper, and "What I know about them" stays on screen beside it.
  const fit = await page.evaluate(() => {
    const box = (s) => document.querySelector(s)?.getBoundingClientRect();
    const panel = box("#ballot");
    const know = box(".ballot-know .sechead");
    const leave = box("#ballot-leave");
    const side = document.querySelector("#ballot .ballot-know");
    return {
      // A "What I know" list longer than the panel scrolls; it is never cut off.
      sideCut:
        side !== null &&
        side.scrollHeight > side.clientHeight + 1 &&
        !["auto", "scroll"].includes(getComputedStyle(side).overflowY),
      bottom: Math.round(panel.bottom),
      leave: leave ? Math.round(leave.bottom) : null,
      height: innerHeight,
      know: know ? Math.round(know.top) : null,
    };
  });
  console.log("BALLOT FIT:", JSON.stringify(fit));
  assert.ok(
    fit.bottom <= fit.height,
    `the ballot runs ${fit.bottom - fit.height}px past the window`,
  );
  // Where the paper has a "What I know" column (a voter who knows the candidates), it is on screen.
  if (fit.know !== null)
    assert.ok(
      fit.know >= 0 && fit.know < fit.height,
      "What I know about them is not on screen beside the ballot",
    );
  assert.ok(!fit.sideCut, "What I know about them is cut off, not scrollable");
  assert.ok(
    fit.leave !== null && fit.leave <= fit.height,
    "Leave is not on screen under the ballot",
  );
  // A mark far down a long ballot keeps the paper where the voter was: the
  // redraw never throws them back to the first race.
  const long = await page.evaluate(() => {
    const sheet = document.querySelector("#ballot .ballot-sheet");
    if (!sheet || sheet.scrollHeight <= sheet.clientHeight) return false;
    sheet.scrollTop = sheet.scrollHeight;
    return true;
  });
  if (long) {
    const before = await page.evaluate(
      () => document.querySelector("#ballot .ballot-sheet").scrollTop,
    );
    await page.locator("#ballot .ballot-choice:not([disabled])").last().click();
    await page.waitForTimeout(1500);
    const after = await page.evaluate(
      () => document.querySelector("#ballot .ballot-sheet")?.scrollTop ?? 0,
    );
    console.log("BALLOT SCROLL:", before, after);
    assert.ok(
      after > before / 2,
      `a mark threw the ballot back from ${before}px to ${after}px`,
    );
  }
}
try {
  const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
  await page.goto(`${base}/play`);
  await ready;
  const person = JSON.stringify({
    givenName: "Pat",
    familyName: "Candidate",
    gender: "female",
    birthYear: 1985,
    birthMonth: 6,
    birthDay: 1,
  });
  let filed = null;
  let place = null;
  let personId = null;
  for (let draw = 0; draw < (drawn ? 6 : 1) && !filed; draw += 1) {
    place = drawn
      ? drawPlace(`${runSeed}:${draw}`, "election-day")
      : drawPlace(runSeed, "polling-0");
    const made = await page.request.post(
      `${base}/api/newlife?${new URLSearchParams({ seed: place.seed, placeKey: place.key, person })}`,
      { timeout: 600000 },
    );
    assert.equal(made.status(), 200);
    personId = (await made.json()).personId;
    await page.reload();
    await page.locator("#front-continue").click();
    await page.waitForFunction(() =>
      document.getElementById("card-name").textContent.trim(),
    );
    // A race is open for filing only once its window has come: dev mode runs
    // the world until one does, as the polling check does.
    await devModeOn(page);
    const opened = await devRunUntilMayFile(page);
    assert.equal(opened.reason, "event", "no seat opened its filing window");
    filed = await page.evaluate(async () => {
      const gov = await (await fetch("/api/government")).json();
      // The race with the fewest signatures to gather, the earlier date
      // first; the player gathers them at the doors below, as a player does.
      const rows = [...(gov.contests ?? [])].sort(
        (a, b) =>
          a.signaturesAsked - b.signaturesAsked ||
          a.contest.electionDate.localeCompare(b.contest.electionDate) ||
          a.contest.id.localeCompare(b.contest.id),
      );
      for (const { contest } of rows) {
        const r = await fetch(
          `/api/file?${new URLSearchParams({ contestId: contest.id })}`,
          { method: "POST" },
        );
        const body = await r.json().catch(() => ({}));
        if (
          r.ok &&
          ["petitioning", "on-ballot"].includes(body.filing?.status ?? "")
        )
          return { contest, filing: body.filing };
      }
      return null;
    });
  }
  assert.ok(filed, "no race the player could enter");
  const filingRow = filed.filing;
  filed = filed.contest;
  console.log(
    `Place: ${place.name} (${place.key}), run seed ${place && runSeed}, place seed ${place.seed}; race ${filed.id} on ${filed.electionDate}`,
  );
  // The week before: a calendar jump, past every stop as a player would.
  const week = new Date(Date.parse(filed.electionDate) - 7 * 86400000)
    .toISOString()
    .slice(0, 10);
  // Every stop the player's clock holds is continued past, as a player
  // would: whatever is pending now (a filing visit, a scene), then each one
  // the jump reaches. A choice is left to the character.
  const settle = async (packet) => {
    let at = packet;
    for (let i = 0; i < 50 && at?.kind === "stop"; i += 1) {
      const r = await page.request.post(
        `${base}/api/resume?${new URLSearchParams({ pauseId: at.pauseId })}`,
        { timeout: 600000 },
      );
      at = (await r.json().catch(() => ({}))).packet;
    }
    return at;
  };
  const current = async () =>
    (
      await (
        await page.request.post(
          `${base}/api/play?${new URLSearchParams({ id: personId })}`,
          { timeout: 600000 },
        )
      ).json()
    ).packet;
  // A race that asks signatures: the player knocks on doors until the doors
  // ask for the vote instead (the petition's own read), a day at a time.
  if (filingRow.status === "petitioning") {
    let gathered = false;
    for (let outing = 0; outing < 200 && !gathered; outing += 1) {
      await settle(await current());
      const view = await (
        await page.request.get(`${base}/api/campaign?id=${personId}`)
      ).json();
      const petition = view.campaigns.find(
        (c) => c.filing.id === filingRow.id,
      )?.petition;
      assert.ok(petition, "a petitioning filing has a petition");
      if (!petition.asksAtDoors) {
        gathered = true;
        break;
      }
      const day = await page.request.post(
        `${base}/api/campaign/day?${new URLSearchParams({ filingId: filingRow.id, kind: "canvass" })}`,
        { timeout: 600000 },
      );
      const body = await day.json().catch(() => ({}));
      if (day.ok() && body.packet?.kind === "stop") await settle(body.packet);
      // Out of hours today: the next day, as a player would let it pass.
      if (!day.ok())
        await settle(
          (
            await (
              await page.request.post(`${base}/api/advance?mode=day`, {
                timeout: 600000,
              })
            ).json()
          ).packet,
        );
    }
    assert.ok(gathered, "the doors never reached the petition's target");
  }
  for (let step = 0; step < 200; step += 1) {
    await settle(await current());
    const r = await page.request.post(
      `${base}/api/advance?${new URLSearchParams({ mode: "calendar", date: week })}`,
      { timeout: 600000 },
    );
    const body = await r.json().catch(() => ({}));
    if (/can't go backward/.test(JSON.stringify(body))) break;
    if (!r.ok() && /polling place first/.test(JSON.stringify(body))) {
      await page.request.post(
        `${base}/api/polling-place/leave?${new URLSearchParams({ id: personId })}`,
      );
      continue;
    }
    if (!r.ok())
      assert.fail(
        `${JSON.stringify(body).slice(0, 200)}; pending ${JSON.stringify(await current()).slice(0, 400)}`,
      );
    if (body.packet?.kind === "stop") {
      await settle(body.packet);
      continue;
    }
    break;
  }
  // The clerk has checked the petition by now: the player is on the ballot.
  const onBallot = await (
    await page.request.get(`${base}/api/government?id=${personId}`)
  ).json();
  assert.equal(
    onBallot.filings.find((f) => f.id === filingRow.id)?.status,
    "on-ballot",
    "the player's filing is not on the ballot",
  );
  await page.reload();
  await page
    .locator("#front-continue")
    .click()
    .catch(() => {});
  // Day by day to election morning.
  const morning = page.locator("#election-day:not([hidden])");
  for (let day = 0; day < 60; day += 1) {
    if (await morning.isVisible().catch(() => false)) break;
    // A scene on the way (a neighbor cutting the line) is lived through: its Continue, then Leave.
    const nextLine = page.locator("#talk-next:visible");
    for (let line = 0; line < 12 && (await nextLine.count()); line += 1)
      await nextLine
        .first()
        .click({ timeout: 5000 })
        .catch(() => {});
    // A conversation on the way asks for a reply: the first offered is chosen, as a player might.
    const reply = page.locator("#talk-choices button:visible");
    if (await reply.count())
      await reply
        .first()
        .click({ timeout: 5000 })
        .catch(() => {});
    const talk = page.locator("#talk-leave");
    if (await talk.isVisible().catch(() => false))
      await talk.click({ timeout: 5000 }).catch(() => {});
    const resume = page.locator("#continue:not([hidden])");
    if (await resume.isVisible().catch(() => false))
      await resume.click({ timeout: 5000 }).catch(() => {});
    else
      await page
        .locator("#day")
        .click({ timeout: 5000 })
        .catch(() => {});
    await page.waitForTimeout(2500);
  }
  await morning.waitFor();
  await page.evaluate(() => document.fonts.ready);
  console.log("MORNING:", await page.locator("#election-day").innerText());
  // The card shows election morning, never the midnight the clock asked at.
  const clock = await page.locator("#card").innerText();
  console.log("CARD:", clock.replace(/\s+/g, " "));
  assert.doesNotMatch(clock, /12:00\s*AM/);
  await shot("eday-1-morning");
  // A morning offers the canvass only where the candidate can still reach voters; otherwise
  // it goes straight to the choice.
  const canvass = page.getByRole("button", {
    name: "Go canvassing",
    exact: true,
  });
  if (await canvass.count()) await canvass.click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll("#election-day-acts button")].some((b) =>
      ["Go vote", "Continue"].includes(b.textContent),
    ),
  );
  console.log("CANVASS:", await page.locator("#election-day").innerText());
  await shot("eday-2-canvass-and-choice");
  // A candidate who no longer lives in the town the count reads (an
  // eviction, a move) has no ballot here: the morning says so and goes on.
  const away = !(await page
    .getByRole("button", { name: "Go vote", exact: true })
    .isVisible());
  if (away)
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  else {
    await page.getByRole("button", { name: "Go vote", exact: true }).click();
    await page.locator("#ballot:not([hidden])").waitFor();
    // The player is a candidate: their own name is on the ballot.
    assert.match(
      await page.locator("#ballot").innerText(),
      /Candidate/,
      "the player is not on the ballot",
    );
    await shot("eday-3-ballot");
    await checkBallotFits();
  }
  // Mark each race for its first candidate, as a voter might; a race below
  // the panel's fold is marked the same way (the ballot scrolls).
  for (let i = 0; i < 40 && !away; i += 1) {
    if (!(await page.locator("#ballot:not([hidden])").isVisible())) break;
    const marked = await page.evaluate(() => {
      const open = document.querySelector(
        "#ballot .ballot-choice:not([disabled])",
      );
      if (open) {
        open.click();
        return true;
      }
      return false;
    });
    if (!marked) break;
    await page.waitForTimeout(800);
  }
  if (await page.locator("#ballot:not([hidden])").isVisible())
    await page.locator("#ballot-leave").click();
  // Election night: the returns pop-up, step by step to the call.
  const returns = page.locator("#returns:not([hidden])");
  for (let i = 0; i < 30; i += 1) {
    if (await returns.isVisible().catch(() => false)) break;
    // A job offer that holds the clock waits, as a player might let it.
    const later = page.getByRole("button", { name: "Not now", exact: true });
    if (await later.isVisible().catch(() => false)) {
      await later.click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(2000);
      continue;
    }
    // A second morning for a household member who may vote: Go vote, mark each race for its
    // first candidate, as a voter might.
    const vote = page.getByRole("button", { name: "Go vote", exact: true });
    if (await vote.isVisible().catch(() => false)) {
      await vote.click({ timeout: 5000 }).catch(() => {});
      await page
        .locator("#ballot:not([hidden])")
        .waitFor()
        .catch(() => {});
      await checkBallotFits();
      await shot("eday-3b-ballot-household");
      for (let mark = 0; mark < 12; mark += 1) {
        const open = page.locator("#ballot .ballot-choice:not([disabled])");
        if (!(await open.count())) break;
        await open
          .first()
          .click({ timeout: 5000 })
          .catch(() => {});
        await page.waitForTimeout(800);
      }
      if (await page.locator("#ballot:not([hidden])").isVisible())
        await page.locator("#ballot-leave").click();
      continue;
    }
    const talk = page.locator("#talk-leave");
    // A narration's own Continue, then a reply where a talk asks for one, as a
    // player reads on (a canvass visit's line offers only Continue).
    const nextLine = page.locator("#talk-next:visible");
    const reply = page.locator("#talk-choices .reply:visible");
    // A control can hide between the look and the click (a panel opens):
    // each click waits briefly and the loop looks again.
    if (await nextLine.count())
      await nextLine
        .first()
        .click({ timeout: 5000 })
        .catch(() => {});
    else if (await reply.count())
      await reply
        .first()
        .click({ timeout: 5000 })
        .catch(() => {});
    else if (await talk.isVisible().catch(() => false))
      await talk.click({ timeout: 5000 }).catch(() => {});
    else {
      const resume = page.locator("#continue:not([hidden])");
      if (await resume.isVisible().catch(() => false))
        await resume.click({ timeout: 5000 }).catch(() => {});
      else
        await page
          .locator("#day")
          .click({ timeout: 5000 })
          .catch(() => {});
    }
    await page.waitForTimeout(3000);
  }
  if (!(await returns.isVisible().catch(() => false)))
    await shot("eday-stuck-before-returns");
  await returns.waitFor({ timeout: 300000 });
  console.log("RETURNS 1:", await page.locator("#returns").innerText());
  await shot("eday-4-returns-first");
  // Every page of the night fits the window, its Next or Close with it (owner, Oct 27 audit:
  // rows past the panel's foot could not be reached; the races elsewhere ran off the window).
  const fits = async (page_) => {
    const { height } = page.viewportSize();
    const bottom = await page.evaluate(() =>
      Math.round(
        Math.max(
          document.querySelector("#returns").getBoundingClientRect().bottom,
          document.querySelector("#returns-next").getBoundingClientRect()
            .bottom,
        ),
      ),
    );
    assert.ok(
      bottom <= height,
      `election night's page ${page_} runs ${bottom - height}px past the window`,
    );
  };
  for (let i = 0; i < 40; i += 1) {
    await fits(i + 1);
    const label = await page.locator("#returns-next").innerText();
    if (label === "Close") break;
    // Each step of the count, as it reads at that point of the night.
    await shot(`eday-4-returns-step-${String(i + 1).padStart(2, "0")}`);
    await page.locator("#returns-next").click();
  }
  console.log("CALL:", await page.locator("#returns").innerText());
  await shot("eday-5-returns-call");
  await page.locator("#returns-next").click();
  // The scene after the call: the concession call or the victory night.
  for (let i = 0; i < 6; i += 1) {
    const talk = page.locator("#talk:not([hidden])");
    if (await talk.isVisible().catch(() => false)) break;
    const resume = page.locator("#continue:not([hidden])");
    if (await resume.isVisible().catch(() => false))
      await resume.click({ timeout: 5000 }).catch(() => {});
    else
      await page
        .locator("#day")
        .click({ timeout: 5000 })
        .catch(() => {});
    await page.waitForTimeout(2500);
  }
  const talk = page.locator("#talk:not([hidden])");
  if (await talk.isVisible().catch(() => false)) {
    await page
      .locator("#talk-choices button")
      .first()
      .waitFor({ timeout: 15000 })
      .catch(() => {});
    console.log("SCENE:", await page.locator("#talk").innerText());
    await shot("eday-6-concede-or-celebrate");
  } else console.log("SCENE: none visible");
  assert.deepEqual(errors, []);
  console.log("PASS");
} finally {
  await browser.close();
}
