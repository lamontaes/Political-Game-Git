/* global console, document, fetch, process, requestAnimationFrame, URL, URLSearchParams */
// The one way a browser check starts a life (play-browser-checks-open-on-the-address).
// A new life opens on the President's address (#6568), one talk with Continue,
// then the talk after it. A check that clicks into the room before the talk is
// over finds the address still speaking and times out or reads the wrong talk.
// This plays the opening the way a player does: Continue on every line, the
// first reply where the talk asks for one, never Skip scene, until the room is
// free. The opening itself is never changed or hidden to make a check pass.

/** The most talk steps an opening may take before the check calls it stuck. Engineering value. */
const MAX_STEPS = 200;

/**
 * Opens the bench's title screen and starts a life: Continue when a saved life
 * is there and `fresh` is false, otherwise New game, Advanced, a new world.
 * Prints the seed and place for a fresh life. Then plays the opening talk to
 * its end and waits for the player's card. Returns { seed, placeName, fresh }.
 */
export async function startLife(page, { url, fresh = false } = {}) {
  watchRequests(page);
  const title = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/title",
  );
  await page.goto(url ?? "http://localhost:3000/play");
  await title;
  let seed = null;
  let placeName = null;
  let scene = null;
  const resume = page.locator("#front-continue");
  const reuse = !fresh && (await resume.isEnabled());
  if (reuse) await resume.click();
  else {
    const life = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/newlife",
      { timeout: 300000 },
    );
    // The seed before the build and the town as soon as it is drawn, so a life
    // that never opens still says which one it was.
    page.once("request", function named(request) {
      const asked = new URL(request.url());
      if (asked.pathname !== "/api/newlife") {
        page.once("request", named);
        return;
      }
      seed = asked.searchParams.get("seed");
      console.log("Opening a new life, seed:", seed);
    });
    let town = null;
    page.on("response", async function heard(response) {
      if (new URL(response.url()).pathname !== "/api/newlife/progress") return;
      const { place } = await response.json().catch(() => ({}));
      if (!place || town) return;
      town = place;
      page.off("response", heard);
      console.log("Opening a new life, town:", town);
    });
    await page.locator("#new-life").click();
    if (await page.locator("#new-advanced").isVisible())
      await page.locator("#new-advanced").click();
    await page.locator("#new-world").click();
    const response = await life;
    if (response.status() !== 200)
      throw new Error(
        `New life failed (${town ?? "no town drawn yet"}, seed ${seed}): ${await response.text()}`,
      );
    const body = await response.json();
    placeName = body.placeName ?? null;
    scene = body.sceneMomentId ?? null;
    console.log("Seed:", seed, "Place:", placeName);
  }
  await page.waitForFunction(
    () =>
      document.getElementById("card-name")?.textContent.trim() &&
      document.getElementById("card-clock")?.textContent.trim(),
  );
  await playOpening(page, scene);
  return { seed, placeName, fresh: !reuse };
}

/**
 * Plays the opening a new life staged, for a check that starts the life its
 * own way: pass the new-life reply's `sceneMomentId` (null when none). The
 * talk opens a moment after the card (about 400 ms in Bennett, Colorado), so a
 * staged scene is waited for before it is played to its end.
 */
export async function playOpening(page, sceneMomentId) {
  if (sceneMomentId)
    await page.locator("#talk").waitFor({ state: "visible", timeout: 60000 });
  return finishTalk(page);
}

/** Each watched page's requests still in flight. */
const inFlight = new WeakMap();

/**
 * Starts counting a page's requests. It must be called before the press whose
 * request is to be waited for: a request already on its way is not seen.
 */
export function watchRequests(page) {
  let open = inFlight.get(page);
  if (open) return open;
  open = new Set();
  inFlight.set(page, open);
  page.on("request", (request) => open.add(request));
  for (const done of ["requestfinished", "requestfailed"])
    page.on(done, (request) => open.delete(request));
  return open;
}

/** Resolves once the page has no request in flight: what its last press started has been answered. */
async function requestsEnded(page) {
  const open = watchRequests(page);
  // A press's request leaves the page a moment after the click returns.
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => resolve())),
  );
  while (open.size) await page.waitForEvent("requestfinished").catch(() => {});
}

/** What the talk box shows now, to tell when a press has moved it on. */
function talkState() {
  const talk = document.getElementById("talk");
  if (!talk || talk.hidden) return "closed";
  const lines = document.getElementById("talk-lines")?.textContent ?? "";
  const choices = document.querySelectorAll("#talk-choices .reply").length;
  return `${lines.length}:${lines.slice(-200)}:${choices}`;
}

