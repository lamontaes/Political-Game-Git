/* global document, getComputedStyle, innerHeight, console, process, URL */
import assert from "node:assert/strict";

/** The person beside the ballot has a face, and all of it has loaded. */
const facesDrawn = (page) =>
  page.waitForFunction(
    () => {
      const pieces = [
        ...document.querySelectorAll("#ballot .ballot-person img"),
      ];
      return (
        pieces.length > 0 &&
        pieces.every((img) => img.complete && img.naturalWidth > 0) &&
        getComputedStyle(pieces[0].parentElement).opacity === "1"
      );
    },
    undefined,
    { timeout: 15000 },
  );

/**
 * How the races on the page stand: whether its two columns could stand more evenly with the same races
 * in the same order, in how many places the page says how many to pick, how many sizes the office beside a face
 * has, and how many races nobody runs in still ask for a vote.
 */
export const pageShape = (page, lastPage = false) =>
  page.evaluate((lastPage) => {
    const paper = document.querySelector("#ballot .ballot-sheet");
    const left = paper.getBoundingClientRect();
    const races = [...paper.querySelectorAll(".ballot-race")].filter((race) => {
      const at = race.getBoundingClientRect().left;
      return at >= left.left - 1 && at < left.right - 1;
    });
    const lefts = races.map((race) =>
      Math.round(race.getBoundingClientRect().left),
    );
    const height = (rows) => rows.reduce((sum, n) => sum + n.offsetHeight, 0);
    const taller = (at) =>
      Math.max(height(races.slice(0, at)), height(races.slice(at)));
    const split = lefts.filter((at) => at === lefts[0]).length;
    const even = Math.min(...races.map((_, at) => taller(at)));
    const under = new Set(
      races.map((race) => {
        const [office, pick] = race.querySelector(".ballot-race-head").children;
        return (
          pick.getBoundingClientRect().top >=
          office.getBoundingClientRect().bottom - 2
        );
      }),
    );
    const sizes = new Set(
      [
        ...document.querySelectorAll(
          "#ballot .ballot-person > div > span, #ballot .ballot-person > div > span *",
        ),
      ].map((node) => getComputedStyle(node).fontSize),
    );
    return {
      lopsided:
        lastPage &&
        paper.classList.contains("side-by-side") &&
        taller(split) > even + 2,
      picksUnder: under.size,
      officeSizes: sizes.size,
      picksFromNobody: races.filter(
        (race) =>
          !race.querySelector(".ballot-choice") &&
          /vote for/i.test(race.textContent),
      ).length,
    };
  }, lastPage);

// The ballot at the polls, the player's or a household member's: every page of it fits the window
// with nothing to scroll, the person pointed at is beside it, no name is on two
// pages, and a mark keeps the voter's page. Returns how many pages there were.
export async function checkBallotPages(page) {
  await page.locator("#ballot .ballot-know .ballot-person").first().waitFor();
  await facesDrawn(page);
  const more = page.locator("#ballot-more");
  const seen = new Set();
  let turned = 1;
  for (let turn = 0; ; turn += 1) {
    const fit = await page.evaluate(() => {
      const box = (s) =>
        document.querySelector(s).getBoundingClientRect().toJSON();
      const sheet = document.querySelector("#ballot .ballot-sheet");
      const side = document.querySelector("#ballot .ballot-know");
      const edge = sheet.getBoundingClientRect();
      const names = [...sheet.querySelectorAll(".ballot-choice")]
        .map((node) => ({
          id: node.dataset.person,
          at: node.getBoundingClientRect(),
        }))
        .filter(({ at }) => at.left >= edge.left && at.left < edge.right);
      return {
        panel: box("#ballot").bottom,
        leave: box("#ballot-leave").bottom,
        side: box("#ballot .ballot-know").bottom,
        height: innerHeight,
        cut:
          side.scrollHeight > side.clientHeight + 1 ||
          names.some(({ at }) => at.bottom > edge.bottom + 1),
        names: names.map(({ id }) => id),
      };
    });
    assert.equal(
      await page
        .locator("#ballot button", { hasText: /^\s*(Continue|Back)\s*$/ })
        .count(),
      0,
      "the ballot shows Continue or Back (owner, Oct 29)",
    );
    console.log("BALLOT FIT:", turn + 1, JSON.stringify(fit));
    for (const key of ["panel", "leave", "side"])
      assert.ok(fit[key] <= fit.height, `the ballot's ${key} runs off screen`);
    assert.ok(!fit.cut, "a name, or what I know, is cut off");
    assert.ok(fit.names.length, "a page of the ballot has no names");
    for (const id of fit.names) {
      assert.ok(!seen.has(id), "a candidate is on two pages of the ballot");
      seen.add(id);
    }
    assert.deepEqual(
      await pageShape(page, turn > 0 && !(await more.isVisible())),
      { lopsided: false, picksUnder: 1, officeSizes: 1, picksFromNobody: 0 },
      `page ${turn + 1} stacks its races in one column, says how many to pick in two places, sizes an office two ways, or asks for a vote where nobody runs`,
    );
    if (process.env.BALLOT_SHOTS) {
      await page.waitForFunction(() =>
        [...document.querySelectorAll("#ballot img")].every(
          (img) => img.complete && img.naturalWidth,
        ),
      );
      await page.screenshot({
        path: `${process.env.BALLOT_SHOTS}/ballot-page-${turn + 1}.png`,
      });
    }
    if (!(await more.isVisible())) break;
    await more.click();
    turned += 1;
  }
  const all = await page
    .locator("#ballot .ballot-choice")
    .evaluateAll((nodes) => nodes.map((node) => node.dataset.person));
  assert.deepEqual(
    all.filter((id) => !seen.has(id)),
    [],
    "a candidate is on no page",
  );
  // A mark on the last page keeps the voter there, and pressed again it comes off.
  const last = page.locator('#ballot .ballot-choice[tabindex="0"]').last();
  await last.hover();
  const person = await last.getAttribute("data-person");
  await page.locator(`.ballot-know[data-person="${person}"]`).waitFor();
  const card = await page
    .locator("#ballot .ballot-person")
    .first()
    .elementHandle();
  for (const pressed of ["true", "false"]) {
    const redrawn = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/polling-place/mark",
    );
    await last.click();
    await redrawn;
    await page.waitForTimeout(300);
    assert.equal(await last.getAttribute("aria-pressed"), pressed);
    assert.ok(await page.locator("#ballot-cast").isVisible(), "page was lost");
    assert.ok(
      await card.evaluate((node) => node.isConnected),
      "a mark redrew the face beside the ballot",
    );
  }
  while (await page.locator("#ballot-back").isVisible())
    await page.locator("#ballot-back").click();
  await facesDrawn(page);
  return turned;
}
