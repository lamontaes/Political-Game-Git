/* global document */
// Drives the game's character creator from the desktop proofs.
//
// The creator asks for a gender, a name, a birthday on the game's own date picker (no native
// age field, no system pop-up) and a typed town. Every desktop proof that starts a life goes
// through here so the creator's shape is reconciled in one place; the picker and the town field
// themselves are driven by tests/support/creator.mjs.
import { birthAgesOffered, setBirthday } from "../../tests/support/creator.mjs";

/**
 * The rest of the character step a new life requires: a gender and a drawn first and last
 * name. The birthday and the town have answers from the first screen (age 18; the town is
 * chosen by the proof). Answers already given are kept.
 */
export async function answerCharacterBasics(page) {
  const given = page.getByLabel("First name", { exact: true });
  // Randomize draws the whole character, gender included, so a gender comes after it.
  if (!(await given.inputValue())) {
    await page.getByTestId("creator-random").click();
    await page.waitForFunction(() => document.getElementById("cr-given").value);
  }
  const gender = page.getByTestId("gender-female");
  if ((await gender.getAttribute("aria-pressed")) !== "true") {
    await gender.click();
  }
}

/**
 * Chooses the birth year that starts play at `age`, on the birthday's month and day as they
 * stand. The years the date picker offers for that month and day come from the server with the
 * age each makes, so no start date is worked out here.
 */
export async function chooseStartAge(page, age) {
  /*
   * A build older than the full-birthday creator asks for an age and nothing
   * else — fed321f7 has start-age, and none of the birthday picker, the gender
   * buttons or the name draw. A continuity proof exists precisely to open a
   * save made on such a build, so the driver has to be able to start a life
   * on one. Newer builds are untouched: the birthday path below still runs
   * whenever the birthday picker (start-birthday) is there.
   */
  if ((await page.getByTestId("start-birthday").count()) === 0) {
    const legacyAge = page.getByTestId("start-age");
    if ((await legacyAge.count()) === 0) {
      throw new Error(
        "This build's creator has neither the birthday picker nor start-age.",
      );
    }
    // It is a plain number input there, not the date picker, so it is filled.
    await legacyAge.fill(String(age));
    await legacyAge.blur();
    return;
  }
  await answerCharacterBasics(page);
  const row = (await birthAgesOffered(page)).find((offer) => offer.age === age);
  if (!row) throw new Error(`The creator offers no birth year for age ${age}.`);
  await setBirthday(page, { year: row.year });
  await page.waitForFunction(
    (want) =>
      document.querySelector(".date-trigger").textContent.endsWith(want),
    `(age ${age})`,
  );
}
