// The Campaign board in a real browser: the one place every campaign act is pressed. Shared by the
// browser checks that run one.

/* global document */
import { finishTalk } from "./start-life.mjs";

/**
 * Live through whatever an act left on screen (a scene's talk, a stop) so the menus can open.
 * Continue can go between the look and the press, when the next scene lands on its own: that press
 * is let go and the page is read again.
 */
async function settle(page) {
  for (let i = 0; i < 16; i += 1) {
    await finishTalk(page);
    const on = page.locator("#continue:visible");
    if (await on.count()) await on.click({ timeout: 5000 }).catch(() => {});
    // The rail is back once nothing holds the screen; a scene still on its way hides it.
    else if (await page.locator('#rings [data-tab="politics"]:visible').count())
      return;
    await page.waitForTimeout(400);
  }
  throw new Error(
    `What came up after the act did not end: ${await page.locator("body").innerText()}`,
  );
}

/** Open Politics, then its Campaign tab, afresh. */
export async function openCampaign(page) {
  await settle(page);
  if (await page.locator("#sheet:visible").count())
    await page.locator('[data-testid="sheet-close"]').click();
  // A page inside Campaign goes back to it on the first x; the menu closes on the next.
  if (await page.locator("#sheet:visible").count())
    await page.locator('[data-testid="sheet-close"]').click();
  await page.locator('#rings [data-tab="politics"]').click();
  await page
    .locator("#sheet-tabs")
    .getByRole("button", { name: "Campaign", exact: true })
    .click();
  await page.locator(".campaign-board").first().waitFor();
  await boardWhole(page);
}

/**
 * The whole board is in view: a button below the panel's edge can't be pressed (a run for Congress
 * with signatures to gather once cut off "Put in your own money"). The log's rows scroll in their
 * own box, so the box is what counts.
 */
async function boardWhole(page) {
  await page.waitForTimeout(500);
  const cut = await page.evaluate(() => {
    const foot = document
      .getElementById("sheet-body")
      .getBoundingClientRect().bottom;
    return [...document.querySelectorAll(".campaign-board *")]
      .filter(
        (node) =>
          !node.closest(".pager-grid") &&
          node.getBoundingClientRect().bottom > foot + 1,
      )
      .map((node) => node.textContent);
  });
  if (cut.length)
    throw new Error(`The Campaign board is cut off at: ${cut.join(" | ")}`);
}

/** An act's button on the board: `doors`, `calls`, `event`, `forum`, `interview`, `party`, `volunteer`, `endorsement`, `ad`, `poll`, `speech` or `where-i-stand`. */
export function boardButton(page, act) {
  return page.locator(`[data-testid="board-${act}"]`).first();
}
