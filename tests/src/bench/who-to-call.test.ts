// The player picks who to call for money, and only that person is asked.
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { campaignDay, campaignView } from "../../../src/bench/campaign";
import { whoToCall } from "../../../src/bench/who-to-call";
import { buildBenchWorld } from "../../../src/bench/world";
import { PLATFORM_QUESTIONS } from "../../../src/core2/campaign-data";
import { gameStartDate } from "../../../src/core2/game-start";
import { addMonths } from "../../../src/core2/kernel/dates";
import { campaignFor } from "../../../src/core2/modules/campaigns";
import {
  ELECTIONS_MODULE_ID,
  fileCandidacy,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { lawChain } from "../../../src/core2/modules/laws";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";
import { advanceToRaceFiling } from "../../support/gov-test-clock";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";

const runSeed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`who-to-call:${Date.now()}`).digest("hex");

it("calls only the person picked and leaves the list's own place alone", () => {
  const passedOver: string[] = [];
  for (let n = 0; n < 12; n++) {
    const place = drawPlace(runSeed, `who-to-call:${n}`);
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core as CoreState);
    const where = `${place.name}, ${place.state} (${place.key}), run seed ${runSeed}`;
    const yearOut = addMonths(core.date, 12);
    const race = (
      api
        .moduleState(ELECTIONS_MODULE_ID)
        .table("contests")
        .rows() as unknown as ContestRow[]
    )
      .filter(
        (c) =>
          c.level !== "federal" &&
          c.level !== "state" &&
          c.filingDeadline >= core.date &&
          (c.filingOpens ?? core.date) <= yearOut,
      )
      .sort((a, b) => a.filingDeadline.localeCompare(b.filingDeadline))[0];
    if (!race) {
      passedOver.push(`${where}: no local race`);
      continue;
    }
    advanceToRaceFiling(core as CoreState, race);
    const year = Number(core.date.slice(0, 4));
    const candidate = townResidentsByCash(core, api).find(
      (p) =>
        p.alive &&
        p.placeId === lawChain(api).townPlaceId &&
        year - Number(p.birthDate.slice(0, 4)) >= 35 &&
        !townSeats(api).some((s) => s.holder?.personId === p.id),
    );
    if (!candidate) continue;
    core.playerId = candidate.id;
    const filed = fileCandidacy(api, {
      personId: candidate.id,
      contestId: race.id,
      platform: [`${PLATFORM_QUESTIONS[0]}=1`],
    });
    if (filed.status === "refused") {
      passedOver.push(`${where}: filing refused`);
      continue;
    }
    const filingId = filed.filing.id;
    const calls = campaignView(core as CoreState, candidate.id)
      .campaigns.find((c) => c.filing.id === filingId)
      ?.outings.find((o) => o.outing === "calls");
    const { people } = whoToCall(core as CoreState, candidate.id, filingId);
    if (!calls?.available || people.length < 2) {
      passedOver.push(`${where}: nobody to call`);
      continue;
    }
    process.stdout.write(`who-to-call: ${where}\n`);
    // The last on the list, so the walk's own order cannot pick them by chance.
    const picked = people.at(-1)!.personId;
    const cursor = campaignFor(api, filingId).askCursor;
    const taken = campaignDay(core as CoreState, candidate.id, {
      filingId,
      kind: "raise-money",
      oneCall: true,
      minute: 600,
      askPersonId: picked,
    });
    expect(
      taken.calls.map((c) => c.personId),
      where,
    ).toEqual([picked]);
    expect(campaignFor(api, filingId).askCursor, where).toBe(cursor);
    const after = whoToCall(core as CoreState, candidate.id, filingId).people;
    const row = after.find((p) => p.personId === picked);
    // A giver leaves the list; someone who declined stays, marked as asked.
    if (taken.raisedMinor > 0) expect(row, where).toBeUndefined();
    else expect(row?.asked, where).toBe(true);
    return;
  }
  expect.fail(`no place drew a call to make:\n${passedOver.join("\n")}`);
}, 600_000);
