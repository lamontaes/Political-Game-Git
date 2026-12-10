/* global process, console, document, getComputedStyle, URL, URLSearchParams */
// The race page's candidate list takes every whole candidate the sheet holds (S16, the deputy CTO's
// Dec 4 assignment; the CTO's Dec 2 ruling: whole rows, and the panel fits the rows it shows), in a
// real browser on the bench (npm run bench). A life in a world drawn from RACE_FIT_SEED (else a
// fresh one) plays to the autumn of the next election year; at 1440x900 and again at a window
// opened at 1440x720 it opens Politics > Elections, picks the race with the most candidates and
// reads its box:
//   - no candidate is cut at the foot or the top of the box, and the sheet does not scroll;
//   - when the list still scrolls, the next whole candidate does NOT fit: set the box to end on it
//     and the sheet either grows past its tallest or scrolls. A box that stops short of a row that
//     fits leaves blank panel under it (a four-candidate race stood at one on a 720-pixel window,
//     with two that fit).
// RACE_FIT_PLACE=<place key> with RACE_FIT_SEED=<the whole seed> replays one world exactly.
// RACE_FIT_WORLDS (default 3) worlds are tried, the places and seeds named; a world whose longest
// list shows entire is passed over and named. RACE_FIT_SHOTS=<dir> saves a picture per size.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { playOpening } from "../../support/start-life.mjs";

const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const runSeed = process.env.RACE_FIT_SEED ?? `race-fit-${Date.now()}`;
const worlds = Number(process.env.RACE_FIT_WORLDS ?? 3);
const target = process.env.RACE_FIT_DATE ?? "2026-10-20";
const shots = process.env.RACE_FIT_SHOTS;
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});

/** The box's rows against its foot, and whether the next whole row would fit the sheet. */
const readBox = (page) =>
  page.evaluate(() => {
    const box = document.querySelector(".candidate-pager");
    if (!box) return { box: false };
    const sheet = document.getElementById("sheet");
    const body = document.getElementById("sheet-body");
    const grid = box.querySelector(".pager-grid") ?? box;
    const rows = [...grid.children];
    const b = box.getBoundingClientRect();
    const top = grid.getBoundingClientRect().top;
    const cut = (edge) =>
      rows.filter((r) => {
        const q = r.getBoundingClientRect();
        return q.top < edge - 1 && q.bottom > edge + 1;
      }).length;
    const edges = rows
      .map(
        (r) =>
          r.getBoundingClientRect().bottom -
          top +
          (parseFloat(getComputedStyle(r).marginBottom) || 0),
      )
      .sort((a, c) => a - c);
    const out = {
      box: true,
      count: rows.length,
      scrolls: box.scrollHeight > box.clientHeight + 1,
      cutFoot: cut(b.bottom),
      cutTop: cut(b.top),
      sheetScrolls: body.scrollHeight > body.clientHeight + 1,
      shown: Math.round(box.clientHeight),
      next: null,
      nextFits: null,
    };
    const next = edges.find((e) => e > box.clientHeight + 1);
    if (out.scrolls && next) {
      const tallest = parseFloat(getComputedStyle(sheet).maxHeight);
      const was = box.style.maxHeight;
      box.style.maxHeight = `${Math.ceil(next)}px`;
      out.next = Math.round(next);
      out.nextFits =
        sheet.getBoundingClientRect().height <= tallest + 0.5 &&
        body.scrollHeight <= body.clientHeight + 1;
      box.style.maxHeight = was;
    }
    return out;
  });

const openRace = async (page) => {
  await page.reload();
  await page.locator("#front-continue").click();
  await page.waitForFunction(() =>
    document.getElementById("card-name")?.textContent.trim(),
  );
  for (let k = 0; k < 4; k += 1)
    if (
      await page
        .locator("#talk-leave")
        .isVisible()
        .catch(() => false)
    )
      await page
        .locator("#talk-leave")
        .click()
        .catch(() => {});
  await page
    .locator('#rings [data-tab="politics"]')
    .first()
    .evaluate((tab) => tab.click());
  await page
    .locator("#sheet-tabs")
    .getByRole("button", { name: "Elections" })
    .click();
  const rows = page.locator(".elections-screen .roster-row");
  await rows.first().waitFor();
  let best = { count: -1, index: -1 };
  for (let i = 0; i < (await rows.count()); i += 1) {
    await rows.nth(i).click();
    await page.waitForTimeout(400);
    const read = await readBox(page);
    if (read.box && read.count > best.count)
      best = { count: read.count, index: i };
  }
  if (best.index < 0) return null;
  await rows.nth(best.index).click();
  await page.waitForTimeout(900);
  return {
    ...(await readBox(page)),
    title: await rows.nth(best.index).innerText(),
  };
};

