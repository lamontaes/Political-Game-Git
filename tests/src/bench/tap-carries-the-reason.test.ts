import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { type DrawnPlace, drawPlace } from "../../../scripts/core2-year/place";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { placePopulation } from "../../../src/core2/gov-rules/place-population";
import { setBookkeeping } from "../../../src/core2/bookkeeping";

// A tap on someone opens the scene that is the reason you are there (Dec 21): a donor just called talks
// about their gift, and the people at a house party, whose evening has no scene of its own, can't be
// tapped into small talk. Before, the tap opened a talk about nothing ("Working these days?"). The doors
// are in doors-some-days.test.ts.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const CALL_DAYS = 4;
const CALLS_TOWN = 10_000;
/** A city past this takes minutes to build, and has no kind of donor the smaller ones lack. */
const CALLS_CITY = 100_000;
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

/**
 * A drawn town of `CALLS_TOWN` to `CALLS_CITY` people: a first-time candidate in a
 * smaller one knows almost no one with money to give.
 */
function callsTown(draw: number): DrawnPlace {
  const purpose = `tap-calls:${draw}`;
  // The world's seed is the same whatever the draw accepts.
  const { seed: worldSeed } = drawPlace(seed, purpose);
  return drawPlace(seed, purpose, (key) => {
    const people = placePopulation(key, worldSeed) ?? 0;
    return people >= CALLS_TOWN && people < CALLS_CITY;
  });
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
      const standing = (await ask("GET", "/api/scene")).body;
      const room = [standing.place, standing.backdrop.file];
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
        // The room the player is standing in stays.
        expect([story.place, story.backdrop.file], where).toEqual(room);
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

it(`a gift from a house party is not talked about as a call that evening (seed ${seed})`, async () => {
  setBookkeeping(false);
  try {
    const passed: string[] = [];
    for (let draw = 0; draw < MAX_DRAWS; draw += 1) {
      const place = callsTown(draw);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const filingId = await announced(place, where, passed);
      if (!filingId) continue;
      const campaignDay = async (kind: string) =>
        (await ask("POST", "/api/campaign/day", { filingId, kind })).body;
      const party = await campaignDay("donor-meeting");
      const handed = ((party?.calls ?? []) as Json[]).filter(
        (row) => row.givenMinor > 0,
      );
      if (!handed.length) {
        passed.push(`${where}: ${party?.error ?? "no one gave at a party"}`);
        continue;
      }
      const evening = await campaignDay("raise-money");
      expect(evening?.error, where).toBeUndefined();
      const called = (evening.calls as Json[]).filter(
        (row) => row.givenMinor > 0,
      );
      const { core, director } = benchWorld();
      const book = director!.ledger.people.get(core!.playerId!)!;
      // Every scene set on the phone is about the gift that call brought in.
      const phoned = book.schedule.flatMap((entry) =>
        entry.bindings.some(
          (row) => row.typeKey === "donor-ask" && row.setting.kind === "phone",
        )
          ? [
              core!.durableLog.get(
                book.momentsById.get(entry.momentId)!.causeId,
              )!.facts!,
            ]
          : [],
      );
      for (const gift of phoned)
        expect(
          called.map((row) => [row.personId, String(row.givenMinor)]),
          `${where}: ${JSON.stringify(gift)}`,
        ).toContainEqual([gift.donorId, gift.amountMinor]);
      process.stdout.write(
        `TAP-PARTY-THEN-CALLS (GOLDEN_PATH_SEED=${seed}) ${where}: ${handed.length} gave at the party, ${called.length} by phone, ${phoned.length} scenes on the phone\npassed over: ${passed.join("; ") || "none"}\n`,
      );
      return;
    }
    expect.fail(`No drawn place had party gifts: ${passed.join("; ")}`);
  } finally {
    setBookkeeping(true);
  }
}, 900_000);
