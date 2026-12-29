/* global */
// Getting about People the way a player does: the map, a face, the card it
// opens, and back.

/** The faces on the map that open a card. */
export const faces = (page) => page.locator(".people-stage button.person-node");

export async function openPeople(page) {
  await page
    .locator('#rings [data-tab="people"]')
    .first()
    .evaluate((e) => e.click());
  await faces(page).first().waitFor();
}

/** Opens the card behind the `at`th face. */
export async function openCard(page, at) {
  await faces(page).nth(at).click();
  await page.locator("#person-facts .person-sheet").waitFor();
  await page.waitForTimeout(800);
}

/** Closes the card, which lands back on the map. */
export async function closeCard(page) {
  await page.locator("#person-close").click();
  await faces(page).first().waitFor();
}
