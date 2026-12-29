// Finding a day on the Calendar's week rows, the way a player does: three weeks along the
// top and Later, which lists only the days that hold something.

/** Open `date`'s row and give its locator; false when neither the weeks nor Later list it. */
export async function showDay(page, date) {
  await page.locator(".calendar-board").waitFor();
  const row = page.locator(`.week-row[data-date="${date}"]`);
  const tabs = page.locator(".week-tab");
  const count = await tabs.count();
  for (let tab = 0; tab < count; tab += 1) {
    await tabs.nth(tab).click();
    // Later's one button goes round its pages; stop once it is back at the first.
    const seen = new Set();
    for (;;) {
      if (await row.count()) {
        if (!(await row.evaluate((e) => e.classList.contains("open"))))
          await row.locator(".week-date").click();
        return row;
      }
      const next = page.locator(".week-next-dates");
      if (!(await next.count())) break;
      const first = await page
        .locator(".week-row")
        .first()
        .getAttribute("data-date");
      if (seen.has(first)) break;
      seen.add(first);
      await next.click();
    }
  }
  return false;
}
