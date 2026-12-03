// @vitest-environment node
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { addDaysText } from "../../../src/core2/kernel/dates";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  advanceCore,
  isExplicitlyControlledPersonV1,
} from "../../../src/core2/life";
import {
  PARTY_ASKED_EVENT,
  decisionOf,
  filingWindowOpens,
} from "../../../src/core2/modules/candidacy";
import {
  ELECTIONS_MODULE_ID,
  type ContestRow,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import {
  PARTIES_MODULE_ID,
  partiesHere,
  partyTie,
  type TieRow,
} from "../../../src/core2/modules/parties";
import { leanOf } from "../../../src/core2/modules/legislature";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";

// A party asks someone who leans its way (story pattern A05: "a party member
// or lean to the party"; Story lead, Dec 2, option A on #10703): when its
// members are all asked or none has inroads, the chair asks residents with no
// party whose lean is on its side and who know the chair, and one who says
// yes joins the party as they file under its label. So a new player, who
// opens with no party, can be asked to run. The test draws places and waits
// through the filing windows that open in each until a party has asked a
// leaner; it names every place passed over.
const SEED = process.env.PARTY_LEANER_SEED ?? randomBytes(10).toString("hex");
const DRAWS = 3;
/** The filing windows a place is waited through before it is passed over. */
const WINDOWS = 3;
/**
 * The longest step of the wait, well under the 60 days a declined decision is
 * kept past its race, so an ask's decision is read before it leaves.
 */
const STEP_DAYS = 30;
const minDate = (a: string, b: string): string => (a < b ? a : b);

it(`a party asks a resident who leans its way, who joins on filing (seed ${SEED})`, () => {
  // In play a declined decision leaves the table once its race is past
  // keeping (`dropPastNonRunners`, candidacyDecisionRetentionDays). The wait
  // steps at most STEP_DAYS at a time and stops on the step an ask is written,
  // so every ask's decision is read well inside that window, and one never
  // weighed still shows as missing (Santa Rita, Guam, seed
  // 4ea24146da696cf1f13f: a special election's ask written after that day's
  // weighing).
  setBookkeeping(false);
  const passed: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const seed = draw === 0 ? SEED : `${SEED}:${draw}`;
    const place = drawPlace(seed, "party-leaner");
    const where = `${place.name} (${place.key}), seed ${seed}`;
    const { core } = buildBenchWorld(seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const asks: {
      id: string;
      facts: Record<string, string>;
      /** The asked person's tie and lean the moment the ask was written. */
      tie: TieRow | undefined;
      lean: number;
    }[] = [];
    api.subscribeEvents(
      "party-leaner-test",
      [PARTY_ASKED_EVENT],
      (_, event) => {
        const facts = event.facts as Record<string, string>;
        if (facts.member === "no")
          asks.push({
            id: event.id,
            facts,
            tie: partyTie(api, String(facts.askedId)),
            lean: leanOf(api, String(facts.askedId)),
          });
      },
    );
    const opens = [
      ...new Set(
        (
          api
            .moduleState(ELECTIONS_MODULE_ID)
            .table("contests")
            .rows() as unknown as ContestRow[]
        )
          .map((contest) => filingWindowOpens(api, contest))
          .filter((date) => date > core.date),
      ),
    ]
      .sort()
      .slice(0, WINDOWS);
    for (const date of opens) {
      while (core.date < date && !asks.length)
        advanceCore(core, minDate(addDaysText(core.date, STEP_DAYS), date));
      if (asks.length) break;
    }
    process.stdout.write(
      `party-leaner: ${where}: ${asks.length} leaner asks through ${core.date}\n`,
    );
    if (!asks.length) {
      passed.push(
        `${where}: no party asked a leaner through ${opens.at(-1) ?? core.date}`,
      );
      continue;
    }
    const filings = api.moduleState(ELECTIONS_MODULE_ID).table("filings");
    let joined = 0;
    let playerAsked = 0;
    for (const ask of asks) {
      const said = `${ask.id} at ${where}`;
      const party = partiesHere(api).find(
        (row) => row.id === ask.facts.partyId,
      );
      expect(party, said).toBeDefined();
      // Asked with no party, leaning to the party's side, knowing its chair.
      expect(ask.tie?.partyId ?? null, said).toBeNull();
      expect(Math.sign(ask.lean), said).toBe(party!.side);
      expect(party!.side, said).not.toBe(0);
      const asked = core.people.get(ask.facts.askedId as PersonId)!;
      // With inroads on record: they know the chair, or the two have a tie.
      const chairId = ask.facts.chairId as PersonId;
      expect(
        asked.knownIds.has(chairId) ||
          core.relationships.has(
            asked.id < chairId
              ? `${asked.id}:${chairId}`
              : `${chairId}:${asked.id}`,
          ),
        said,
      ).toBe(true);
      const decision = decisionOf(api, String(ask.facts.contestId), asked.id);
      // The player answers in the scene the ask stages, and the party waits
      // on that answer (`askForCandidates`): no decision is weighed for them.
      if (isExplicitlyControlledPersonV1(core, asked.id)) {
        expect(decision, said).toBeNull();
        playerAsked += 1;
        continue;
      }
      // They weighed the seat with the ask among their reasons.
      expect(decision?.reasons.partyAsked, said).toBeGreaterThan(0);
      // One who filed under the party's label joined it first.
      const filing = (
        filings.query("byContest", [
          String(ask.facts.contestId),
        ]) as unknown as FilingRow[]
      ).find((row) => row.personId === asked.id);
      if (filing?.party?.toLowerCase() === party!.name.toLowerCase()) {
        expect(partyTie(api, asked.id)?.partyId, said).toBe(party!.id);
        joined += 1;
      }
    }
    const members = api
      .moduleState(PARTIES_MODULE_ID)
      .table("ties")
      .rows().length;
    process.stdout.write(
      `party-leaner: ${asks.length} leaner asks (${joined} joined and filed, ${playerAsked} to the player, who answers in the scene) at ${where} among ${members} ties; passed over: ${passed.join("; ") || "none"}\n`,
    );
    return;
  }
  throw new Error(
    `No party asked a leaner in ${DRAWS} places: ${passed.join("; ")}`,
  );
}, 900_000);
