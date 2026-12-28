/* global process, console, document, URL */
// The talk box's controls (owner, Oct 27, 6:20 PM: "WHEN IT IS JUST THE
// NARRATOR REMOVE THE LEAVE/SAY NOTHING ... CONTINUE ON THE BOTTOM LEFT"): in a
// drawn place played week by week, the first beat with nothing to answer shows
// one Continue at the bottom left of the talk box and no other control, and
// Continue moves the game on. A conversation shows its replies and no Continue, with Say nothing and
// Leave conversation side by side in the bottom right corner, beside the
// last reply and never over its words: the first keeps the talk open, the second ends it.
// Run against a fresh bench: node tests/src/bench/talk-box.browser.mjs [screenshot-dir]
import assert from "node:assert/strict";
import { chromium } from "playwright";

const shots = process.argv[2];
const WEEKS = Number(process.env.TALK_BOX_WEEKS ?? 30);
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? undefined,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const shown = async (id) => page.locator(`#${id}`).isVisible();
try {
  const pinned = process.env.GOLDEN_PATH_SEED;
  if (pinned)
    await page.route("**/api/newlife?*", (route) => {
      const url = new URL(route.request().url());
      url.searchParams.set("seed", pinned);
      return route.continue({ url: url.href });
    });
  const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
  await page.goto(`http://localhost:${process.env.BENCH_PORT ?? 3000}/play`);
  await ready;
  const made = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/newlife",
    { timeout: 600000 },
  );
  await page.locator("#new-life").click();
  if (await page.locator("#new-advanced").isVisible())
    await page.locator("#new-advanced").click();
  await page.locator("#new-world").click();
  console.log("Seed:", new URL((await made).url()).searchParams.get("seed"));
  await page.waitForFunction(() =>
    document.getElementById("card-name").textContent.trim(),
  );
  console.log("Place:", await page.locator("#card-place").innerText());
  // A new game opens on the President's address, so its first box comes before anything is pressed.
  await page
    .locator("#talk")
    .waitFor({ state: "visible" })
    .catch((error) => {
      throw new Error(`the opening box never came: ${error.message}`);
    });
  /** Continue and no other control: there is nobody to leave and nothing to answer. */
  const continueAlone = async (where) => {
    assert.ok(await shown("talk-next"), `no Continue ${where}`);
    for (const id of ["talk-silent", "talk-leave", "talk-lie"])
      assert.equal(await shown(id), false, `${id} beside Continue ${where}`);
  };
  let narration = false;
  // The two ways out of picking a reply, each pressed once in play.
  let silent = false;
  let left = false;
  const words = () =>
    page
      .locator("#talk-choices .reply")
      .allInnerTexts()
      .then((all) => all.join("|"));
  /** Both ways out, in the corner, whenever there is a reply to pick. */
  const twoWaysOut = async () => {
    const at = async (id) => {
      assert.ok(await shown(id), `no ${id} beside the replies`);
      return page.locator(`#${id}`).boundingBox();
    };
    const [say, leave, box] = [
      await at("talk-silent"),
      await at("talk-leave"),
      await page.locator("#talk").boundingBox(),
    ];
    assert.deepEqual(
      (await page.locator("#talk-silent, #talk-leave").allInnerTexts()).map(
        (text) => text.trim(),
      ),
      ["Say nothing", "Leave conversation"],
    );
    assert.equal(Math.round(say.y), Math.round(leave.y), "not side by side");
    assert.ok(say.x + say.width < leave.x, "Say nothing is not first");
    assert.ok(
      box.x + box.width - (leave.x + leave.width) < 40 &&
        box.y + box.height - (leave.y + leave.height) < 40,
      "the two are not in the bottom right corner",
    );
    assert.deepEqual([say.height, leave.height].map(Math.round), [34, 34]);
    // They share the last reply's row, or the row under a reply too long to share: tried with the
    // reply as it is and at every length up to three rows, since a talk may not hold a long one.
    const faults = await page
      .locator("#talk-choices .reply")
      .last()
      .evaluate((reply) => {
        const own = reply.textContent;
        const found = [];
        for (let words = 0; words <= 40; words += 1) {
          reply.textContent = own + " and more".repeat(words);
          const say = document
            .getElementById("talk-silent")
            .getBoundingClientRect();
          const text = document.createRange();
          text.selectNodeContents(reply);
          if (
            [...text.getClientRects()].some(
              (line) => line.right > say.left && line.bottom > say.top + 1,
            )
          )
            found.push(`${words} words longer: covered`);
          if (Math.abs(reply.getBoundingClientRect().bottom - say.bottom) > 6)
            found.push(`${words} words longer: not on the reply's last row`);
        }
        reply.textContent = own;
        return found;
      });
    assert.deepEqual(faults, []);
  };
  // The narrator speaks first and alone; Continue, then the person (owner,
  // Oct 28 sitting, 36).
  let narratorFirst = false;
  for (
    let turn = 0;
    turn < WEEKS * 4 && !(narration && narratorFirst && silent && left);
    turn++
  ) {
    if (await shown("talk")) {
      const replies = await page.locator("#talk-choices .reply").count();
      const lines = await page.locator("#talk-lines > li").count();
      const narrated = await page.locator("#talk-lines > li.narration").count();
      if (!replies && lines && narrated === lines && !narratorFirst) {
        await continueAlone("while the narrator speaks");
        if (shots)
          await page.screenshot({ path: `${shots}/talk-narrator-first.png` });
        await page.locator("#talk-next").click();
        await page.waitForTimeout(1500);
        if (await shown("talk")) {
          const after = await page
            .locator("#talk-lines > li.narration")
            .count();
          const spoken = await page.locator("#talk-lines > li.speech").count();
          if (spoken > after) {
            narratorFirst = true;
            console.log(
              "Then:",
              (await page.locator("#talk-lines").innerText()).slice(0, 200),
            );
            if (shots)
              await page.screenshot({ path: `${shots}/talk-then-person.png` });
          }
        }
        continue;
      }
      if (!replies && !narration) {
        // Nothing to answer: Continue alone, at the bottom left of the box.
        narration = true;
        await continueAlone("with nothing to answer");
        const box = await page.locator("#talk").boundingBox();
        const next = await page.locator("#talk-next").boundingBox();
        assert.ok(
          next.x - box.x < box.width / 3 && next.y > box.y + box.height / 2,
          "Continue is not at the bottom left",
        );
        assert.equal(await page.locator("#talk-role").count(), 0);
        console.log(
          "Narration:",
          (await page.locator("#talk-lines").innerText()).slice(0, 200),
        );
        if (shots)
          await page.screenshot({ path: `${shots}/talk-narration.png` });
        await page.locator("#talk-next").click();
        await page.waitForTimeout(1500);
        continue;
      }
      if (!replies) {
        await page.locator("#talk-next").click();
        await page.waitForTimeout(1500);
        continue;
      }
      // A beat with replies: no Continue in the box.
      assert.equal(await shown("talk-next"), false, "Continue beside replies");
      await twoWaysOut();
      const before = await words();
      if (!silent) {
        silent = true;
        if (shots) await page.screenshot({ path: `${shots}/talk-replies.png` });
        await page.locator("#talk-silent").click();
        await page.waitForTimeout(1500);
        assert.ok(await shown("talk"), "saying nothing closed the talk");
        assert.notEqual(await words(), before, "saying nothing did nothing");
        if (shots)
          await page.screenshot({ path: `${shots}/talk-said-nothing.png` });
        continue;
      }
      if (!left) {
        left = true;
        await page.locator("#talk-leave").click();
        await page.waitForTimeout(1500);
        assert.ok(
          !(await shown("talk")) || (await words()) !== before,
          "leaving did not end the talk",
        );
        continue;
      }
      await page.locator("#talk-choices .reply").first().click();
      await page.waitForTimeout(1500);
      continue;
    }
    if (await shown("continue")) {
      await page.locator("#continue").click();
      await page.waitForTimeout(1500);
      continue;
    }
    if (await page.locator("#job-offer-turn").isVisible()) {
      await page.locator("#job-offer-turn").click();
      continue;
    }
    // Someone in the room is talked to, so both ways out are met in a talk the player opened.
    const someone = page.locator("#here .busts-person.talkable").first();
    if (!(silent && left) && (await someone.isVisible())) {
      await someone.click();
      await page.locator("#talk").waitFor({ state: "visible" });
      await page.waitForTimeout(1500);
      continue;
    }
    const moved = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/advance",
      { timeout: 600000 },
    );
    // A press that fails is thrown below with its own error; this wait would
    // otherwise fail first, when the browser closes, and hide it.
    moved.catch(() => {});
    await page.locator("#week").click();
    await moved;
    await page.waitForTimeout(1500);
  }
  console.log("Clock:", await page.locator("#card-clock").innerText());
  assert.ok(narration, `no narration beat in ${WEEKS} weeks`);
  assert.ok(narratorFirst, `no narrator-then-person beat in ${WEEKS} weeks`);
  assert.ok(silent && left, `no talk with two replies beats in ${WEEKS} weeks`);
  assert.deepEqual(errors, []);
  console.log(
    `PASS narration shows Continue alone, bottom left; the narrator speaks first, then the person; Say nothing keeps the talk, Leave conversation ends it`,
  );
} finally {
  await browser.close();
}
