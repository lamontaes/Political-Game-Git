import { chromium } from "playwright";
import { startLife } from "./start-life.mjs";
const [out, level, fresh] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
p.on("pageerror", (e) => errs.push(e.message));
p.on("response", (r) => r.status() >= 400 && errs.push(r.status() + " " + r.url()));
await startLife(p, { fresh: fresh === "fresh" });
await p.locator('.side-button[data-tab="politics"]').click();
await p.locator("button:visible", { hasText: /^Budgets$/ }).first().click();
await p.waitForTimeout(3000);
if (process.env.REV) { if (level) await p.locator("#sheet-body button:visible", { hasText: level }).last().click(); await p.waitForTimeout(800); await p.locator("#sheet-body button:visible", { hasText: /^Revenue$/ }).first().click(); await p.waitForTimeout(1500); } else if (level) { await p.locator("#sheet-body button:visible", { hasText: level }).last().click(); await p.waitForTimeout(1500); }
for (const [w, h] of [[1440, 900], [1280, 800], [3440, 1440]]) {
  await p.setViewportSize({ width: w, height: h });
  await p.waitForTimeout(1200);
  await p.mouse.move(2, 2);
  await p.screenshot({ path: `${out}-${w}.png` });
  console.log(w, JSON.stringify(await p.evaluate(() => [...document.querySelectorAll("#sheet-body *")].filter((e) => e.offsetParent && e.clientHeight && e.scrollHeight > e.clientHeight + 3 && getComputedStyle(e).overflowY !== "visible").map((e) => e.className + " " + e.scrollHeight + "/" + e.clientHeight))));
}
console.log("errors", JSON.stringify(errs));
await b.close();
