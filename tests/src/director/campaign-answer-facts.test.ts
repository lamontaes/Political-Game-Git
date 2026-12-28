/**
 * A person's answer to the player's campaign ask carries what decided it
 * (CTO, Dec 11, on the owner's Dec 10 words about "Not this time." and
 * "Sorry, I can't."): the race's office, and for each person the one reason
 * the campaign engine weighed for their own yes or no, read from their
 * record (their tie, their job's hours, their views on the platform, the
 * candidate they back instead). Drawn place (drawn-place-tests); a place is
 * passed over, and named, when no filer knows eight people by spring.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  askForEndorsement,
  askToVolunteer,
} from "../../../src/core2/modules/campaigns";
import { ELECTIONS_MODULE_ID } from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { campaignAnswerFacts } from "../../../src/director/campaign-answer";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const REASONS = [
  "reason-family",
  "reason-close",
  "reason-liked",
  "reason-work",
  "reason-cooled",
  "reason-distant",
  "agrees-on",
  "agrees",
  "disagrees-on",
  "disagrees",
  "backs",
  "reason-declines",
];

interface Filing {
  id: string;
  personId: string;
  contestId: string;
  status: string;
}

it(`each of eight people asked carries the race and their own reason, seed ${seed}`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let draw = 0; draw < 8; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "campaign-answer-facts");
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const filings = () =>
      (
        api
          .moduleState(ELECTIONS_MODULE_ID)
          .table("filings")
          .rows() as unknown as Filing[]
      ).filter((f) => f.status !== "withdrawn" && f.status !== "short");
    for (let week = 0; week < 40 && !filings().length; week += 1)
      advanceCore(core, addDays(makeIsoDate(core.date), 7));
    const knownOf = (f: Filing) =>
      [...(core.people.get(f.personId as PersonId)?.knownIds ?? [])]
        .sort()
        .filter((id) => core.people.get(id)?.alive);
    const filing = filings()
      .filter((f) => knownOf(f).length >= 8)
      .sort((a, b) => a.id.localeCompare(b.id))[0];
    if (!filing) {
      tried.push(`${place.name} (${place.key}): no filer who knows eight`);
      continue;
    }
    const playerId = filing.personId as PersonId;
    for (const [n, id] of knownOf(filing).slice(0, 8).entries()) {
      const ask = n % 2 === 0 ? "volunteer" : "endorse";
      const yes =
        ask === "volunteer"
          ? askToVolunteer(api, filing.id, id)
          : askForEndorsement(api, filing.id, id);
      const facts = campaignAnswerFacts(core, {
        speakerId: id as PersonId,
        playerId,
        ask,
        yes,
        filingId: filing.id,
      });
      const where = `${place.name}, seed ${place.seed}, ${id} (${ask}, ${yes ? "yes" : "no"})`;
      expect(facts.office?.text, where).toBeTruthy();
      const reasons = REASONS.filter((key) => facts[key]);
      expect(reasons.length, `${where}: ${Object.keys(facts).join(", ")}`).toBe(
        1,
      );
      for (const key of reasons)
        expect(facts[key]!.sourceRecordIds.length, where).toBeGreaterThan(0);
    }
    return;
  }
  throw new Error(
    `no drawn place had a filer who knows eight (seed ${seed}): ${tried.join("; ")}`,
  );
}, 1_200_000);
