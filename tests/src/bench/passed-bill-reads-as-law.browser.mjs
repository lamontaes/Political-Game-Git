/* global process, URL, console, document, fetch, setTimeout */
// A passed bill reads as law, and Your office does not overlap (S7, Congress's C5 path, Dec 3): a
// member drafts a bill, every member votes yes through dev mode, the floor holds and the bill
// becomes law. The bill's paper then says its effect, with the amount before beside the one it sets
// (never "What it would do" or "In force today"), and no row of Your office runs
// into the next.
// Builds a world with the Advanced start (a place drawn from the seed) and steps in as a
// member of a body. BENCH_SEED replays a world; SHOTS_DIR saves the screens.
// Run against a fresh bench: node tests/src/bench/passed-bill-reads-as-law.browser.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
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
  const oneLife = async () => {
    // A place can have no body to step in as (a seat of one executive); take a new draw and name it.
    let seed = "";
    let names = [];
    let at = -1;
    for (let attempt = 1; attempt <= 5 && at < 0; attempt += 1) {
      const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
      await page.goto(
        `http://localhost:${process.env.BENCH_PORT ?? 3000}/play`,
      );
      await ready;
      await page.locator("#new-life").click();
      const built = page.waitForResponse(
        (r) => new URL(r.url()).pathname === "/api/newlife",
        { timeout: 600000 },
      );
      await page.locator("#new-advanced").click();
      await page.locator("#front-advanced:not([hidden])").waitFor();
      await page.locator("#advanced-build").click();
      seed = new URL((await built).url()).searchParams.get("seed");
      await page.locator("#front-pick:not([hidden])").waitFor();
      names = await page.locator("#pick-list button").allInnerTexts();
      at = names.findIndex((t) =>
        new RegExp(
          process.env.BENCH_ROLE ??
            "council|commissioner|alderm|trustee|supervisor|selectm",
          "i",
        ).test(t),
      );
      if (at < 0)
        console.log(
          `unusable draw ${attempt}: seed ${seed}, no member of a body`,
        );
    }
    assert.ok(at >= 0, "no member of a body to step in as in five draws");
    await page.locator("#pick-list button").nth(at).click();
    await page.locator("#pick-play").click();
    await page.waitForFunction(() =>
      document.getElementById("card-name").textContent.trim(),
    );
    const place = await page.locator("#card-place").innerText();
    console.log("Seed:", seed, "Place:", place, "Player:", names[at]);
    for (let i = 0; i < 20; i += 1) {
      if (await visible("talk-next")) await page.locator("#talk-next").click();
      else if (await visible("continue"))
        await page.locator("#continue").click();
      else if (!(await page.locator("#week").isDisabled())) break;
      await page.waitForTimeout(800);
    }
    // Control binds when the clock next advances: play a day, then clear what the day brings.
    await page.locator("#week").click();
    for (let i = 0; i < 20; i += 1) {
      const replies = page.locator("#talk-choices .reply");
      if ((await replies.count()) > 0 && (await replies.first().isVisible()))
        await replies.first().click();
      else if (await visible("talk-next"))
        await page.locator("#talk-next").click();
      else if (await visible("talk-leave"))
        await page.locator("#talk-leave").click();
      else if (await visible("continue"))
        await page.locator("#continue").click();
      else if (!(await page.locator("#week").isDisabled())) break;
      await page.waitForTimeout(800);
    }
    // The player has worked beside their colleagues for a while (dev mode records the hours of contact), so the
    // colleagues who back a bill and know them sign on when they introduce it.
    await page.evaluate(() =>
      fetch("/api/dev/work-beside-colleagues", { method: "POST" }),
    );
    // The draft card: the issue, what is in force today and the new amount.
    await page
      .locator('#rings [data-tab="politics"]')
      .first()
      .evaluate((e) => e.click());
    await page.waitForTimeout(1200);
    await page
      .locator("#sheet-tabs")
      .getByRole("button", { name: "Your office" })
      .click();
    // The drafts are on their own tab of Your office.
    // One page needs no tab bar (a member of Congress has the drafts page only).
    await page.locator(".office-board").waitFor();
    const draftTab = page.locator('.office-tabs [data-office="draft"]');
    if (await draftTab.isVisible()) await draftTab.click();
    // Writing a bill opens from the board: a list of subjects beside the chosen one's page.
    // A seat with no body that writes bills (a commissioner of the revenue at Ferrum, VA, seed 02ba8221) has no way in; the draw is named and passed over.
    const writeButton = page
      .locator('.office-board [data-act="write-a-bill"]')
      .first();
    const hasWrite = await writeButton
      .waitFor({ state: "visible", timeout: 8000 })
      .then(() => true)
      .catch(() => false);
    if (!hasWrite) {
      if (process.env.PB_DEBUG)
        console.log(await page.locator("#sheet-body").innerText());
      return `${seed} (${place}): Your office has no way to write a bill`;
    }
    await writeButton.click();
    await page.locator(".draft-card .pick").first().waitFor();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/draft-card.png` });
    const chosen = await page.evaluate(async () => {
      const rows = [...document.querySelectorAll(".draft-card .pick")];
      const allowed = rows.filter(
        (o) =>
          o.dataset.value.startsWith("series:") &&
          !/Not a power|preempts|levy no|restricts|bars|doesn't let/i.test(
            o.textContent,
          ),
      );
      // The sales tax where the body may draft it (the case the merger found), else the first issue with
      // an amount in force today: staff redraft a section against the law in force, so one that is not set has nothing to redraft.
      // A row carries what is in force today as its aside.
      const todayOf = (option) =>
        option.querySelector("span")?.textContent ?? "";
      const ordered = [
        ...allowed.filter((o) => /Sales tax rate/i.test(o.textContent)),
        ...allowed.filter((o) => !/Sales tax rate/i.test(o.textContent)),
      ];
      const option = ordered.find(
        (o) => todayOf(o) && !/not set/i.test(todayOf(o)),
      );
      // No subject with a law in force is named, never drafted around: the
      // redraft below needs one, and a body with none is a finding about the place.
      if (!option)
        return { none: allowed.map((o) => o.querySelector("b").textContent) };
      option.click();
      await new Promise((done) => setTimeout(done, 100));
      return {
        issue: option.querySelector("b").textContent,
        today: document.querySelector(".draft-today").textContent,
        unit: document.querySelector(".draft-unit").textContent,
      };
    });
    assert.ok(
      !chosen.none,
      `seed ${seed}: no subject this body may draft has a law in force today (${(chosen.none ?? []).join(", ")})`,
    );
    console.log("draft card:", chosen);
    assert.ok(chosen.today, "the draft card shows nothing in force today");
    await page
      .locator('.draft-card input[aria-label="The new amount"]')
      .fill("2");
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/draft-card-filled.png` });
    const draftButton = page
      .locator(".draft-card button", { hasText: /^Draft$/ })
      .first();
    // A body the state leaves no room to draft this subject in cannot be drafted: named, passed over.
    await page.waitForTimeout(1500);
    if (!(await draftButton.isEnabled()))
      return `${seed} (${place}): the draft button stays off for ${chosen.issue}`;
    await draftButton.click();
    await page.waitForTimeout(2500);
    // Open the paper once to learn the bill's id from the request, then hold the vote.
    const asked = page.waitForRequest((r) =>
      r.url().includes("/api/bill?billId="),
    );
    await page
      .locator("#sheet-body button", { hasText: /Read the bill/ })
      .last()
      .click();
    const billId = new URL((await asked).url()).searchParams.get("billId");
    assert.ok(billId, "the paper names its bill");
    await page.locator(".bill-doc").waitFor();

    const run = await page.evaluate(async (id) => {
      const post = (u, b) =>
        fetch(u, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(b),
        }).then((r) => r.json());
      const paper = await (
        await fetch(`/api/bill?billId=${encodeURIComponent(id)}`)
      ).json();
      const bodies = await (await fetch("/api/dev/lawmaking-bodies")).json();
      const body = bodies.find((b) => b.id === paper.bodyOfficeId);
      for (const m of body?.members ?? [])
        await post("/api/dev/vote", {
          billId: id,
          memberId: m.key,
          vote: "yes",
        });
      await post("/api/dev/hold-vote", { billId: id });
      const stage = await (
        await fetch(`/api/bill/stage?billId=${encodeURIComponent(id)}`)
      ).json();
      if (stage.status === "awaiting-signature" || stage.status === "passed")
        await post("/api/dev/sign", { billId: id, sign: true });
      return (
        await (
          await fetch(`/api/bill/stage?billId=${encodeURIComponent(id)}`)
        ).json()
      ).status;
    }, billId);
    // The executive may veto in a drawn place: that draw proves nothing here, so it is named and
    // passed over, and the next place is drawn.
    if (!["enacted", "signed"].includes(run))
      return `seed ${seed}: the bill ended ${run}, not as law`;
    // Your office again: its paged rows (staff, what you have done) never run into the next row.
    await page.locator('#sheet-tabs .tab[aria-pressed="true"]').click();
    await page.waitForTimeout(1000);
    const overlaps = await page.evaluate(() => {
      const out = [];
      for (const grid of document.querySelectorAll(
        ".office-paged .pager-grid",
      )) {
        // A child that draws no box of its own (display: contents) has no edge to run into.
        const rows = [...grid.children].filter(
          (row) => row.getBoundingClientRect().height > 0,
        );
        rows.forEach((row, at) => {
          if (row.scrollHeight > row.clientHeight + 1)
            out.push(`row ${at} holds more than its box`);
          const next = rows[at + 1];
          if (
            next &&
            row.getBoundingClientRect().bottom >
              next.getBoundingClientRect().top + 1
          )
            out.push(
              `row ${at} runs into row ${at + 1} (${Math.round(row.getBoundingClientRect().bottom)} past ${Math.round(next.getBoundingClientRect().top)}; ${grid.parentElement.className}; ${grid.style.gridTemplateColumns}; "${row.innerText.replace(/\s+/g, " ").slice(0, 70)}")`,
            );
        });
      }
      return out;
    });
    assert.deepEqual(overlaps, [], `seed ${seed}: Your office rows overlap`);
    // The passed bill's paper: its effect, the amount before beside the one now in force.
    await page
      .locator("#sheet-body button", { hasText: /Read the bill/ })
      .last()
      .click();
    await page.locator(".bill-doc").waitFor();
    await page.waitForTimeout(800);
    const paper = await page.locator("#sheet-body").innerText();
    assert.ok(
      /Effect/.test(paper),
      `seed ${seed}: a bill that became law does not name its effect`,
    );
    assert.ok(
      !/What it would do/.test(paper),
      `seed ${seed}: a law's paper still says what it would do`,
    );
    assert.ok(
      !/In force today/.test(paper),
      `seed ${seed}: a law's paper still says in force today`,
    );
    // The amounts are the draft card's: what stood before beside what the bill made it. "After",
    // not "Now": a signed bill may wait on its effective date, so it is not yet in force.
    const flat = paper.replace(/\s+/g, " ");
    const escaped = chosen.today.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.ok(
      new RegExp(`Before ${escaped}`).test(flat),
      `seed ${seed}: the paper's Before is not the ${chosen.today} the draft card showed (${flat.slice(flat.indexOf("Effect"), flat.indexOf("Effect") + 80)})`,
    );
    assert.ok(
      /After 2/.test(flat) && !/\bNow\b/.test(flat),
      `seed ${seed}: the paper's After is not the 2 that was drafted`,
    );
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/passed-bill.png` });
    assert.deepEqual(errors, [], "page errors");
    return "";
  };
  const passedOver = [];
  let reached = false;
  for (let draw = 1; draw <= 6 && !reached; draw += 1) {
    const passed = await oneLife();
    if (passed) passedOver.push(passed);
    else reached = true;
  }
  for (const note of passedOver) console.log("passed over:", note);
  assert.ok(reached, "no drawn place let the bill become law in six draws");
  console.log(
    "ok: a passed bill reads as law and Your office rows do not overlap",
  );
} finally {
  await browser.close();
}
