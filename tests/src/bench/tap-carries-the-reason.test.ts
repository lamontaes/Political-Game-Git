import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { type DrawnPlace, drawPlace } from "../../../scripts/core2-year/place";
import { campaignView } from "../../../src/bench/campaign";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { placePopulation } from "../../../src/core2/gov-rules/place-population";
import { setBookkeeping } from "../../../src/core2/bookkeeping";

// A tap on someone opens the scene that is the reason you are there (Dec 21): after a morning at the
// doors every resident who opened has their own door scene that same day, never small talk, and the
// player stays on the street until they have talked to them or gone on with the day. Before, the tap
// opened a talk about nothing ("Working these days?") and the door scene came by itself a day later.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const CALL_DAYS = 4;
const CALLS_TOWN = 10_000;
const MAX_DRAWS = 6;
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function ask(
  method: string,
  route: string,
  query: Record<string, string> = {},
): Promise<Json> {
  const reply = await benchRequest(
    method,
    new URL(`${route}?${new URLSearchParams(query)}`, "http://bench"),
    { developer: true },
  );
  const text =
    typeof reply.body === "string"
      ? reply.body
      : Buffer.from(reply.body ?? "").toString("utf8");
  return { status: reply.status, body: text ? JSON.parse(text) : null };
}

/** A new life in the place, running for the first office it may announce for; null where there is none. */
async function announced(
  place: { seed: string; key: string },
  where: string,
  passed: string[],
): Promise<string | null> {
  const made = await ask("POST", "/api/newlife", {
    seed: place.seed,
    placeKey: place.key,
  });
  if (made.status !== 200) {
    passed.push(`${where}: ${JSON.stringify(made.body)}`);
    return null;
  }
  const races = (await ask("GET", "/api/government/local-races")).body?.races;
  const race = (races as Json[] | undefined)?.find((row) => row.mayAnnounce);
  if (!race) {
    passed.push(`${where}: no race to announce for`);
    return null;
  }
  const reply = await ask("POST", "/api/announce", {
    contestId: race.contestId,
  });
  return reply.body.filing.id as string;
}