const settle = async (page, packet) => {
  let at = packet;
  for (let k = 0; k < 60 && at?.kind === "stop"; k += 1) {
    const r = await page.request.post(
      `${base}/api/resume?${new URLSearchParams({ pauseId: at.pauseId })}`,
      { timeout: 600000 },
    );
    at = (await r.json().catch(() => ({}))).packet;
  }
};

const seen = [];
const failures = [];
try {
  for (let w = 0; w < (process.env.RACE_FIT_PLACE ? 1 : worlds); w += 1) {
    // RACE_FIT_PLACE (a place key) with RACE_FIT_SEED as the whole seed replays one world exactly.
    const replay = process.env.RACE_FIT_PLACE;
    const seed = replay ? runSeed : `${runSeed}:${w}`;
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    page.setDefaultTimeout(120000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${base}/play`);
    let life;
    let place;
    if (replay) {
      const person = JSON.stringify({
        givenName: "Pat",
        familyName: "Candidate",
        gender: "female",
        birthYear: 1985,
        birthMonth: 6,
        birthDay: 1,
      });
      const made = await page.request.post(
        `${base}/api/newlife?${new URLSearchParams({ seed, placeKey: replay, person })}`,
        { timeout: 900000 },
      );
      life = await made.json();
      place = `place ${replay}`;
    } else {
      await page.locator("#new-life").click();
      await page.locator("#new-advanced").click();
      await page.locator("#seed").fill(seed);
      const made = page.waitForResponse(
        (r) => new URL(r.url()).pathname === "/api/newlife",
        { timeout: 900000 },
      );
      await page.locator("#new-world").click();
      life = await (await made).json();
      await playOpening(page, life.sceneMomentId ?? null);
      await page.waitForFunction(() =>
        document.getElementById("card-name").textContent.trim(),
      );
      place = await page.locator("#card-place").innerText();
    }
    // To the autumn of the next election year, hop by hop past each stop (a poll, a scene).
    for (let hop = 0; hop < 60; hop += 1) {
      const now = await page.request.post(
        `${base}/api/play?${new URLSearchParams({ id: life.personId })}`,
        { timeout: 600000 },
      );
      await settle(page, (await now.json().catch(() => ({}))).packet);
      const res = await page.request.post(
        `${base}/api/advance?${new URLSearchParams({ mode: "calendar", date: target })}`,
        { timeout: 900000 },
      );
      const body = await res.json().catch(() => ({}));
      if (res.ok() && body.packet?.kind === "stop") {
        await settle(page, body.packet);
        continue;
      }
      if (res.ok() || /can.t go backward/.test(JSON.stringify(body))) break;
      const leave = /polling place first/.test(JSON.stringify(body));
      assert.ok(
        leave,
        `${place} (${seed}): ${JSON.stringify(body).slice(0, 160)}`,
      );
      await page.request.post(
        `${base}/api/polling-place/leave?${new URLSearchParams({ id: life.personId })}`,
      );
    }
    for (const height of [900, 720]) {
      await page.setViewportSize({ width: 1440, height });
      const read = await openRace(page);
      const label = `${place} (seed ${seed}) at 1440x${height}`;
      if (!read) {
        seen.push(`${label}: no race with candidates; passed over`);
        continue;
      }
      if (shots)
        await page.screenshot({ path: `${shots}/race-fit-${w}-${height}.png` });
      const what = `${label}: "${read.title.replace(/\s+/g, " ")}", ${read.count} running`;
      if (!read.scrolls) {
        seen.push(`${what}, the list shows entire; passed over`);
        continue;
      }
      seen.push(
        `${what}, box ${read.shown}px, next row ${read.nextFits ? "FITS" : "does not fit"}`,
      );
      if (read.cutFoot || read.cutTop)
        failures.push(`${what}: a candidate is cut`);
      if (read.sheetScrolls) failures.push(`${what}: the sheet scrolls`);
      if (read.nextFits)
        failures.push(
          `${what}: the box ends at ${read.shown}px and a whole candidate (to ${read.next}px) fits the sheet; blank panel is left under it`,
        );
    }
    assert.deepEqual(errors, [], `${place} (${seed}): page errors`);
    await page.close();
  }
  console.log(seen.join("\n"));
  assert.deepEqual(failures, [], `\n${failures.join("\n")}`);
  console.log(
    "ok: the candidate box takes every whole candidate the sheet holds",
  );
} finally {
  await browser.close();
}
