// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { isDemoted } from "../../../src/core2/counted-groups";
import { coreAPI } from "../../../src/core2/state";
import {
  campaignFor,
  reachablePeople,
} from "../../../src/core2/modules/campaigns";
import { filingOf } from "../../../src/core2/modules/elections";
import { announceForOffice, localRaces } from "../../../src/bench/government";
import {
  buildBenchWorld,
  NoPlayerHereError,
  OPENING_WARMUP_DAYS,
} from "../../../src/bench/world";

// Announcing records the way it was made and who heard (owner, Nov 17: "Elections
// records the way and who heard"). One announcement record (`announceCandidacy`)
// carries the way and the people told; a told person knows it, and the campaign's
// ask list reaches them. Drawn places (skill drawn-place-tests); place and seed printed.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

type Race = { contestId: string; title: string; mayAnnounce: boolean };

function opening() {
  setBookkeeping(false);
  const passed: string[] = [];
  for (let draw = 0; draw < 6; draw++) {
    const place = drawPlace(
      draw === 0 ? seed : `${seed}:${draw}`,
      "announce-way",
    );
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    let core;
    try {
      ({ core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
        warmUpDays: OPENING_WARMUP_DAYS,
      }));
    } catch (error) {
      if (!(error instanceof NoPlayerHereError)) throw error;
      passed.push(`${where}: no player can live here`);
      continue;
    }
    const race = (localRaces(core) as unknown as { races: Race[] }).races.find(
      (r) => r.mayAnnounce,
    );
    const told = [...core.people.values()].find(
      (p) =>
        p.id !== core.playerId &&
        !isDemoted(p) &&
        core.knowledgeByPerson.has(p.id),
    );
    if (race && told) return { core, race, told: told.id, where };
    passed.push(`${where}: no race to announce for or nobody to tell`);
  }
  throw new Error(
    `No drawn place could stage an announcement: ${passed.join("; ")}`,
  );
}

describe("announcing records the way and who heard", () => {
  it("keeps the way, tells the people told, and reaches them on the ask list", () => {
    const { core, race, told, where } = opening();
    process.stdout.write(
      `announce-way (GOLDEN_PATH_SEED=${seed}): ${where}, ${race.title}\n`,
    );
    const api = coreAPI(core);
    const playerId = core.playerId!;
    // The public record the announcement emits: facts are strings, so the way is
    // said as written and the people told as a comma list.
    let announced: Record<string, string> | undefined;
    const emit = api.emit.bind(api);
    api.emit = (event) => {
      if (event.kind === "candidate-announced")
        announced = event.facts as Record<string, string>;
      return emit(event);
    };
    const result = announceForOffice(core, playerId, race.contestId, {
      way: "quiet-word",
      toldIds: [told, playerId, "person_nobody_here"],
    }) as { status: string; filing?: { id: string } };
    expect(result.status, where).toBe("announced");
    const filing = filingOf(api, result.filing!.id)!;

    // The record: the way, and who was told (never the candidate, never a stranger).
    expect(filing.announcedWay, where).toBe("quiet-word");
    expect(filing.toldIds, where).toEqual([told]);

    expect(announced?.way, where).toBe("quiet-word");
    expect(announced?.toldIds, where).toBe(told);

    // The person told knows it, with the announcement as their source.
    const fact = api.knows(told, `candidate:${playerId}`);
    expect(fact?.value, where).toBe(race.contestId);
    expect(fact?.access, where).toBe("told");
    expect(fact?.sourceId, where).toContain(filing.id);

    // The campaign's ask list reaches them.
    const campaign = campaignFor(api, filing.id);
    expect(reachablePeople(api, campaign), where).toContain(told);
  }, 900_000);
});
