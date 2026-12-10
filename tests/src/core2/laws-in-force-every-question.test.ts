/**
 * One reader returns every law in force (pool item
 * laws-in-force-every-question), in a world from buildBenchWorld in a place
 * drawn from all 56 on a seed nobody chose (GOLDEN_PATH_SEED pins one). At
 * the opening, `lawHere` returns each policy question the state or the nation
 * answers, at its level, by the starting row's record id and citation, and
 * the Issues screen's records (`governmentView`) carry the same rows. Then the
 * test passes one law through the game's enacting call on a question a
 * starting row answers, and the world plays until a law passed in play
 * replaces a starting row, at its own
 * level of the town's chain or as the town's law in force: from that day the
 * reader and Issues return the new row, and the day before they returned the
 * starting row. Every law passed on a question that takes effect on the way
 * is checked at its level the same way.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { governmentView } from "../../../src/bench/government";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import type { LawRowInput } from "../../../src/core2/laws-starting";
import { advanceCore } from "../../../src/core2/life";
import {
  enactLaw,
  LAWS_MODULE_ID,
  lawChain,
  lawHere,
} from "../../../src/core2/modules/laws";
import { POLICY_QUESTIONS } from "../../../src/core2/policy-answers";
import { coreAPI } from "../../../src/core2/state";
import { centuryLaw } from "../../../src/core2/electorate-century";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const FEDERAL_QUESTIONS = "us-federal-positions:";
/** How long the world plays for a law passed in play to replace a starting row. */
const MOST_DAYS = 400;

