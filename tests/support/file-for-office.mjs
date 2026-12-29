/* global URL */
// Browser-check helper: the player files for a race the way they do in play. Travel, the office that
// takes the filings, the Elections page it opens, a race that says File for it, and the button on
// that race's page. The answer is the filing the game wrote.
import { finishTalk } from "./start-life.mjs";

/**
 * File for the first open race whose title matches `prefer`, or the first open one.
 * Returns `{ title, status, contestId }`, or null when no race here takes the player's papers.
 */
export async function fileForOffice(page, { prefer = /./ } = {}) {
  await finishTalk(page);
  await page
    .locator('[data-tab="travel"]')
    .first()
    .evaluate((tab) => tab.click());
  const office = page.locator(".travel-tile[data-filing]").first();
  await office.waitFor();
  await office.click();
  await page.locator('[data-testid="place-go"]').click();
  const open = page.locator("#sheet .roster-row:visible", {
    hasText: "File for it",
  });
  await open.first().waitFor();
  const titles = await open.allInnerTexts();
  const wanted = [...titles.keys()].sort(
    (a, b) => Number(prefer.test(titles[b])) - Number(prefer.test(titles[a])),
  );
  for (const at of wanted) {
    await open.nth(at).click();
    const file = page.locator('[data-testid="file-for-it"]:visible').first();
    await file.waitFor();
    if (await file.isDisabled()) continue;
    const answered = page.waitForResponse(
      (response) => new URL(response.url()).pathname === "/api/filing/file",
      { timeout: 600000 },
    );
    await file.click();
    const { result } = await (await answered).json();
    if (!result?.filing) continue;
    await page.locator(".campaign-board:visible").waitFor();
    return {
      title: titles[at].split("\n")[0],
      status: result.status,
      contestId: result.filing.contestId,
    };
  }
  return null;
}
