import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  ballot,
  ELECTIONS_MODULE_ID,
  fileCandidacy,
  type ContestRow,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import { filingClerkFor } from "../../../src/core2/modules/filing-clerk";
import {
  PRESS_MODULE_ID,
  storiesPrinted,
  townOutlet,
} from "../../../src/core2/modules/press";
import { NEWS_MODULE_ID } from "../../../src/core2/modules/news";
import { resultOf } from "../../../src/core2/modules/voting";
import type { WireItem } from "../../../src/core2/press-topics";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";
import { buildBenchWorld } from "../../../src/bench/world";
import { gatherSignatures } from "../../support/campaign-petition-kit";

// A town's paper covers its own race (Dec 22): who is running, the debate, and the result the morning after
// the count. Before, a town's filings lost every issue to laws and gifts, a debate or a result counted as the
// county's news when a candidate held a county job, and a weekly paper told the town who won days late.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 6;
/** The longest a race is waited for. */
const MOST_DAYS = 200;

it(`the town's paper prints who is running, the debate and the result the next morning (seed ${seed})`, () => {
  const passed: string[] = [];
  const was = setBookkeeping(false);
  try {
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "own-race-paper");
      const where = `${place.name} (${place.key}), run seed ${seed} draw ${draw}, world seed ${place.seed}`;
      const world = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const core = world.core as CoreState;
      const api = coreAPI(core);
      const me = core.people.get(core.playerId!)!;
      const race = (
        api
          .moduleState(ELECTIONS_MODULE_ID)
          .table("contests")
          .rows() as unknown as ContestRow[]
      )
        .filter(
          (c) =>
            ["city", "township"].includes(c.level) &&
            c.filingDeadline >= core.date &&
            c.electionDate < addDays(makeIsoDate(core.date), MOST_DAYS),
        )
        .sort((a, b) => a.electionDate.localeCompare(b.electionDate))[0];
      const paper = townOutlet(api);
      if (!race || !paper) {
        passed.push(`${where}: no town race to file for, or no paper`);
        continue;
      }
      if (race.filingOpens && race.filingOpens > core.date)
        advanceCore(core, makeIsoDate(race.filingOpens));
      const clerkId = filingClerkFor(api, race.id)?.personId;
      const filings: FilingRow[] = [];
      for (const person of [
        me,
        ...[...core.people.values()]
          .filter(
            (p) =>
              p.alive &&
              p.placeId === me.placeId &&
              p.id !== me.id &&
              p.id !== clerkId &&
              p.birthDate < "2000-01-01",
          )
          .sort((a, b) => a.id.localeCompare(b.id))
          .slice(0, 40),
      ]) {
        if (filings.length >= 3) break;
        world.director.watch(core, person.id);
        const filed = fileCandidacy(api, {
          personId: person.id,
          contestId: race.id,
          platform: [],
        });
        if (["petitioning", "on-ballot"].includes(filed.status ?? ""))
          filings.push(filed.filing);
      }
      if (filings.length < 2) {
        passed.push(`${where}: fewer than two filers`);
        continue;
      }
      gatherSignatures(core, ...filings.map((f) => f.id));

      // The records the wire carries and the stories the town's paper prints, a day at a time (both are
      // kept only while they are news).
      const wire = new Map<string, WireItem>();
      const printedOn = new Map<string, string>();
      const press = api.moduleState(PRESS_MODULE_ID);
      const morningAfter = addDays(makeIsoDate(race.electionDate), 1);
      while (core.date < morningAfter) {
        advanceCore(core, addDays(makeIsoDate(core.date), 1));
        for (const item of press.table("wire").rows() as unknown as WireItem[])
          if (item.facts?.contestId === race.id) wire.set(item.id, item);
        for (const story of storiesPrinted(api, paper.id))
          if (!printedOn.has(story.wireId))
            printedOn.set(story.wireId, story.date);
      }
      const of = (kind: string) =>
        [...wire.values()].filter((item) => item.kind === kind);
      const standing = filings.map(
        (f) =>
          `${f.personId} ${(api.moduleState(ELECTIONS_MODULE_ID).table("filings").get(f.id) as unknown as FilingRow | undefined)?.status}`,
      );
      if (ballot(api, race.id).length < 2) {
        passed.push(
          `${where}: fewer than two on the ballot: ${standing.join(", ")}`,
        );
        continue;
      }
      for (const item of wire.values())
        expect(item.level, `${where}: ${item.id} is the town's news`).toBe(
          "town",
        );
      const told = of("candidate-filed").filter((item) =>
        printedOn.has(item.id),
      );
      expect(
        told.length,
        `${where}: a story on who is running in ${race.id} (${standing.join(", ")}), among ${of("candidate-filed").length} on the wire`,
      ).toBeGreaterThan(0);
      for (const debate of of("debate"))
        expect(printedOn.has(debate.id), `${where}: ${debate.id}`).toBe(true);
      expect(resultOf(api, race.id), `${where}: ${race.id}`).toBeTruthy();
      // One story a race: an at-large race's may come from any of its seats' records, each naming the race.
      const printed = (
        api.moduleState(NEWS_MODULE_ID).table("stories").rows() as unknown as {
          id: string;
          kind: string;
          date: string;
          facts: Readonly<Record<string, string>>;
        }[]
      ).filter(
        (s) =>
          s.kind === "press.printed" &&
          s.id.startsWith(`printed:${paper.id}`) &&
          (s.facts.sourceRecordId === `election-result:${race.id}` ||
            s.facts.race === race.id),
      );
      expect(
        printed.map((s) => s.date),
        `${where}: the result of ${race.id} the morning after`,
      ).toContain(morningAfter);
      return;
    }
  } finally {
    setBookkeeping(was);
  }
  expect.fail(`seed ${seed}: ${passed.join("; ")}`);
}, 1_700_000);