it(`every door that opened has its own scene the day it was knocked (seed ${seed})`, async () => {
  setBookkeeping(false);
  try {
    const passed: string[] = [];
    for (let draw = 0; draw < MAX_DRAWS; draw += 1) {
      const place = drawPlace(seed, `tap-door:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const filingId = await announced(place, where, passed);
      if (!filingId) continue;
      const me = benchWorld().core!.playerId!;
      const day = (
        await ask("POST", "/api/campaign/day", { filingId, kind: "canvass" })
      ).body;
      // The door with the most at stake stops the clock; the others are the player's to walk up to.
      const others = ((day.scene?.people ?? []) as Json[]).filter(
        (person) => person.talkable !== false,
      );
      if (others.length < 2) {
        passed.push(`${where}: ${others.length} other doors with a scene`);
        continue;
      }
      expect(day.packet.kind, where).toBe("stop");
      await ask("POST", "/api/resume", {
        kind: "stop",
        pauseId: day.packet.pauseId,
      });
      const said: string[] = [];
      // The street shows a few at a time: the next steps up as one is done.
      const talked = new Set<string>();
      for (;;) {
        const now = (await ask("GET", "/api/scene", { id: me })).body;
        if (now.place !== day.scene.place) break;
        const person = (now.people as Json[]).find(
          (row) => row.talkable && row.reason !== "you",
        )!;
        expect(person, `${where}: someone left to talk to`).toBeTruthy();
        expect(talked, `${where}: ${person.name} once`).not.toContain(
          person.personId,
        );
        talked.add(person.personId);
        const opened = (
          await ask("POST", "/api/talk/open", { otherId: person.personId })
        ).body;
        expect(opened?.sceneMomentId, `${where}: ${person.name}`).toBeTruthy();
        const story = (
          await ask("GET", "/api/story", { momentId: opened.sceneMomentId })
        ).body;
        expect(story.talk.askerId, where).toBe(person.personId);
        expect(["door-ask", "door-signature"], where).toContain(
          String(story.talk.typeKey).split("|")[0],
        );
        said.push(
          `${person.name}: ${story.narration.map((l: Json) => l.text).join(" ")} / ${story.talk.opening.map((l: Json) => l.text).join(" / ")} / ${story.talk.tree.lines.map((l: Json) => l.text).join(" ")}`,
        );
      }
      // Once each, and the day out is over when nobody is left with a reason.
      for (const person of others)
        expect(talked, `${where}: ${person.name}`).toContain(person.personId);
      process.stdout.write(
        `TAP-DOOR (GOLDEN_PATH_SEED=${seed}) ${where}\n${said.join("\n")}\npassed over: ${passed.join("; ") || "none"}\n`,
      );
      return;
    }
    expect.fail(`No drawn place had two more doors: ${passed.join("; ")}`);
  } finally {
    setBookkeeping(true);
  }
}, 900_000);

/**
 * A drawn town of `CALLS_TOWN` people or more: a first-time candidate in a
 * smaller one knows almost no one with money to give.
 */
function callsTown(draw: number): DrawnPlace {
  const purpose = `tap-calls:${draw}`;
  // The world's seed is the same whatever the draw accepts.
  const { seed: worldSeed } = drawPlace(seed, purpose);
  return drawPlace(
    seed,
    purpose,
    (key) => (placePopulation(key, worldSeed) ?? 0) >= CALLS_TOWN,
  );
}

it(`a donor on the phone talks about their gift (seed ${seed})`, async () => {
  setBookkeeping(false);
  try {
    const passed: string[] = [];
    for (let draw = 0; draw < MAX_DRAWS; draw += 1) {
      const place = callsTown(draw);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const filingId = await announced(place, where, passed);
      if (!filingId) continue;
      // Calls are made day after day until someone gives and wants something back.
      let gave: Json[] = [];
      let donors: Json[] = [];
      const tried = new Set<string>();
      for (let days = 0; days < CALL_DAYS && !donors.length; days += 1) {
        if (days) await ask("POST", "/api/advance", { mode: "day" });
        const day = (
          await ask("POST", "/api/campaign/day", {
            filingId,
            kind: "raise-money",
          })
        ).body;
        gave = ((day?.calls ?? []) as Json[]).filter(
          (call) => call.givenMinor > 0,
        );
        donors = ((day?.scene?.people ?? []) as Json[]).filter(
          (row) => row.talkable,
        );
        tried.add(
          day?.error ?? (gave.length ? "no line for their ask" : "no one gave"),
        );
      }
      if (!donors.length) {
        passed.push(`${where}: ${[...tried].join(", ")}`);
        continue;
      }
      const said: string[] = [];
      for (const donor of donors) {
        expect(
          gave.map((call) => call.personId),
          where,
        ).toContain(donor.personId);
        const opened = (
          await ask("POST", "/api/talk/open", { otherId: donor.personId })
        ).body;
        expect(opened?.sceneMomentId, `${where}: ${donor.name}`).toBeTruthy();
        const story = (
          await ask("GET", "/api/story", { momentId: opened.sceneMomentId })
        ).body;
        expect(story.talk.askerId, where).toBe(donor.personId);
        expect(String(story.talk.typeKey), where).toContain("donor-ask");
        // They are on the phone, and the player asked them.
        expect(JSON.stringify(story.narration), where).not.toMatch(
          /in person|across from you|without being asked/,
        );
        said.push(
          `${donor.name}: ${story.narration.map((l: Json) => l.text).join(" ")} / ${story.talk.opening.map((l: Json) => l.text).join(" / ")} / ${story.talk.tree.lines.map((l: Json) => l.text).join(" ")}`,
        );
      }
      process.stdout.write(
        `TAP-CALLS (GOLDEN_PATH_SEED=${seed}) ${where}\n${said.join("\n")}\npassed over: ${passed.join("; ") || "none"}\n`,
      );
      return;
    }
    expect.fail(`No drawn place had a donor: ${passed.join("; ")}`);
  } finally {
    setBookkeeping(true);
  }
}, 900_000);

/** Nobody met on the day can be tapped, unless a gift of theirs came with an ask (`moment`). */
function noSmallTalk(day: Json, where: string): string[] {
  const quiet = ((day?.scene?.people ?? []) as Json[]).filter(
    (row) => row.reason !== "you" && row.reason !== "moment",
  );
  for (const row of quiet)
    expect(row.talkable, `${where}: ${row.name}`).toBe(false);
  return quiet.map((row) => row.name as string);
}

it(`people at a supporter's house party can't be tapped into small talk (seed ${seed})`, async () => {
  setBookkeeping(false);
  try {
    const passed: string[] = [];
    for (let draw = 0; draw < MAX_DRAWS; draw += 1) {
      const place = drawPlace(seed, `tap-event:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const filingId = await announced(place, where, passed);
      if (!filingId) continue;
      const day = (
        await ask("POST", "/api/campaign/day", {
          filingId,
          kind: "donor-meeting",
        })
      ).body;
      const names = noSmallTalk(day, where);
      if (!names.length) {
        passed.push(`${where}: ${day?.error ?? "no one came"}`);
        continue;
      }
      process.stdout.write(
        `TAP-PARTY (GOLDEN_PATH_SEED=${seed}) ${where}: ${names.join(", ")} can't be tapped\npassed over: ${passed.join("; ") || "none"}\n`,
      );
      return;
    }
    expect.fail(`No drawn place had a party: ${passed.join("; ")}`);
  } finally {
    setBookkeeping(true);
  }
}, 900_000);

it(`people at your own event can't be tapped into small talk (seed ${seed})`, async () => {
  setBookkeeping(false);
  try {
    const passed: string[] = [];
    for (let draw = 0; draw < MAX_DRAWS; draw += 1) {
      const place = callsTown(draw);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const filingId = await announced(place, where, passed);
      if (!filingId) continue;
      // An event needs a stand to speak on and the money for a hall, which the calls raise.
      const core = benchWorld().core!;
      const view = () => campaignView(core, core.playerId!).campaigns[0]!;
      await ask("POST", "/api/campaign/platform", {
        filingId,
        question: view().stands[0]!,
        position: "1",
      });
      const hall = () => view().outings.find((o) => o.outing === "event")!;
      for (let days = 0; days < CALL_DAYS && !hall().available; days += 1) {
        await ask("POST", "/api/campaign/day", {
          filingId,
          kind: "raise-money",
        });
        await ask("POST", "/api/advance", { mode: "day" });
      }
      if (!hall().available) {
        passed.push(`${where}: ${JSON.stringify(hall().why)}`);
        continue;
      }
      const day = (
        await ask("POST", "/api/campaign/day", { filingId, kind: "event" })
      ).body;
      const names = noSmallTalk(day, where);
      if (!names.length) {
        passed.push(`${where}: ${day?.error ?? "no one came"}`);
        continue;
      }
      process.stdout.write(
        `TAP-EVENT (GOLDEN_PATH_SEED=${seed}) ${where}: ${names.join(", ")} can't be tapped\npassed over: ${passed.join("; ") || "none"}\n`,
      );
      return;
    }
    expect.fail(`No drawn place had an event: ${passed.join("; ")}`);
  } finally {
    setBookkeeping(true);
  }
}, 900_000);
