// @vitest-environment node
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import {
  GROUP_ASKED_EVENT,
  decisionOf,
  filingWindowOpens,
} from "../../../src/core2/modules/candidacy";
import {
  ELECTIONS_MODULE_ID,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import {
  groupStance,
  interestGroupOf,
} from "../../../src/core2/modules/interest-groups";
import { votesCast } from "../../../src/core2/modules/record";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";

// Someone put your name in (story pattern A09; CTO, Dec 2 04:52): a residents'
// group whose way a seat's holder voted against asks one of its members to
// run, and the member weighs the seat with the ask among their reasons. The
// test draws places and waits through the filing windows that open in each,
// until a group has asked; it names every place passed over.
const SEED = process.env.GROUP_ASK_SEED ?? randomBytes(10).toString("hex");
const DRAWS = 4;
/** The filing windows a place is waited through before it is passed over. */
const WINDOWS = 6;

it(`a group asks a member to run against a holder who voted against it (seed ${SEED})`, () => {
  setBookkeeping(false);
  const passed: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const seed = draw === 0 ? SEED : `${SEED}:${draw}`;
    const place = drawPlace(seed, "group-ask");
    const where = `${place.name} (${place.key}), seed ${seed}`;
    const { core } = buildBenchWorld(seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const asks: { id: string; facts: Record<string, string> }[] = [];
    api.subscribeEvents("group-ask-test", [GROUP_ASKED_EVENT], (_, event) =>
      asks.push({
        id: event.id,
        facts: event.facts as Record<string, string>,
      }),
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
      advanceCore(core, date);
      if (asks.length) break;
    }
    if (!asks.length) {
      passed.push(
        `${where}: no group asked through ${opens.at(-1) ?? core.date}`,
      );
      continue;
    }
    for (const ask of asks) {
      const said = `${ask.id} at ${where}`;
      const group = interestGroupOf(api, ask.facts.groupId!);
      // The one asked is the group's member, and the speaker asked them.
      expect(group?.memberPersonIds, said).toContain(ask.facts.askedId);
      expect(group?.lobbyistId, said).toBe(ask.facts.organizerId);
      // The holder voted against the group's way on its own question.
      const stand = groupStance(group!).find(
        (row) => row.question === ask.facts.question,
      );
      expect(stand, said).toBeDefined();
      expect(
        votesCast(core as CoreState, ask.facts.holderId as PersonId).some(
          (vote) =>
            vote.stance.question === ask.facts.question &&
            Math.sign(vote.stance.position) === -Math.sign(stand!.position),
        ),
        said,
      ).toBe(true);
      // The member weighed the seat with the ask among their reasons.
      const decision = decisionOf(
        api,
        ask.facts.contestId!,
        ask.facts.askedId as PersonId,
      );
      expect(decision?.reasons.groupAsked, said).toBeGreaterThan(0);
      expect(decision?.sourceIds, said).toContain(ask.id);
    }
    process.stdout.write(
      `group-ask: ${asks.length} asks at ${where}; passed over: ${passed.join("; ") || "none"}\n`,
    );
    return;
  }
  throw new Error(`No group asked in ${DRAWS} places: ${passed.join("; ")}`);
}, 900_000);
