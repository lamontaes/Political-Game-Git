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
    for (;;) {
      if (await row.count()) {
        if (!(await row.evaluate((e) => e.classList.contains("open"))))
          await row.locator(".week-date").click();
        return row;
      }
      // Only Later pages on; its step is off at the last page.
      const next = page.locator(".week-tabs .week-step").nth(1);
      if (!(await next.count()) || (await next.isDisabled())) break;
      await next.click();
    }
  }
  return false;
}
