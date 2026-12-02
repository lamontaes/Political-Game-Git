/**
 * An at-large race's standing names everyone standing in it (Dec 1 sitting, S15 and S39: the
 * board named one rival while others had announced for the group's other seats). In a played
 * world, once candidates have filed for a body's at-large seats, the standing read for any one
 * of its contests holds every candidate of the whole group (`atLargeGroup`), not only those who
 * filed for that seat. Drawn places (skill drawn-place-tests); one without such a race with
 * filers is passed over by name. Set GOLDEN_PATH_SEED to reproduce a run.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { contestStanding } from "../../../src/core2/campaign-day";
import {
  atLargeGroup,
  ELECTIONS_MODULE_ID,
  type ContestRow,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import { campaigning } from "../../../src/core2/elections-reads";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 8;

it(`an at-large race's standing names every candidate of the group (seed ${seed})`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "at-large-standing");
    const where = `${place.name} (${place.key}), run seed ${seed} draw ${draw}, world seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const elections = api.moduleState(ELECTIONS_MODULE_ID);
    const contests = elections
      .table("contests")
      .rows() as unknown as ContestRow[];
    const group = contests
      .filter((c) => ["city", "township", "county"].includes(c.level))
      .sort((a, b) => a.electionDate.localeCompare(b.electionDate))
      .map((c) => atLargeGroup(api, c))
      .find(
        (g) =>
          g.length > 1 &&
          addDays(makeIsoDate(g[0]!.filingDeadline), 1) >= core.date,
      );
    if (!group) {
      tried.push(
        `${where}: no local at-large race of two seats with its filing still ahead`,
      );
      continue;
    }
    // The day after the group's filing closes, whoever stands has filed.
    const closed = addDays(makeIsoDate(group[0]!.filingDeadline), 1);
    if (closed > core.date) advanceCore(core, closed);
    const standing = (id: string) =>
      new Set(contestStanding(api, id, "nobody").map((who) => who.candidateId));
    const filers = (id: string) =>
      (
        elections
          .table("filings")
          .query("byContest", [id]) as unknown as FilingRow[]
      )
        .filter(campaigning)
        .map((f) => f.personId);
    const everyone = new Set(group.flatMap((c) => filers(c.id)));
    if (everyone.size < 2) {
      tried.push(`${where}: ${group[0]!.id} has fewer than two candidates`);
      continue;
    }
    for (const c of group)
      expect([...standing(c.id)].sort(), `${where}: ${c.id}`).toEqual(
        [...everyone].sort(),
      );
    // The seat's own filers alone were fewer, so the group's read is what names the rest.
    return;
  }
  expect.fail(`seed ${seed}: ${tried.join("; ")}`);
}, 900_000);
