// The Campaign board in a real browser: the one place every campaign act is pressed. Shared by the
// browser checks that run one.

import { finishTalk } from "./start-life.mjs";

/** Live through whatever an act left on screen (a scene's talk, a stop) so the menus can open. */
async function settle(page) {
  for (let i = 0; i < 16; i += 1) {
    await finishTalk(page);
    const on = page.locator("#continue:visible");
    if (!(await on.count())) return;
    await on.click();
    await page.waitForTimeout(400);
  }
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
}

/** An act's button on the board: `doors`, `calls`, `event`, `forum`, `interview`, `party`, `volunteer`, `endorsement`, `ad`, `poll`, `speech` or `where-i-stand`. */
export function boardButton(page, act) {
  return page.locator(`[data-testid="board-${act}"]`).first();
}
