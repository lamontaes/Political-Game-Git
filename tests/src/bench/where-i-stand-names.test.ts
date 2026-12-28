/**
 * Where I stand heads its columns with first names, and two people in one race
 * can share one: those columns say the full name, and the rest keep the first.
 * A real race in a place drawn from all 56, with the player and a rival both
 * given the first name John.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { coreAPI } from "../../../src/core2/state";
import { advanceCore } from "../../../src/core2/life";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  fileCandidacy,
  openContests,
} from "../../../src/core2/modules/elections";
import { lawChain } from "../../../src/core2/modules/laws";
import { campaignView } from "../../../src/bench/campaign";
import { columnNames } from "../../../src/bench/ui/where-i-stand-screen.mjs";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ATTEMPTS = 6;
/** Weeks a place runs until a race with someone else in it takes the player. */
const WEEKS = 40;

type Race = ReturnType<typeof campaignView>["campaigns"][number];

/** A race the player is in with a rival who has a record to rename, or why this place had none. */
function raceWithARival(draw: string) {
  const place = drawPlace(draw, "where-i-stand-names");
  const where = `${place.name}, ${place.state} (${place.key}), seed ${draw}`;
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  const town = lawChain(api).townPlaceId;
  const adults = [...core.people.values()]
    .filter(
      (p) =>
        p.alive &&
        p.placeId === town &&
        Number(core.date.slice(0, 4)) - Number(p.birthDate.slice(0, 4)) >= 35,
    )
    .slice(0, 8);
  let playerId: string | undefined;
  for (let week = 0; week < WEEKS; week += 1) {
    if (!playerId)
      playerId = adults.find((person) =>
        openContests(api).some((contest) => {
          const { status } = fileCandidacy(api, {
            personId: person.id,
            contestId: contest.id,
            platform: [],
          });
          return status === "on-ballot" || status === "petitioning";
        }),
      )?.id;
    // Rivals file in the weeks around the player.
    const rival =
      playerId &&
      campaignView(core, playerId).campaigns[0]?.rivals.find((row) =>
        core.people.has(row.personId),
      );
    if (playerId && rival) return { core, where, playerId, rival };
    advanceCore(core, addDays(makeIsoDate(core.date), 7));
  }
  return where;
}

it("two people in a race who share a first name are headed by their full names, and nobody else is", () => {
  const passedOver: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const found = raceWithARival(`${seed}-${attempt}`);
    if (typeof found === "string") {
      passedOver.push(found);
      continue;
    }
    const { core, where, playerId, rival } = found;
    process.stdout.write(`${where}\n`);
    const player = core.people.get(playerId)!;
    const other = core.people.get(rival.personId)!;
    const names = (race: Race) => columnNames([race.you, ...race.rivals]);
    player.givenName = "John";
    other.givenName = "John";
    const race = campaignView(core, playerId).campaigns[0]!;
    const at = 1 + race.rivals.findIndex((r) => r.personId === other.id);
    const headed = names(race);
    expect(headed[0], where).toBe(race.you.name);
    expect(headed[at], where).toBe(`John ${other.familyName}`);
    // Apart again, both go back to a first name no one else here has.
    player.givenName = "Quillon";
    expect(names(campaignView(core, playerId).campaigns[0]!)[0], where).toBe(
      "Quillon",
    );
    return;
  }
  throw new Error(`No race with a rival in: ${passedOver.join("; ")}`);
}, 900000);