/**
 * Plays the open talk to its end as a player would: Continue on each line, the
 * first reply when the talk offers replies, Leave when that is all it offers.
 * Never presses Skip scene. Throws if the talk does not end.
 */
export async function finishTalk(page) {
  watchRequests(page);
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const before = await page.evaluate(talkState);
    if (before === "closed") {
      // The page hides the talk before it knows what follows: the last
      // Continue of the address hides it, asks the server for the room, and
      // only then lands the evening's line in the same box (play.mjs,
      // `landHome`), about 700 ms later in Peach Springs, Arizona. So a
      // closed talk is read again once the page's own requests have ended,
      // and the opening is over only when it is still closed then.
      await requestsEnded(page);
      if ((await page.evaluate(talkState)) === "closed") return step;
      continue;
    }
    const next = page.locator("#talk-next");
    const reply = page.locator("#talk-choices .reply").first();
    const leave = page.locator("#talk-leave");
    // A button seen a moment ago can go with the talk (it closed on its
    // own): the press is let go and the loop reads the talk again.
    const press = (button) => button.click({ timeout: 5000 }).catch(() => {});
    if (await next.isVisible()) await press(next);
    else if (await reply.isVisible()) await press(reply);
    else if (await leave.isVisible()) await press(leave);
    // Nothing to press yet: the line is still being drawn. Wait for a change.
    await page.waitForFunction(
      (was) => {
        const talk = document.getElementById("talk");
        if (!talk || talk.hidden) return true;
        const lines = document.getElementById("talk-lines")?.textContent ?? "";
        const choices = document.querySelectorAll(
          "#talk-choices .reply",
        ).length;
        const now = `${lines.length}:${lines.slice(-200)}:${choices}`;
        const pressable = ["talk-next", "talk-leave"].some((id) => {
          const el = document.getElementById(id);
          return el && !el.hidden && el.offsetParent !== null;
        });
        return now !== was || pressable;
      },
      before,
      { timeout: 30000 },
    );
  }
  throw new Error(`The opening talk did not end in ${MAX_STEPS} steps.`);
}

/**
 * Presses Continue in the open talk until it offers replies, as a player
 * reads a talk's opening lines before answering. Returns true when replies
 * show and false when the talk ends without any. Never presses Skip scene.
 */
export async function toReplies(page) {
  for (let step = 0; step < MAX_STEPS; step += 1) {
    if (await page.locator("#talk-choices .reply").first().isVisible())
      return true;
    const talk = await page.evaluate(talkState);
    if (talk === "closed") return false;
    const next = page.locator("#talk-next");
    if (await next.isVisible()) await next.click();
    await page.waitForFunction(
      (was) => {
        const box = document.getElementById("talk");
        if (!box || box.hidden) return true;
        if (document.querySelector("#talk-choices .reply")) return true;
        const lines = document.getElementById("talk-lines")?.textContent ?? "";
        return `${lines.length}:${lines.slice(-200)}:0` !== was;
      },
      talk,
      { timeout: 30000 },
    );
  }
  throw new Error(`The talk offered no reply in ${MAX_STEPS} steps.`);
}

/**
 * Starts a new life, through the bench's API, on a seed whose town has a race
 * the player can file for within `maxWeeks`: a contest already listed, or the
 * next filing opening before then. A place with none (Palo Seco, Puerto Rico,
 * has no town seats and its next race is the territory's in 2028) is named
 * and passed over for another drawn seed. SEED pins the first seed. Returns
 * the seed the life started on.
 */
export async function newLifeWithARace(
  page,
  base,
  person,
  { tries = 6, maxWeeks = 104, date = "2026-10-12" } = {},
) {
  const passed = [];
  for (let n = 0; n < tries; n += 1) {
    const seed =
      (n === 0 && process.env.SEED) ||
      (await (await page.request.get(`${base}/api/seed`)).json()).seed;
    const life = await (
      await page.request.post(
        `${base}/api/newlife?${new URLSearchParams({ seed, date, person })}`,
        { timeout: 300000 },
      )
    ).json();
    const gov = await (await page.request.get(`${base}/api/government`)).json();
    const reach = new Date(
      Date.parse(`${gov.date}T00:00:00Z`) + maxWeeks * 7 * 86400000,
    )
      .toISOString()
      .slice(0, 10);
    const opens = gov.nextFiling?.filingOpens ?? null;
    if ((gov.contests ?? []).length || (opens && opens <= reach)) {
      if (passed.length) console.log(`Passed over ${passed.join("; ")}`);
      return seed;
    }
    passed.push(
      `${life.placeName ?? "a place"} (seed ${seed}): no race to file for by ${reach}, next filing opens ${opens ?? "never"}`,
    );
  }
  throw new Error(`No drawn town had a race to file for: ${passed.join("; ")}`);
}

