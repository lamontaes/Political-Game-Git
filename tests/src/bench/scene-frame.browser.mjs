/* global process, console, document, getComputedStyle */
// The frame a scene is shown in (owner, Nov 16 and 17): the strip is as wide as
// the people on it, silent people are never shown big (only the speaker is), and
// every named person on it opens their card. Plays a new life in a drawn place,
// one talk. Run against a fresh bench: node tests/src/bench/scene-frame.browser.mjs [shot-dir]
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startLife, someoneToTalkTo } from "../../support/start-life.mjs";

const shots = process.argv[2];
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? undefined,
});
const errors = [];
try {
  // A life with three or more at home shows the several-people case; the check
  // draws up to four lives for one and says if none had it.
  let sawMany = false;
  for (let life = 0; life < 4 && !sawMany; life += 1) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    page.setDefaultTimeout(600000);
    page.on("pageerror", (e) => errors.push(e.message));
    const { seed, placeName } = await startLife(page, {
      url: `http://localhost:${process.env.BENCH_PORT ?? 3000}/play`,
      fresh: true,
    });
    console.log(`Seed ${seed}, ${placeName}`);
    const talkable = await someoneToTalkTo(page);
    await page.waitForTimeout(800);

    // A news toast takes the corner's top right while it shows (the people stand left of
    // it), so the toast is closed before the corner is measured.
    const close = page.locator(
      "#news-surface:not([hidden]) button:not(#news-surface-open)",
    );
    if (await close.count())
      await close
        .first()
        .click()
        .catch(() => {});
    await page.waitForTimeout(600);
    // The people of a room stand small in the top-right corner, packed as wide as they
    // are, and nothing is along the foot of the room (owner, Nov 24, mock C).
    const room = await page.evaluate(() => {
      const strip = document.querySelector("#here .bust-strip");
      const box = strip.getBoundingClientRect();
      const people = strip.querySelectorAll(".busts-person").length;
      return {
        people,
        width: box.width,
        top: box.top,
        rightGap: document.documentElement.clientWidth - box.right,
        bottom: box.bottom,
        height: document.documentElement.clientHeight,
      };
    });
    console.log(
      `Room: ${room.people} in the corner, ${room.width}px wide, top ${room.top}, right gap ${room.rightGap}`,
    );
    assert.ok(
      room.width <= room.people * 260 + 120,
      `the corner is ${room.width}px for ${room.people} people`,
    );
    assert.ok(room.top < 80, `the people are not at the top (${room.top}px)`);
    assert.ok(
      room.rightGap < 80,
      `the people are not at the right (${room.rightGap}px from it)`,
    );
    assert.ok(
      room.bottom < room.height / 3,
      "the people reach down into the room",
    );
    // No "Here" label over the corner (CTO, Nov 24: mock C has none), and a role or a tie
    // under a name reads as words, never as a record key.
    assert.equal(
      await page.locator("#here .busts-label").count(),
      0,
      "a label is over the corner",
    );
    const roles = await page
      .locator("#here .busts-role")
      .evaluateAll((nodes) => nodes.map((n) => n.textContent.trim()));
    console.log("Roles:", JSON.stringify(roles));
    for (const role of roles)
      assert.match(role, /^[A-Z][A-Za-z' -]+$/, `"${role}" is not worded`);
    if (shots) await page.screenshot({ path: `${shots}/scene-frame-room.png` });

    // In a talk the speaker is on the talk box, big; the others stay small in the corner.
    await talkable.first().click();
    await page.locator("#talk-strip .talk-speaker").waitFor();
    await page.waitForTimeout(800);
    const talk = await page.evaluate(() => {
      const strip = document.querySelector("#talk-strip .talk-speaker");
      const card = document.getElementById("talk").getBoundingClientRect();
      const face = (cell) => cell.querySelector(".busts-face").offsetWidth;
      const corner = document.querySelector("#here .bust-strip");
      const shown = [...corner.querySelectorAll(".busts-person")].filter(
        (cell) => getComputedStyle(cell).display !== "none",
      );
      const box = strip.getBoundingClientRect();
      return {
        speaking: [...strip.querySelectorAll(".speaking")].map(face),
        quiet: shown.map(face),
        speakerBottom: box.bottom,
        cardTop: card.top,
        cornerTop: corner.getBoundingClientRect().top,
        cornerRightGap:
          document.documentElement.clientWidth -
          corner.getBoundingClientRect().right,
        bottomStrip: document.querySelectorAll("#talk-cast, #here.bottom")
          .length,
      };
    });
    console.log("Talk:", JSON.stringify(talk));
    assert.equal(talk.speaking.length, 1, "one person speaks");
    for (const size of talk.quiet)
      assert.ok(size < talk.speaking[0] * 0.7, "a silent person is shown big");
    assert.ok(
      Math.abs(talk.speakerBottom - talk.cardTop) < 40,
      "the speaker is not on the talk box",
    );
    // The others stand in the corner only when there are others: a room of one has nobody left
    // there once she speaks, and an empty corner has no place to measure.
    if (talk.quiet.length) {
      assert.ok(talk.cornerTop < 80, "the others are not at the top");
      assert.ok(talk.cornerRightGap < 80, "the others are not at the right");
    } else console.log("The room held only the speaker: no others to place");
    assert.equal(talk.bottomStrip, 0, "an old strip is still drawn");
    if (shots) await page.screenshot({ path: `${shots}/scene-frame-talk.png` });

    // Anyone named in the corner, or the speaker on the box, opens their card.
    const others = page.locator("#here .busts-person:not(.in-talk)");
    await (
      (await others.count())
        ? others.first()
        : page.locator("#talk-strip .busts-person").first()
    ).click();
    await page.locator("#person").waitFor({ state: "visible" });
    assert.ok(
      (await page.locator("#person-name").innerText()).trim(),
      "a card opened with no name",
    );
    if (shots) await page.screenshot({ path: `${shots}/scene-frame-card.png` });
    sawMany = room.people >= 3;
    await page.close();
  }
  console.log(sawMany ? "several people seen" : "no life drew several people");
  assert.deepEqual(errors, []);
  console.log("scene-frame: ok");
} finally {
  await browser.close();
}
