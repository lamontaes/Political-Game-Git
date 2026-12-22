/* global process, URL, console, document, setTimeout */
// The meeting panel (owner, Oct 29: "the UI is terrible"): a member of a body drafts a bill,
// plays on to the meeting, and the panel shows the body's title, every member as a face,
// and after a vote the result with its tally in words and each member's ring by how they voted.
// Builds a world with the Advanced start (a place drawn from the seed) and steps in as a
// member of a body, or as the mayor with ROLE=mayor, who has a member carry the bill. Before
// the vote a member is tapped and asked for it, and the panel comes back after the talk.
// BENCH_SEED replays a world; SHOTS_DIR saves the screens.
// Run against a fresh bench: node tests/src/bench/meeting.browser.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { finishTalk, toReplies } from "../../support/start-life.mjs";
const SHOTS = process.env.SHOTS_DIR;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? undefined,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const visible = (id) =>
  page
    .locator(`#${id}`)
    .isVisible()
    .catch(() => false);
try {
  if (process.env.BENCH_SEED)
    await page.route("**/api/newlife*", (route) => {
      const url = new URL(route.request().url());
      url.searchParams.set("seed", process.env.BENCH_SEED);
      return route.continue({ url: url.toString() });
    });
  const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
  await page.goto(`http://localhost:${process.env.BENCH_PORT ?? 3000}/play`);
  await ready;
  await page.locator("#new-life").click();
  const built = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/newlife",
    { timeout: 600000 },
  );
  await page.locator("#new-advanced").click();
  await page.locator("#front-advanced:not([hidden])").waitFor();
  await page.locator("#advanced-build").click();
  const seed = new URL((await built).url()).searchParams.get("seed");
  await page.locator("#front-pick:not([hidden])").waitFor();
  const names = await page.locator("#pick-list button").allInnerTexts();
  const mayor = process.env.ROLE === "mayor";
  const at = names.findIndex((t) =>
    mayor
      ? /\bmayor\b/i.test(t)
      : /council|commissioner|alderm|trustee|supervisor|selectm/i.test(t),
  );
  assert.ok(at >= 0, "nobody with that office to step in as");
  await page.locator("#pick-list button").nth(at).click();
  await page.locator("#pick-play").click();
  await page.waitForFunction(() =>
    document.getElementById("card-name").textContent.trim(),
  );
  console.log(
    "Seed:",
    seed,
    "Place:",
    await page.locator("#card-place").innerText(),
    "Player:",
    names[at],
  );
  for (let i = 0; i < 20; i += 1) {
    if (await visible("talk-next")) await page.locator("#talk-next").click();
    else if (await visible("continue")) await page.locator("#continue").click();
    else if (!(await page.locator("#week").isDisabled())) break;
    await page.waitForTimeout(800);
  }
  // Draft the first bill the body has the power to pass.
  await page
    .locator('#rings [data-tab="politics"]')
    .first()
    .evaluate((e) => e.click());
  await page.waitForTimeout(1200);
  await page
    .locator("#sheet-tabs")
    .getByRole("button", { name: "Your office" })
    .click();
  // Writing a bill opens from the board: a list of subjects beside the chosen one's page.
  await page.locator('.office-board [data-act="write-a-bill"]').first().click();
  await page.locator(".draft-card .pick").first().waitFor();
  const picked = await page.evaluate(async () => {
    const option = [...document.querySelectorAll(".draft-card .pick")].find(
      (o) => !/Not a power|preempts|levy no|restricts/i.test(o.textContent),
    );
    if (!option) return null;
    option.click();
    await new Promise((done) => setTimeout(done, 100));
    return option.querySelector("b").textContent;
  });
  assert.ok(picked, "the body has no bill it may draft");
  await page
    .locator("#sheet-body button", { hasText: /^Draft$/ })
    .first()
    .click();
  await page.waitForTimeout(2500);
  // A mayor with no seat asks a member to carry it.
  const carriers = page.locator("#sheet-body button", {
    hasText: /most likely/i,
  });
  if (await carriers.count()) {
    await carriers.first().click();
    await page.waitForTimeout(2500);
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/meeting-bill-carried.png` });
  }
  await page.locator("#sheet-close").click();
  // On to the meeting.
  let panel = false;
  for (let i = 0; i < 80 && !panel; i += 1) {
    if (await visible("meeting")) panel = true;
    else if (await visible("desk")) {
      // A mayor's desk holds other business on the way: left to them, else its first act that settles it.
      const acts = page.locator("#desk-items button:enabled");
      const leave = acts.filter({ hasText: /decide for me|\bpass\b/i });
      const act = acts.filter({ hasNotText: /^(read|back)\b/i });
      await ((await leave.count()) ? leave.first() : act.first()).click();
    } else if (await visible("talk-next"))
      await page.locator("#talk-next").click();
    else if (await visible("continue")) await page.locator("#continue").click();
    else if (await visible("talk")) {
      const reply = page.locator("#talk-choices .reply").first();
      if (await reply.count()) await reply.click();
      else if (await visible("talk-leave"))
        await page.locator("#talk-leave").click();
    } else if (!(await page.locator("#day").isDisabled()))
      await page.locator("#day").click();
    await page.waitForTimeout(900);
  }
  if (!panel && SHOTS)
    await page.screenshot({ path: `${SHOTS}/meeting-never.png` });
  assert.ok(panel, "no meeting in 80 days");
  await page.waitForTimeout(1500);
  if (SHOTS)
    await page.screenshot({ path: `${SHOTS}/meeting-before-vote.png` });
  // A member who can be tapped talks about the vote, in the same room, and the agenda comes back.
  const asked = page.locator("#here .busts-person.talkable").first();
  if (await asked.count()) {
    await asked.click();
    await page.locator("#talk:not([hidden])").waitFor();
    assert.ok(!(await visible("meeting")), "the agenda covers the talk");
    assert.ok(await toReplies(page), "the ask offers no reply");
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/meeting-ask-colleague.png` });
    console.log(
      "asked before the vote:",
      (await page.locator("#talk").innerText()).replace(/\s+/g, " "),
    );
    await finishTalk(page);
    await page.locator("#meeting:not([hidden])").waitFor();
    assert.equal(
      await page.locator("#meeting-items .meeting-result").count(),
      0,
      "the talk moved the meeting on",
    );
    await page.waitForTimeout(1500);
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/meeting-after-ask.png` });
    assert.ok(
      (await page.locator("#here .busts-person").count()) > 0,
      "the members are gone from the room after the talk",
    );
  } else console.log("nobody at this meeting could be asked");
  const first = page.locator("#meeting-items .meeting-item").first();
  const seen = await page.evaluate(() => ({
    title: document.getElementById("meeting-title").textContent.trim(),
    faces: document
      .querySelector("#meeting-items .meeting-item")
      .querySelectorAll(".meeting-member").length,
  }));
  console.log(`panel "${seen.title}": ${seen.faces} members as faces`);
  assert.ok(seen.title, "the panel has no title");
  assert.ok(seen.faces >= 3, "the members are not drawn on the panel");
  assert.equal(
    await first.locator(".meeting-result").count(),
    0,
    "a result before any vote",
  );
  // A member votes; a mayor with no seat goes on and hears the count.
  const yes = first.locator(".meeting-acts button", { hasText: /^Yes$/ });
  const acts = await page.locator("#meeting button:enabled").allInnerTexts();
  console.log("at the meeting, the player can press:", acts);
  const votes = (await yes.count()) > 0;
  if (!votes) {
    assert.ok(mayor, "a member has no vote to press");
    assert.ok(
      !(await visible("meeting-adjourn-note")),
      "someone with no vote is told how they vote",
    );
    assert.deepEqual(errors, [], "page errors");
    console.log("ok: the mayor is at the meeting on their bill, with no vote");
  } else {
    await yes.click();
    await page.waitForTimeout(2500);
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/meeting-after-vote.png` });
    const after = await page.evaluate(() => {
      const item = document.querySelector("#meeting-items .meeting-item");
      return {
        result: item.querySelector(".meeting-result")?.textContent.trim() ?? "",
        bar: Boolean(item.querySelector(".meeting-tally")),
        ringed: item.querySelectorAll(
          ".meeting-member.vote-yes, .meeting-member.vote-no, .meeting-member.vote-abstain",
        ).length,
        members: item.querySelectorAll(".meeting-member").length,
      };
    });
    console.log("after the vote:", after);
    assert.ok(after.result, "no result after the vote");
    // The owner's ruling (Nov 8: no sliders, bars, checkboxes or chevrons): the tally is told
    // in words in the result line, never drawn as a bar.
    assert.ok(!after.bar, "the tally is drawn as a bar");
    assert.match(after.result, /\d/, "the result does not state the count");
    assert.equal(
      after.ringed,
      after.members,
      "every member is ringed by their vote",
    );
    assert.deepEqual(errors, [], "page errors");
    console.log(
      "ok: the meeting shows its members, then the tally in words and the result",
    );
  }
} finally {
  await browser.close();
}
