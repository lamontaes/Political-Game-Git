import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { enrichCivicInputs } from "../../../src/core2/civic-inputs";
import { initialFocusPeople } from "../../../src/core2/focus";
import {
  addDays,
  ageOnDate,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import { historyEvent } from "../../../src/core2/past";
import { buildPopulation } from "../../../src/core2/population";
import { applyCoreEvent } from "../../../src/core2/state";
import {
  composeJournal,
  type JournalLine,
} from "../../../src/director/journal";
import { createDirector } from "../../../src/director/ledger";
import { JOURNAL_WORDS } from "../../../src/english/journal-words";

// The Journal joined two lines that did not cause each other ("Because of
// that, ..." over a petition check, from a contest both records named). Two
// lines take a causal joiner only when the later line's record names the
// earlier line's record as its cause.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
const PLACES = 2;

/** The words the bank joins a line to its cause with. */
const JOINERS = (JOURNAL_WORDS.memoir?.joinCause ?? []).map((line) =>
  line.text.replace(/\.$/, ","),
);

function play(draw: number) {
  const place = drawPlace(seed, `journal-true-cause:${draw}`);
  const base = enrichCivicInputs(
    buildPopulation({
      seed: place.seed,
      placeKey: place.key,
      startedAt: "2021-01-01",
      minimumPeople: 400,
    }),
  );
  const player = base.people.find(
    (person) =>
      person.tier !== "husk" &&
      ageOnDate(makeIsoDate(person.birthDate), makeIsoDate(base.startedAt)) >=
        30,
  )!;
  const input = { ...base, playerId: player.id };
  const director = createDirector({ watch: [...initialFocusPeople(input)] });
  const core = createLifeCore(input, { modules: [director.module] });
  director.start(core);

  // Three clerk's checks on three days, all of one contest. The second only
  // shares the contest with the first; the third names the second as its
  // cause.
  const check = (id: string, valid: string, more: Record<string, string>) => {
    advanceCore(core, addDays(makeIsoDate(core.date), 1));
    applyCoreEvent(core, {
      id,
      date: core.date,
      kind: "petition-checked",
      personIds: [player.id],
      placeId: core.people.get(player.id)!.placeId,
      publicRecord: true,
      source: { tag: "ESTIMATED", citation: "test", asOf: core.date },
      facts: {
        contestId: "contest:true-cause",
        office: "Council member",
        valid,
        needed: "50",
        ...more,
      },
    });
    advanceCore(core, addDays(makeIsoDate(core.date), 1));
  };
  check("check:first", "78", {});
  check("check:shares", "91", {});
  check("check:caused", "113", { causeRecordId: "check:shares" });

  const lines = composeJournal(core, director, player.id).flatMap(
    (chapter) => chapter.lines,
  );
  return { where: `${place.name} (${place.key}), seed ${seed}`, core, lines };
}

describe("a causal joiner needs a record that names its cause", () => {
  it(`joins the true cause and nothing else (seed ${seed})`, () => {
    expect(JOINERS.length).toBeGreaterThan(0);
    for (let draw = 0; draw < PLACES; draw += 1) {
      const { where, core, lines } = play(draw);
      const told = (id: string) =>
        lines.find((line) => line.sourceRecordIds.includes(id));
      const opensOnJoiner = (line: JournalLine) =>
        JOINERS.some((joiner) => line.text.startsWith(joiner));
      const names = (effect: string, cause: string) =>
        Object.values(historyEvent(core, effect)?.facts ?? {}).includes(cause);

      // Every causal join on the page is one a record names.
      for (const line of lines) {
        if (line.link?.by !== "cause") {
          expect(opensOnJoiner(line), `${where}: ${line.text}`).toBe(false);
          continue;
        }
        const earlier = lines.find((row) => row.id === line.link!.earlierId)!;
        const [cause, effect] = line.link.recordIds;
        expect(
          names(effect!, cause!),
          `${where}: "${earlier.text}" did not cause "${line.text}"`,
        ).toBe(true);
        expect(earlier.sourceRecordIds, where).toContain(cause);
        expect(line.sourceRecordIds, where).toContain(effect);
      }

      // The cases to check, each of which must be on the page.
      const shares = told("check:shares");
      const caused = told("check:caused");
      expect(shares && told("check:first"), `${where}: no case`).toBeTruthy();
      expect(caused, `${where}: no true cause`).toBeTruthy();
      expect(shares!.link?.earlierId, where).toBe(told("check:first")!.id);
      expect(shares!.link?.by, `${where}: ${shares!.text}`).not.toBe("cause");
      expect(opensOnJoiner(shares!), `${where}: ${shares!.text}`).toBe(false);
      expect(caused!.link?.earlierId, where).toBe(shares!.id);
      expect(caused!.link?.by, `${where}: ${caused!.text}`).toBe("cause");
      expect(opensOnJoiner(caused!), `${where}: ${caused!.text}`).toBe(true);
      process.stdout.write(
        `JOURNAL-TRUE-CAUSE ${where}\n  ${shares!.text}\n  ${caused!.text}\n`,
      );
    }
  });
});
