import { URL } from "node:url";

/**
 * Whom a browser check steps in as when it needs somebody who writes bills and
 * votes at a meeting: the first person in the Advanced list who sits on a
 * town's or a county's body, as the game's own record of seats says
 * (`/api/seat`), never by the words in an office's title. A commissioner of
 * the revenue collects taxes and sits on nothing. A state's chamber, D.C.'s
 * council among them, votes on its floor, so its members are left out.
 * Returns the button's place on the page of the list left showing, or -1 when
 * nobody here fits.
 */
export async function memberInPickList(page) {
  const ask = async (path) =>
    (await page.request.get(new URL(path, page.url()).href)).json();
  const holders = new Map(
    (await ask("/api/advanced/officeholders")).map((row) => [row.termId, row]),
  );
  // The list is paged: each page is read, then turned, until one holds a member.
  for (;;) {
    const terms = await page
      .locator("#pick-list button")
      .evaluateAll((all) => all.map((button) => button.dataset.record));
    for (const [at, termId] of terms.entries()) {
      const holder = holders.get(termId);
      if (!holder || ["state", "federal"].includes(holder.level)) continue;
      const seat = await ask(
        `/api/seat?id=${encodeURIComponent(holder.personId)}`,
      );
      // An executive who may only send a bill there is not one of its members.
      if (seat.bodies.some((body) => body.members.some((row) => row.you)))
        return at;
    }
    const more = page.locator("#pick-more");
    if (!(await more.isVisible())) return -1;
    await more.click();
  }
}
