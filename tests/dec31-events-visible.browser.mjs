/* global document, window, process, URL, console */
/** Controlled visible proof: real generated records and shipped UI, not a normal-play acceptance. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, join, extname } from "node:path";
import { chromium } from "playwright";
import { drawPlace } from "../scripts/core2-year/place.ts";
import { buildBenchWorld } from "../src/bench/world.ts";
import { BenchPlayer } from "../src/bench/player.ts";
import { state } from "../src/bench/session-state.ts";
import { benchRequest } from "../src/bench/handler.ts";
import { calendarWeek } from "../src/bench/calendar-week.ts";
import { CALENDAR_WINDOW_DAYS } from "../src/bench/calendar.ts";
import { governmentView, joinPartyAs } from "../src/bench/government.ts";
import { policyNames } from "../src/bench/words.ts";
import { playerAsks } from "../src/bench/player-asks.ts";
import { coreAPI } from "../src/core2/state.ts";
import { gameStartDate } from "../src/core2/game-start.ts";
import { setBookkeeping } from "../src/core2/bookkeeping.ts";
import {
  partiesHere,
  PARTY_MEETING_INVITED,
} from "../src/core2/modules/parties.ts";
import { setPartyMeetingAttendance } from "../src/core2/events-attendance-records.ts";

const root = resolve(import.meta.dirname, "..");
const evidence = process.env.DEC31_EVENTS_EVIDENCE;
assert.ok(evidence, "Use a private evidence directory outside Git.");
await mkdir(evidence, { recursive: true });
process.env.OCD_SAVE_DIR = join(evidence, "disposable-generated-saves");
setBookkeeping(false);
const place = drawPlace("dec31-events-reproduction", "accepted-party-calendar");
const controls = JSON.parse(
  await readFile(join(root, "src/bench/data/controls.json"), "utf8"),
);
let core,
  party,
  invitation,
  repetition = 0,
  command = 0;
const html = (
  await readFile(join(root, "src/bench/play.html"), "utf8")
).replace(
  '<script type="module" src="play.mjs"></script>',
  `<script type="module">
import { calendarScreen } from '/ui/calendar.mjs';
import { partiesPage } from '/ui/parties-page.mjs';
import { dateWords } from '/english/plain-words.mjs';
const model = () => fetch('/fixture/model').then(r => r.json());
const body = document.getElementById('sheet-body');
document.getElementById('game').hidden = false;
document.getElementById('game').classList.add('sheet-open');
document.getElementById('sheet').hidden = false;
window.showCalendar = async () => {
 const m = await model();
 const node = calendarScreen({ ...m.calendar, labels: { ...m.controls.calendar, fileForIt: m.controls.localRaces.fileForIt, more: m.controls.here.more, moreDates: m.controls.politics.more },
  onPerson: id => { window.openedPerson = id; },
  onEventAttend: async (event, going) => {
   const response = await fetch('/fixture/attendance?' + new URLSearchParams({ id: event.invitationId, attend: String(going) }), { method: 'POST' });
   if (!response.ok) throw Error(await response.text());
   return (await model()).calendar.items;
  }
 });
 body.replaceChildren(node);
 document.getElementById('sheet-tabs').replaceChildren(...node.headTabs.childNodes);
};
window.showParties = async () => {
 const m = await model();
 const bodies = (await Promise.all(['local','state','federal'].map(async level => {
  const r = await fetch('/api/government/bodies?' + new URLSearchParams({ id: m.playerId, level }));
  if (!r.ok) throw Error(await r.text());
  return (await r.json()).legislative;
 }))).flat();
 const node = partiesPage({ gov: m.government, bodies, controls: m.controls, state: { party: m.partyName },
  invitations: [...m.asks.meetings, ...m.asks.meetingAnswers],
  answer: async (id, move) => {
   const r = await fetch('/api/asks/answer?' + new URLSearchParams({id, move}), {method:'POST'});
   if (!r.ok) throw Error(await r.text());
   await window.showParties();
  },
  policyLabel: key => { if (!m.policyNames[key]) throw Error('Missing recorded policy label'); return m.policyNames[key]; },
  dateWords, open: id => { window.openedPerson = id; }, join: () => { throw Error('This controlled fixture begins after canonical registration.'); }, visit: () => {}
 });
 body.replaceChildren(node);
};
await window.showParties();
window.eventsReady = true;
</script>`,
);

const mime = (path) =>
  ({
    ".mjs": "text/javascript",
    ".js": "text/javascript",
    ".json": "application/json",
    ".css": "text/css",
    ".html": "text/html",
    ".png": "image/png",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
  })[extname(path)] ?? "application/octet-stream";
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://events");
    const json = (value, status = 200) => {
      response.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      response.end(JSON.stringify(value));
    };
    if (url.pathname === "/") {
      response.writeHead(200, { "Content-Type": "text/html" });
      response.end(html);
      return;
    }
    if (url.pathname === "/fixture/model") {
      json({
        calendar: calendarWeek(core, core.playerId),
        government: governmentView(core, core.playerId),
        asks: playerAsks(),
        controls,
        policyNames: policyNames(),
        playerId: core.playerId,
        partyName: party.name,
      });
      return;
    }
    if (url.pathname === "/fixture/attendance" && request.method === "POST") {
      const ok = setPartyMeetingAttendance(
        coreAPI(core),
        core.playerId,
        url.searchParams.get("id"),
        url.searchParams.get("attend") === "true",
        `visible:${repetition}:${++command}`,
      );
      json({ ok }, ok ? 200 : 400);
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      const reply = await benchRequest(request.method, url, {
        developer: true,
      });
      response.writeHead(reply.status, reply.headers);
      response.end(reply.body);
      return;
    }
    let path;
    if (url.pathname.startsWith("/ui/") && !url.pathname.startsWith("/ui/kit"))
      path = join(root, "src/bench", url.pathname);
    else if (url.pathname.startsWith("/english/"))
      path = join(root, "src", url.pathname);
    else if (url.pathname === "/play.css" || url.pathname.startsWith("/data/"))
      path = join(root, "src/bench", url.pathname);
    else path = join(root, "public", url.pathname);
    if (!resolve(path).startsWith(root + "/"))
      throw Error("Outside fixture roots");
    const bytes = await readFile(path);
    response.writeHead(200, { "Content-Type": mime(path) });
    response.end(bytes);
  } catch (error) {
    console.error("events fixture request failed", request.url, String(error));
    if (!response.headersSent)
      response.writeHead(500, { "Content-Type": "text/plain" });
    response.end(String(error));
  }
});
await new Promise((resolve) => server.listen(4319, "127.0.0.1", resolve));
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const receipts = [];
try {
  for (repetition of [1, 2]) {
    const built = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    core = built.core;
    state.core = core;
    state.director = built.director;
    state.player = new BenchPlayer(core, built.director);
    state.player.select(core.playerId);
    party = partiesHere(coreAPI(core)).find(
      (row) => row.leaderId && core.people.get(row.leaderId)?.alive,
    );
    assert.ok(
      party,
      "An actual party chair is required; never create one for the test.",
    );
    joinPartyAs(core, core.playerId, party.id);
    invitation = [...core.durableLog.values()].find(
      (row) =>
        row.kind === PARTY_MEETING_INVITED &&
        row.facts?.askedId === core.playerId &&
        row.facts.partyId === party.id,
    );
    assert.ok(invitation);
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const errors = [];
    page.on("pageerror", (error) => {
      errors.push(error.message);
      console.error(error.stack);
    });
    await page.goto("http://127.0.0.1:4319/");
    await page.waitForFunction(() => window.eventsReady);
    await page
      .locator(".party-acts button")
      .filter({ hasText: controls.politics.board.going })
      .click();
    await page.waitForFunction(
      () =>
        !document.querySelector(".party-acts button") ||
        document.querySelector(".party-next").textContent.includes("going"),
    );
    const held = coreAPI(core)
      .moduleState("core2-parties-v1")
      .table("playerAttends")
      .get(invitation.facts.inviteId);
    assert.equal(held.answer, "yes");
    await page.screenshot({
      path: join(evidence, `events-invitation-answered-${repetition}.png`),
    });
    await page.evaluate(() => window.showCalendar());
    await page.locator(".week-tab").nth(3).click();
    for (
      let at = 0;
      !(await page
        .locator(`.week-row[data-date="${invitation.facts.meetingDate}"]`)
        .count());
      at++
    ) {
      assert.ok(
        at < Math.ceil(CALENDAR_WINDOW_DAYS / 7),
        "Recorded meeting day must be in the calendar window",
      );
      await page.locator(".week-next-dates").click();
    }
    await page
      .locator(`.week-row[data-date="${invitation.facts.meetingDate}"]`)
      .click();
    const row = page.locator(
      `.week-row[data-date="${invitation.facts.meetingDate}"]`,
    );
    assert.ok((await row.innerText()).includes(party.name));
    assert.equal(await row.locator(".attend-event").count(), 1);
    await page.screenshot({
      path: join(evidence, `events-calendar-accepted-${repetition}.png`),
    });
    await row.locator(".attend-event").click();
    await page.waitForFunction(
      () => document.querySelectorAll(".attend-event").length === 0,
    );
    assert.equal(
      coreAPI(core)
        .moduleState("core2-parties-v1")
        .table("playerAttends")
        .get(invitation.facts.inviteId).answer,
      "no",
    );
    assert.equal(
      calendarWeek(core, core.playerId).items.some((item) =>
        item.recordIds.includes(invitation.id),
      ),
      false,
    );
    await page.screenshot({
      path: join(evidence, `events-calendar-cancelled-${repetition}.png`),
    });
    const empty = await page
      .locator(".week-row")
      .evaluateAll(
        (rows) =>
          rows.find((row) => !row.querySelector(".calendar-entry"))?.dataset
            .date,
      );
    assert.ok(empty, "A real empty date is needed for the render check");
    await page.locator(`.week-row[data-date="${empty}"]`).click();
    assert.equal(await page.locator(".calendar-empty").count(), 0);
    assert.equal(
      (await page.locator("#sheet-body").innerText()).includes(
        controls.calendar.nothing,
      ),
      false,
    );
    await page.screenshot({
      path: join(evidence, `events-empty-date-${repetition}.png`),
    });
    assert.deepEqual(errors, []);
    receipts.push({
      repetition,
      place,
      partyId: party.id,
      chairId: party.leaderId,
      invitationId: invitation.id,
      meetingDate: invitation.facts.meetingDate,
      answer: "yes-then-no",
      emptyDate: empty,
      proof:
        "controlled generated-state production-renderer/API proof; root play.mjs onEventAttend hook is not integrated",
    });
    await page.close();
  }
  await writeFile(
    join(evidence, "visible-events-receipt.json"),
    JSON.stringify(receipts, null, 2) + "\n",
  );
  console.log(JSON.stringify({ passed: receipts.length, receipts }));
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
