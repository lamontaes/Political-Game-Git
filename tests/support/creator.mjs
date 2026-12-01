/* global document */
// How a browser check drives the character creator (play.html's #cr-screen) since Dec 1: the town
// is typed into one field (no state list), the birthday is the game's own date picker (no system
// pop-ups), and every row has a lock. Checks call these, never the page's controls by hand.

/**
 * Types a town and picks the first match whose line contains `text`: `town` alone ("Marietta"),
 * or with its state ("Marietta, Ohio"). Resolves with the chosen town's name as the creator shows it.
 */
export async function chooseTown(page, { town, state, pick = 0 }) {
  const typed = state ? `${town}, ${state}` : town;
  await page.locator("#cr-town-search").fill(typed);
  const rows = page.locator("#cr-towns button");
  await rows.nth(pick).waitFor();
  await rows.nth(pick).click();
  await page.locator("#cr-place-summary-name").waitFor();
  return page.locator("#cr-place-summary-name").innerText();
}

/** Types `text` and picks the first town it finds (any place will do for a check). */
export async function chooseAnyTown(page, text = "Mar") {
  return chooseTown(page, { town: text });
}

/** What the birthday button reads now ("March 14, 2006 (age 18)"). */
export const birthdayText = (page) =>
  page.locator(".date-trigger").innerText();

/** Opens the date picker if it is shut. */
async function openBirthday(page) {
  if (await page.locator(".date-plate").isHidden())
    await page.locator(".date-trigger").click();
}

/** Waits until the birthday button reads `text` (a pick answers after the server names the years). */
async function birthdayReads(page, text) {
  await page.waitForFunction(
    (want) =>
      document.querySelector(".date-trigger").textContent.startsWith(want),
    text,
  );
}

/**
 * Picks a birthday on the date picker: the year's decade tab, the year, the month, then the day,
 * each waiting for the picker to take it. Leaves the picker shut.
 */
export async function setBirthday(page, { year, month, day }) {
  await openBirthday(page);
  if (year) {
    const decade = Math.floor(year / 10) * 10;
    await page.locator(`[data-testid=birth-decade-${decade}]`).click();
    await page.locator(`[data-testid=birth-year-${year}]`).click();
    await page.waitForFunction(
      (y) => document.querySelector(".date-trigger").textContent.includes(`${y} `),
      year,
    );
  }
  if (month) {
    await page.locator(`[data-testid=birth-month-${month}]`).click();
    await page.waitForFunction(
      (m) => document.querySelector(`[data-testid=birth-month-${m}]`)?.getAttribute("aria-pressed") === "true",
      month,
    );
  }
  if (day) {
    await page.locator(`[data-testid=birth-day-${day}]`).click();
    await page.waitForFunction(
      () => document.querySelector(".date-plate").hidden,
    );
  }
  if (await page.locator(".date-plate").isVisible())
    await page.keyboard.press("Escape");
}

/**
 * The birth years the picker offers for the date it holds, each as the page labels it ("1978 (age 47)" is
 * read from the button only for the chosen one), in picker order: oldest decade first.
 */
export async function birthYearsOffered(page) {
  await openBirthday(page);
  const decades = await page
    .locator("[data-testid^=birth-decade-]")
    .evaluateAll((nodes) => nodes.map((n) => n.dataset.testid.replace("birth-decade-", "")));
  const years = [];
  for (const decade of decades) {
    await page.locator(`[data-testid=birth-decade-${decade}]`).click();
    years.push(
      ...(await page
        .locator("[data-testid^=birth-year-]")
        .evaluateAll((nodes) => nodes.map((n) => Number(n.textContent)))),
    );
  }
  await page.keyboard.press("Escape");
  return years;
}

/** The pressed state of a row's lock (the lock's id is its row's: gender, name, birthday, town, skin, hair...). */
export const isLocked = (page, row) =>
  page
    .locator(`[data-lock=${row}]`)
    .getAttribute("aria-pressed")
    .then((value) => value === "true");