/**
 * The filing window this player has next, from the races the game lists for
 * them at home (`/api/government/local-races`): of the ones the game says they
 * may file for now, or could once its window opens (`mayAnnounce`), the first to
 * open, and the first to close of those. Null when the game holds
 * no race they could file for.
 */
async function nextOwnWindow(page) {
  return page.evaluate(async () => {
    const { races } = await (await fetch("/api/government/local-races")).json();
    const [next] = races
      .filter(
        (race) =>
          !race.filingClosed &&
          (race.mayAnnounce || (race.playerMayFile && !race.cannotFile)),
      )
      .map((race) => ({
        title: race.title,
        opens: race.filingOpens ?? "",
        closes: race.filingDeadline,
      }))
      .sort(
        (x, y) =>
          x.opens.localeCompare(y.opens) || x.closes.localeCompare(y.closes),
      );
    return next ?? null;
  });
}

/**
 * When the player's character has died, plays on as the first grown person the
 * game offers them (the household, then the people they know), as the screen
 * that follows a death does. Returns who that is, or null while the character
 * lives. Throws when nobody grown is left to play.
 */
async function carryOnAfterDeath(page) {
  const next = await page.evaluate(async () => {
    const card = async (id) =>
      (await fetch(`/api/card?${new URLSearchParams({ id })}`)).json();
    const { life } = await (await fetch("/api/title")).json();
    const me = await card(life.personId);
    if (me.alive !== false) return null;
    const known = [...(me.home?.members ?? []), ...me.ties];
    for (const { personId } of known) {
      const other = await card(personId);
      if (other.alive === false || !(other.age >= 18)) continue;
      const played = await fetch(
        `/api/play?${new URLSearchParams({ id: personId })}`,
        { method: "POST" },
      );
      if (!played.ok)
        throw new Error(
          `Could not carry on as ${other.name}: ${await played.text()}`,
        );
      return { died: me.name, date: life.date, name: other.name };
    }
    throw new Error(
      `${me.name} died by ${life.date} and nobody grown is left to play`,
    );
  });
  if (next)
    console.log(`${next.died} died by ${next.date}; played on as ${next.name}`);
  return next;
}

/** A week on, or the day the window opens or closes when that comes sooner. */
function nextStep(now, window) {
  const week = new Date(Date.parse(`${now}T00:00:00Z`) + 7 * 86400000)
    .toISOString()
    .slice(0, 10);
  const stop = [window?.opens, window?.closes].find(
    (day) => day && day > now && day < week,
  );
  return stop ? `mode=calendar&date=${stop}` : "mode=week";
}

/**
 * Files the player for the first race the records let them file for, as the
 * filing screens do. Filing opens on a set day (elections-filing-window-opens),
 * so when nothing is open yet the weeks go by, as the Week control plays them
 * (each stop resumed as Continue does), then the days to the opening itself, so
 * a window of a few days is never stepped over. It waits to the last day of the
 * player's own next window (`nextOwnWindow`, read once, on the first day) and no
 * longer: a place that votes every two years cannot miss one filing and pass on
 * the next, and one that votes every four (Puerto Rico) gets its four. Reloads
 * the page and continues the life when weeks passed, so the screens show the
 * new date. A character who dies on the way is carried on from as the game
 * offers, and the new one's own window is read. Returns { contestId, filingId, date, weeks, tried }; contestId is
 * null when the window went by with nothing filed.
 */
