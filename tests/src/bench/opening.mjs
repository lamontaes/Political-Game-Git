/* global document */
// The one way a browser check plays through the opening, New game or Play as: as a
// player does, from behind the loading card to a room they can act in. Every box is
// pressed on, and a talk that ends in replies is answered. It leaves when the page
// says the game is open and nothing is being said, not after a number of tries
// (the CTO, Dec 22: a copied loop of 20 gave up behind the loading card).
const read = () => {
  const up = (id) => document.getElementById(id).checkVisibility();
  const press = ["talk-next", "continue"].find(up);
  const reply = [...document.querySelectorAll("#talk-choices .reply")].some(
    (row) => row.checkVisibility(),
  );
  const next = press
    ? `#${press}`
    : reply
      ? "#talk-choices .reply"
      : up("talk-leave")
        ? "#talk-leave"
        : null;
  return {
    next,
    open:
      document.getElementById("game").classList.contains("in-play") &&
      !up("front") &&
      !up("talk") &&
      !next,
    // What the player reads now: a press that changes none of it went nowhere.
    says: `${next} ${document.getElementById("talk-lines").innerText} ${document.getElementById("talk-choices").innerText}`,
  };
};

export async function playThroughOpening(page) {
  // The loading card stays up until the first box is drawn.
  await page.waitForFunction(() =>
    document.getElementById("game").classList.contains("in-play"),
  );
  for (;;) {
    const at = await page.evaluate(read);
    if (at.open) return;
    if (at.next) await page.locator(at.next).first().click();
    await page
      .waitForFunction(
        `(${read})().open || (${read})().says !== ${JSON.stringify(at.says)}`,
      )
      .catch(() => {
        throw new Error(`the opening is stuck at: ${at.says}`);
      });
  }
}
