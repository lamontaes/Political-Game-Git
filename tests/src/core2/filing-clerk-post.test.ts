import { spokenOffice } from "../../../src/bench/filing-office-said";
/** The state appointment must name the officer and the agency they head. */
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { coreAPI } from "../../../src/core2/state";
import {
  ELECTIONS_MODULE_ID,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { filingClerkFor } from "../../../src/core2/modules/filing-clerk";

// Pinned: a draw that finds no state counter with an agency head names every place it passed over.
const seed = process.env.GOLDEN_PATH_SEED ?? "fcp-b";

it(
  "the appointed filing clerk is a real person heading the recorded agency",
  { timeout: 900_000 },
  () => {
    setBookkeeping(false);
    const notes: string[] = [];
    for (let draw = 0; draw < 12; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "filing-clerk-post");
      const where = `${place.name} [${place.key}], seed ${seed}:${draw}`;
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      const contests = api
        .moduleState(ELECTIONS_MODULE_ID)
        .table("contests")
        .rows() as unknown as ContestRow[];
      for (const contest of contests) {
        const clerk = filingClerkFor(api, contest.id);
        if (clerk?.basis !== "state-appointment") continue;
        // The agency's head, titled by the agency: the row's title is not a post.
        if (!clerk.heads) {
          notes.push(
            `${where}: ${contest.id} names ${clerk.recordId} with an agency it heads`,
          );
          continue;
        }
        expect(clerk.heads, `${where}: ${clerk.recordId}`).toBe(clerk.title);
        expect(core.people.get(clerk.personId as never)?.alive, where).toBe(
          true,
        );
        expect(spokenOffice(clerk.heads), where).not.toMatch(/[()]/);
        expect(spokenOffice(clerk.heads).trim(), where).not.toBe("");
        expect(filingClerkFor(api, contest.id), where).toEqual(clerk);
        return;
      }
      notes.push(`${where}: no state counter with an agency head`);
    }
    throw new Error(
      `no place filed state races through an agency head: ${notes.join("; ")}`,
    );
  },
);