it("every policy question's law in force is read at each level by record id, by the reader and Issues, and a law passed in play replaces its level's row the day it takes effect", () => {
  setBookkeeping(false);
  const place = drawPlace(seed, "laws-in-force-every-question");
  const where = `${place.name} (${place.key}), run seed ${seed}, world seed ${place.seed}`;
  const { core, residents } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  const chain = lawChain(api);
  const laws = api.moduleState(LAWS_MODULE_ID).table("laws");
  const personId = residents[0]!.id;
  const today = () => makeIsoDate(core.date);

  // The opening: one row per question the state or the nation answers.
  const here = new Map(lawHere(api).map((answer) => [answer.series, answer]));
  const issues = new Map(
    governmentView(core, personId).law.map((law) => [law.series, law]),
  );
  let answered = 0;
  for (const question of Object.keys(POLICY_QUESTIONS)) {
    const federal = question.startsWith(FEDERAL_QUESTIONS);
    const level = federal ? "federal" : "state";
    const jurisdiction = chain.levels.find(
      (l) => l.level === level,
    )?.jurisdiction;
    // The answer the world opened with: the law its own century left the place, or
    // none where the century does not decide the question there.
    const century = jurisdiction
      ? centuryLaw(place.seed, jurisdiction, question)
      : undefined;
    if (century === undefined) continue;
    const answer = century?.value === 1 ? "yes" : "no";
    answered += 1;
    const row = here.get(question)?.levels.find((l) => l.level === level)?.row;
    const startingId = `law:${jurisdiction}:${level}:${question}:general:starting`;
    const starting = laws.get(startingId) as LawRowInput | undefined;
    expect(starting, `${where}: ${startingId}`).toBeDefined();
    expect(starting!.value, `${where}: ${question}`).toBe(
      answer === "yes" ? 1 : 0,
    );
    expect(laws.get(row!.id), `${where}: ${row!.id}`).toBeDefined();
    // The law in force is the century's starting row, unless the played state's
    // last sitting before day one passed a law on the question in its place.
    if (row!.id !== startingId) {
      expect(jurisdiction, `${where}: ${row!.id}`).toBe(chain.stateKey);
      expect(row!.terms?.enactedBy, `${where}: ${row!.id}`).toBeDefined();
      expect(row!.effectiveDate <= today(), `${where}: ${row!.id}`).toBe(true);
    }
    expect(String(row!.source).length, `${where}: ${row!.id}`).toBeGreaterThan(
      0,
    );
    const shown = issues
      .get(question)
      ?.levels.find((l) => l.level === level)?.row;
    expect(shown?.id, `${where}: Issues, ${question}`).toBe(row!.id);
    expect(issues.get(question)?.yesNo, `${where}: ${question}`).toBe(true);
  }
  expect(answered, `${where}: questions answered`).toBeGreaterThan(0);
  console.log(
    `${where}: ${answered} of ${Object.keys(POLICY_QUESTIONS).length} questions answered at the opening; e.g. ${
      [...here.values()]
        .find((a) => issues.get(a.series)?.yesNo)
        ?.levels.find((l) => l.row)?.row?.id
    }`,
  );

  // Play until a law passed in play replaces a starting row, at its own level
  // or as the town's law in force (a city's law in place of the state's),
  // checking every law passed on a question that takes effect on the way.
  const chained = new Set(chain.levels.map((l) => l.jurisdiction));
  const start = today();
  // The world's own century leaves which questions its bodies change in the
  // first year to the world, so the test passes one law itself, through the
  // game's enacting call, on a question a starting row answers at its level:
  // the opposite answer, taking effect two weeks in. Laws the world's bodies
  // pass on the way are checked the same way.
  const opening = [...here.values()]
    .flatMap((answer) => answer.levels.map((l) => l.row))
    .find(
      (row): row is LawRowInput =>
        row != null &&
        row.id.endsWith(":starting") &&
        chained.has(row.jurisdiction) &&
        issues.get(row.series)?.yesNo === true,
    );
  expect(opening, `${where}: a starting row to replace`).toBeDefined();
  const measureId = "test:laws-in-force-every-question";
  enactLaw(api, {
    jurisdiction: opening!.jurisdiction,
    level: opening!.level,
    series: opening!.series,
    value: opening!.value === 1 ? 0 : 1,
    effectiveDate: addDays(start, 14),
    measureId,
    citation: "Controlled law case in a generated opening.",
    terms: { enactedBy: measureId },
  });
  const checked: string[] = [];
  const passed = (): LawRowInput[] =>
    ([...laws.rows()] as unknown as LawRowInput[])
      .filter(
        (row) =>
          row.terms?.enactedBy !== undefined &&
          row.series in POLICY_QUESTIONS &&
          chained.has(row.jurisdiction) &&
          row.effectiveDate > start &&
          row.effectiveDate <= today() &&
          !checked.includes(row.id),
      )
      .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
  const answerOn = (row: LawRowInput, date: string) =>
    lawHere(api, date, [row.series])[0];
  const atLevel = (row: LawRowInput, date: string) =>
    answerOn(row, date)?.levels.find(
      (l) => l.level === row.level && l.jurisdiction === row.jurisdiction,
    )?.row;
  let replaced:
    { row: LawRowInput; before: LawRowInput; how: string } | undefined;
  for (;;) {
    for (const row of passed()) {
      checked.push(row.id);
      // The level's law on its effective day is a law passed in play that
      // day (this one, or a later provision of the same day), and it was not
      // the day before.
      const dayBefore = addDays(row.effectiveDate, -1);
      const on = atLevel(row, row.effectiveDate);
      const before = atLevel(row, dayBefore);
      expect(on?.terms?.enactedBy, `${where}: ${row.id}`).toBeDefined();
      expect(on?.effectiveDate, `${where}: ${row.id}`).toBe(row.effectiveDate);
      expect(before?.id, `${where}: the day before ${row.id}`).not.toBe(on?.id);
      if (replaced || on?.id !== row.id) continue;
      const governedBefore = answerOn(row, dayBefore)?.governing;
      if (before?.id.endsWith(":starting"))
        replaced = { row, before, how: `at the ${row.level} level` };
      else if (
        governedBefore?.id.endsWith(":starting") &&
        answerOn(row, row.effectiveDate)?.governing?.id === row.id
      )
        replaced = {
          row,
          before: governedBefore,
          how: `as the town's law in force, the ${row.level}'s in place of the ${governedBefore.level}'s`,
        };
    }
    if (replaced || today() >= addDays(start, MOST_DAYS)) break;
    advanceCore(core, addDays(today(), 7));
  }
  expect(
    replaced,
    `${where}: no law passed in play replaced a starting row in ${MOST_DAYS} days (${checked.length} passed on a question)`,
  ).toBeDefined();
  const { row, before, how } = replaced!;
  // Issues reads the row in force today: the new one, unless a later law replaced it.
  const now = atLevel(row, today());
  const shown = governmentView(core, personId)
    .law.find((law) => law.series === row.series)
    ?.levels.find(
      (l) => l.level === row.level && l.jurisdiction === row.jurisdiction,
    )?.row;
  expect(shown?.id, `${where}: Issues, ${row.series}`).toBe(now?.id);
  console.log(
    `${where}: ${checked.length} laws passed in play on a question took effect by ${today()}, each read at its level from its effective day (first: ${checked.slice(0, 3).join(", ")}). ${row.id} (${row.terms?.enactedBy}, value ${row.value}) replaced ${before.id} on ${row.effectiveDate} ${how}; Issues on ${today()} reads ${shown?.id}`,
  );
}, 1_200_000);
