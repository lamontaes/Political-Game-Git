import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { PLATFORM_QUESTIONS } from "../../../src/core2/campaign-data";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  addDays,
  ageOnDate,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  CAMPAIGNS_MODULE_ID,
  type CampaignRow,
} from "../../../src/core2/modules/campaigns";
import {
  fileCandidacy,
  openContests,
} from "../../../src/core2/modules/elections";
import { townSeats } from "../../../src/core2/modules/offices";
import { PARTIES_MODULE_ID } from "../../../src/core2/modules/parties";
import { corePlaceByKey } from "../../../src/core2/place-lookup";
import { coreAPI } from "../../../src/core2/state";
import type { ModuleRow } from "../../../src/core2/module-data";
import type { PersonId } from "../../../src/core2/types";
import { civicFill } from "../../../src/director/civic-roles";
import { drawPlace } from "../../../scripts/core2-year/place";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";

/**
 * After a lost race the call comes from the campaign's supporters; with none on record, from an adult in the
 * household; with none of those, from the chair of the party the candidate ran with (CTO, Nov 28, on #10377: people
 * on record, never an invented one). Households with no adult and no supporter are rare in a drawn place, so the
 * case is constructed directly (CTO, Nov 29: a case no draw can stage is built, as Lawmaking does): one lost race in
 * a drawn place is played, then the household, the campaign's volunteers and staff are taken away, a party is put on
 * the filing and the candidate's tie, and the casting is read. The place and seed are named in every message.
 */
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ATTEMPTS = 6;

it(`a loser with no household and no supporters is called by the chair of the party they ran with (seed ${seed})`, () => {
  setBookkeeping(false);
  const passed: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(
      attempt ? `${seed}:${attempt}` : seed,
      "after-loss-chair",
    );
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    let built;
    try {
      built = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
    } catch (error) {
      if (error instanceof NoPlayerHereError) {
        passed.push(`${where}: no player can live here`);
        continue;
      }
      throw error;
    }
    const { core, director } = built;
    const api = coreAPI(core);
    const local = () =>
      openContests(api).filter(
        (c) => c.level !== "federal" && c.level !== "state" && !c.special,
      );
    for (let w = 0; w < 52 && !local().length; w += 1)
      advanceCore(core, addDays(makeIsoDate(core.date), 7));
    const start = makeIsoDate(core.date);
    const town = corePlaceByKey(place.key)?.context.jurisdiction.id;
    let filer: PersonId | undefined;
    let filingId = "";
    let contestId = "";
    let electionDate = "";
    for (const row of townResidentsByCash(core, api)
      .filter(
        (r) =>
          r.placeId === town &&
          r.tier !== "husk" &&
          ageOnDate(makeIsoDate(r.birthDate), start) >= 35 &&
          !townSeats(api).some((s) => s.holder?.personId === r.id),
      )
      .slice(0, 40)) {
      for (const c of local()) {
        const f = fileCandidacy(api, {
          personId: row.id,
          contestId: c.id,
          platform: [`${PLATFORM_QUESTIONS[0]}=1`],
        });
        if (f.status === "refused" || f.filing.status !== "on-ballot") continue;
        filer = row.id;
        filingId = f.filing.id;
        contestId = c.id;
        electionDate = c.electionDate;
        break;
      }
      if (filer) break;
    }
    if (!filer) {
      passed.push(`${where}: no local seat puts a filer on the ballot`);
      continue;
    }
    core.playerId = filer;
    core.focusPersonIds.add(filer);
    director.watch(core, filer);
    advanceCore(core, addDays(makeIsoDate(electionDate), 2));
    const book = director.ledger.people.get(filer)!;
    const entry = book.schedule.find(
      (e) =>
        book.momentsById.get(e.momentId)?.label ===
        "cause:event:election-result",
    );
    const moment = entry && book.momentsById.get(entry.momentId);
    const result = moment && core.durableLog.get(moment.causeId);
    if (!moment || !result || result.facts?.winnerId === filer) {
      passed.push(`${where}: the filer did not lose`);
      continue;
    }
    // Take away the household and the campaign's supporters; with no one on record the casting finds no one.
    const household = core.households.get(core.people.get(filer)!.householdId)!;
    core.households.set(household.id, {
      ...household,
      memberIds: household.memberIds.filter((id) => id === filer),
    } as typeof household);
    const campaigns = api.moduleState(CAMPAIGNS_MODULE_ID).table("campaigns");
    const campaign = campaigns.get(filingId) as unknown as
      CampaignRow | undefined;
    if (campaign)
      campaigns.put({
        ...campaign,
        volunteerIds: [],
        staffIds: [],
      } as unknown as ModuleRow);
    expect(
      civicFill("supporters", core, moment, new Set()),
      `${where}: with no household, no supporter and no party there is no caller`,
    ).toEqual([]);
    // A party on the filing and on the candidate's tie, led by someone alive who is not the filer.
    const chair = [...core.people.values()].find(
      (p) => p.alive && p.id !== filer && p.tier !== "husk",
    )!;
    const parties = api.moduleState(PARTIES_MODULE_ID);
    parties.table("parties").put({
      id: "party:after-loss-test",
      name: "Civic Party",
      stateKey: "test",
      organizationId: "none",
      share: 0,
      side: 0,
      nominationMethod: null,
      voterAccess: null,
      leaderId: chair.id,
      source: "constructed by the test",
    } as unknown as ModuleRow);
    parties.table("ties").put({
      id: filer,
      personId: filer,
      tie: "party",
      partyId: "party:after-loss-test",
      since: core.date,
      lean: 0,
      reason: "constructed by the test",
    } as unknown as ModuleRow);
    const filings = api.moduleState("core2-elections-v1").table("filings");
    filings.put({
      ...(filings.get(filingId) as object),
      party: "Civic",
    } as unknown as ModuleRow);
    expect(
      civicFill("supporters", core, moment, new Set()),
      `${where}: ${contestId} lost by ${filer}; the chair of the party they ran with calls`,
    ).toEqual([chair.id]);
    process.stdout.write(
      `after-loss-chair: ${where}; passed over ${passed.join("; ") || "none"}; ${filer} lost ${contestId}, the caller is the party's chair ${chair.id}\n`,
    );
    return;
  }
  throw new Error(`No drawn place staged a lost race: ${passed.join("; ")}`);
}, 1_800_000);