export async function fileWhenFilingOpens(page) {
  const today = () =>
    page.evaluate(
      async () => (await (await fetch("/api/title")).json()).life?.date ?? null,
    );
  const firstDay = await today();
  let window = await nextOwnWindow(page);
  const tried = [];
  tried.push(
    window
      ? `began ${firstDay}; ${window.title} files ${window.opens} to ${window.closes}`
      : `began ${firstDay}; the game lists no race here this player could file for`,
  );
  for (
    let weeks = 0, now = firstDay;
    weeks === 0 || (window && now <= window.closes);
    weeks += 1, now = await today()
  ) {
    const attempt = await page.evaluate(async () => {
      const gov = await (await fetch("/api/government")).json();
      const notes = [];
      for (const { contest } of gov.contests ?? []) {
        const r = await fetch(
          `/api/file?${new URLSearchParams({ contestId: contest.id })}`,
          { method: "POST" },
        );
        const body = await r.json().catch(() => ({}));
        notes.push(
          `${contest.id.slice(-40)} ${r.status} ${JSON.stringify(body).slice(0, 120)}`,
        );
        if (
          r.ok &&
          body.status !== "refused" &&
          ["petitioning", "on-ballot"].includes(body.filing?.status ?? "")
        )
          return {
            contestId: contest.id,
            filingId: body.filing.id,
            notes,
            count: (gov.contests ?? []).length,
          };
      }
      return { contestId: null, notes, count: (gov.contests ?? []).length };
    });
    // What each race answered, on the first day and on every day of the window.
    if (weeks === 0 || now >= window.opens)
      tried.push(...attempt.notes.map((note) => `${now}: ${note}`));
    if (attempt.contestId) {
      const date = await page.evaluate(
        async () =>
          (await (await fetch("/api/title")).json()).life?.date ?? null,
      );
      if (weeks) {
        const title = page.waitForResponse(
          (r) => new URL(r.url()).pathname === "/api/title",
        );
        await page.reload();
        await title;
        await page.locator("#front-continue").click();
        await page.waitForFunction(() =>
          document.getElementById("card-clock")?.textContent.trim(),
        );
      }
      console.log(
        `Filed for ${attempt.contestId} after ${weeks} week(s) of waiting for filing to open`,
      );
      return { ...attempt, date, weeks, tried };
    }
    if (weeks === 0)
      tried.push(`${attempt.count} contests open on the first day`);
    const step = nextStep(now, window);
    await page.evaluate(async (query) => {
      let res = await fetch(`/api/advance?${query}`, { method: "POST" });
      let body = await res.json();
      for (
        let stops = 0;
        res.ok &&
        body.packet &&
        !["complete", "choice"].includes(body.packet.kind) &&
        stops < 50;
        stops += 1
      ) {
        res = await fetch(
          `/api/resume?${new URLSearchParams({ pauseId: body.packet.pauseId ?? "" })}`,
          { method: "POST" },
        );
        body = await res.json();
      }
      // An election day on the way holds the clock at the polling place: the player leaves it,
      // as a voter who does not stay would, and the week goes on.
      if (!res.ok && /polling place first/.test(JSON.stringify(body))) {
        await fetch("/api/polling-place/leave", { method: "POST" });
        // Leaving can land the morning on a stop (a scene): the player takes it, as the page does
        // (`resyncOpenStop`), or the next week is refused with "Answer the open choice or stop first".
        let held = (await (await fetch("/api/title")).json()).life?.packet;
        for (let stops = 0; held?.kind === "stop" && stops < 50; stops += 1) {
          const next = await fetch(
            `/api/resume?${new URLSearchParams({ pauseId: held.pauseId ?? "" })}`,
            { method: "POST" },
          );
          held = (await next.json()).packet;
        }
        return;
      }
      if (!res.ok)
        throw new Error(`A week of play failed: ${JSON.stringify(body)}`);
    }, step);
    const carried = await carryOnAfterDeath(page);
    if (carried) {
      window = await nextOwnWindow(page);
      tried.push(
        `${carried.died} died by ${carried.date}; played on as ${carried.name}`,
      );
    }
  }
  return {
    contestId: null,
    filingId: null,
    date: null,
    weeks: null,
    tried,
  };
}

/**
 * Someone in the room the player can talk to: the first talkable person, after
 * waiting an hour at a time (the Hour button, as a player does) while no one
 * is there, for at most `hours`. Who is home depends on the household and the
 * hour, so a check never assumes someone is in the room the first evening.
 * Throws when no one comes.
 */
export async function someoneToTalkTo(page, { hours = 24 } = {}) {
  const talkable = page.locator("#here .busts-person.talkable");
  for (let hour = 0; hour <= hours; hour += 1) {
    const found = await talkable
      .first()
      .waitFor({ timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    if (found) return talkable;
    await finishTalk(page);
    const press = page.locator("#hour");
    await page.waitForFunction(
      () => !document.getElementById("hour")?.disabled,
    );
    await press.click();
    await page.waitForFunction(
      () => !document.getElementById("hour")?.disabled,
    );
    await finishTalk(page);
  }
  throw new Error(`No one to talk to in ${hours} hours`);
}

/** Leaves the open talk as a player does: Leave where it is offered (and waits for the talk to close), else plays it to its end. */
export async function leaveTalk(page) {
  const leave = page.locator("#talk-leave");
  if (await leave.isVisible()) {
    await leave.click();
    await page.locator("#talk").waitFor({ state: "hidden" });
    return;
  }
  await finishTalk(page);
}
