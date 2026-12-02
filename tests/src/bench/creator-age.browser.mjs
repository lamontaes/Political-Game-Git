/* global process, console */
// The creator's birthday button says, in words, the date picked and the age the character will be
// on the day the life begins ("March 14, 2006 (age 18)"). It opens on age 18, and a year that
// makes the character 35 reads age 35. Run against the bench:
//   BENCH_PORT=3000 node tests/src/bench/creator-age.browser.mjs [out-prefix]
import assert from "node:assert/strict";
import { chromium } from "playwright";
import {
  birthdayText,
  birthYearForAge,
  setBirthday,
} from "../../support/creator.mjs";
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const [prefix] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(60000);
try {
  const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
  await page.goto(`${base}/play`);
  await ready;
  await page.locator("#new-life").click();
  await page.locator("#new-start").click();
  await page.locator("#cr-screen:not([hidden])").waitFor();
  const check = async (name, age) => {
    const line = (await birthdayText(page)).trim();
    console.log(`${name}: "${line}"`);
    assert.match(
      line,
      /^[A-Z][a-z]+ \d{1,2}, \d{4} \(age \d+\)$/,
      "the button holds the birthday in words and an age",
    );
    assert.match(line, new RegExp(`\\(age ${age}\\)$`), `the age is ${age}`);
    if (prefix) await page.screenshot({ path: `${prefix}-${name}.png` });
  };
  await check("default", 18);
  // A birthday that makes the character 35 on the start date.
  const year = await birthYearForAge(page, 35);
  await setBirthday(page, { year });
  await check("age-35", 35);
  assert.match(await birthdayText(page), new RegExp(`, ${year} `));
  console.log("PASS the birthday button says the age it makes");
} finally {
  await browser.close();
}
