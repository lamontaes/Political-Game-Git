/* global document, URL */
// How a browser check drives the character creator (play.html's #cr-screen) since Dec 1: the town
// is typed into one field (no state list), the birthday is the game's own date picker (no system
// pop-ups), and every row has a lock. Checks call these, never the page's controls by hand.

/**
 * Types a town and picks the first match whose name contains `town`: `town` alone ("Marietta"),
 * or with its state ("Marietta, Ohio"). With `key` it picks the match with that town key instead.
 * Reads the list the page was sent, so it clicks the row it means and never a stale one. Resolves
 * with the chosen place as the creator shows it ("Marietta, Ohio").
 */
export async function chooseTown(page, { town, state, pick = 0, key }) {
  const typed = state ? `${town}, ${state}` : town;
  const asked = page.waitForResponse((r) => {
    const url = new URL(r.url());
    return (
      url.pathname === "/api/creator/places" &&
      url.searchParams.get("q") === typed
    );
  });
  await page.locator("#cr-town-search").fill(typed);
  const found = await (await asked).json();
  const hits = found
    .map((place, at) => ({ place, at }))
    .filter(({ place }) =>
      key
        ? place.key === key
        : place.name.toLowerCase().includes(town.toLowerCase()),
    );
  if (!hits[key ? 0 : pick])
    throw new Error(
      `no town offered for "${typed}"${key ? ` key ${key}` : ""}`,
    );
  const rows = page.locator("#cr-towns button");
  await rows.nth(hits[key ? 0 : pick].at).click();
  await page.locator("#cr-towns").waitFor({ state: "hidden" });
  return page.locator("#cr-place-summary-name").innerText();
}

/**
 * Types `text` and picks the first town it finds; with no text, types two drawn letters until some
 * town answers (a check that needs any place draws one, as it drew a state and a town before).
 */
export async function chooseAnyTown(page, text) {
  if (text) return chooseTown(page, { town: text });
  const letters = "abcdefghilmnoprstw";
  const draw = () => letters[Math.floor(Math.random() * letters.length)];
  for (let tries = 0; tries < 40; tries += 1) {
    try {
      return await chooseTown(page, { town: `${draw()}${draw()}` });
    } catch (error) {
      if (!/no town offered/.test(error.message)) throw error;
    }
  }
  throw new Error("no two drawn letters found a town");
}

/** What the birthday button reads now ("March 14, 2006 (age 18)"). */
export const birthdayText = (page) => page.locator(".date-trigger").innerText();

/** Opens the date picker if it is shut. */
async function openBirthday(page) {
  if (await page.locator(".date-plate").isHidden())
    await page.locator(".date-trigger").click();
}

/**
 * Picks a birthday on the date picker: the month, then the day (which shuts the picker), then, after
 * reopening it, the year's decade tab and the year, since the years offered follow the month and day.
 * Each pick waits for the picker to take it. Leaves the picker shut.
 */
export async function setBirthday(page, { year, month, day }) {
  await openBirthday(page);
  if (month) {
    await page.locator(`[data-testid=birth-month-${month}]`).click();
    await page.waitForFunction(
      (m) =>
        document
          .querySelector(`[data-testid=birth-month-${m}]`)
          ?.getAttribute("aria-pressed") === "true",
      month,
    );
  }
  if (day) {
    await page.locator(`[data-testid=birth-day-${day}]`).click();
    await page.waitForFunction(
      () => document.querySelector(".date-plate").hidden,
    );
  }
  if (year) {
    await openBirthday(page);
    const decade = Math.floor(year / 10) * 10;
    await page.locator(`[data-testid=birth-decade-${decade}]`).click();
    await page.locator(`[data-testid=birth-year-${year}]`).click();
    await page.waitForFunction(
      (y) =>
        document.querySelector(".date-trigger").textContent.includes(`${y} `),
      year,
    );
  }
  if (await page.locator(".date-plate").isVisible())
    await page.keyboard.press("Escape");
}

/**
 * The birth year that makes the character `age` on the start date, for a month and day, read from
 * the one list the picker itself asks the server for (the year's label says "(age N)").
 */
export async function birthYearForAge(page, age, { month = 1, day = 1 } = {}) {
  const origin = new URL(page.url()).origin;
  const { years } = await (
    await page.request.get(
      `${origin}/api/creator/years?month=${month}&day=${day}`,
    )
  ).json();
  const row = years.find((r) => r.label.endsWith(`(age ${age})`));
  if (!row) throw new Error(`no birth year gives age ${age}`);
  return row.year;
}

/**
 * The birth years the picker offers for the date it holds, each as the page labels it ("1978 (age 47)" is
 * read from the button only for the chosen one), in picker order: oldest decade first.
 */
export async function birthYearsOffered(page) {
  await openBirthday(page);
  const decades = await page
    .locator("[data-testid^=birth-decade-]")
    .evaluateAll((nodes) =>
      nodes.map((n) => n.dataset.testid.replace("birth-decade-", "")),
    );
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

/**
 * Each birth year the picker offers for the month and day it holds, with the age that year makes
 * on the start date, from the one list the picker asks the server for ("2007 (age 18)").
 */
export async function birthAgesOffered(page) {
  const [, name, day] = /^(\w+) (\d+),/.exec(await birthdayText(page)) ?? [];
  const month =
    Array.from({ length: 12 }, (_, i) =>
      new Date(2001, i, 1).toLocaleString("en-US", { month: "long" }),
    ).indexOf(name) + 1;
  if (!month) throw new Error("the birthday button reads no date");
  const origin = new URL(page.url()).origin;
  const { years } = await (
    await page.request.get(
      `${origin}/api/creator/years?month=${month}&day=${day}`,
    )
  ).json();
  return years.map((row) => ({
    year: row.year,
    age: Number(/age (\d+)/.exec(row.label)?.[1]),
  }));
}

/** The pressed state of a row's lock (the lock's id is its row's: gender, name, birthday, town, skin, hair...). */
export const isLocked = (page, row) =>
  page
    .locator(`[data-lock=${row}]`)
    .getAttribute("aria-pressed")
    .then((value) => value === "true");
