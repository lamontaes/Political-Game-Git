import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { contestPositions } from "../../../src/core2/contest-positions";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  CAMPAIGNS_MODULE_ID,
  campaignFor,
  knockDoors,
  type MessageRow,
} from "../../../src/core2/modules/campaigns";
import {
  fileCandidacy,
  openContests,
} from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";

// A world candidate's evening of doors reaches the town's counted residents as
// a count (the one-model rule, CTO Nov 28): when the openers are counted, the
// evening's message row is still kept, with the counted witnesses counted
// beside the named ones, so word of it can travel the way any message's does.
// The test draws places until one whose candidate's doors open to counted
// residents, and names the places it passed over.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ATTEMPTS = 8;

it(`an evening of a world candidate's doors keeps its message with the counted openers counted (seed ${seed})`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(seed, `counted-opener-message:${attempt}`);
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    for (
      let week = 0;
      week < 52 && !openContests(api).some((row) => row.level !== "federal");
      week += 1
    )
      advanceCore(core, addDays(makeIsoDate(core.date), 7));
    const contest = openContests(api).find((row) => row.level !== "federal");
    if (!contest) {
      passedOver.push(`${where} (no open race to file in)`);
      continue;
    }
    const platform = contestPositions(api, contest)
      .slice(0, 2)
      .map((question, i) => `${question}=${i ? -0.6 : 0.6}`);
    const candidate = townResidentsByCash(core, api).find(
      (p) => p.alive && core.date.slice(0, 4) > p.birthDate.slice(0, 4),
    );
    if (!candidate || platform.length === 0) {
      passedOver.push(`${where} (no candidate or no platform question)`);
      continue;
    }
    const filed = fileCandidacy(api, {
      personId: candidate.id,
      contestId: contest.id,
      platform,
    });
    if (filed.status === "refused") {
      passedOver.push(`${where} (the first adult may not file)`);
      continue;
    }
    const before = campaignFor(api, filed.filing.id).countedReached ?? 0;
    knockDoors(api, {
      filingId: filed.filing.id,
      canvasserId: candidate.id,
      hours: 3,
      fillCounted: false,
    });
    const counted =
      (campaignFor(api, filed.filing.id).countedReached ?? 0) - before;
    if (counted <= 0) {
      passedOver.push(`${where} (no counted resident opened a door)`);
      continue;
    }
    const message = (
      api
        .moduleState(CAMPAIGNS_MODULE_ID)
        .table("messages")
        .query("byContest", [contest.id]) as unknown as MessageRow[]
    ).find((row) => row.candidateId === candidate.id);
    expect(message, `${where}: the evening's message row`).toBeDefined();
    expect(message!.countedWitnesses, `${where}: counted witnesses`).toBe(
      counted,
    );
    process.stdout.write(
      `counted-opener-message: ${where}; ${counted} counted openers; passed over ${passedOver.length ? passedOver.join("; ") : "none"}\n`,
    );
    return;
  }
  throw new Error(
    `no drawn place had a counted resident open a world candidate's door (seed ${seed}); passed over ${passedOver.join("; ")}`,
  );
}, 600_000);
