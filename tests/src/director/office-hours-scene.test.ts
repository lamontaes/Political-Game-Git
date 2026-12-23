/**
 * Someone comes to an official's office for work and the whole scene plays: it
 * opens on the situation's own paragraph (the bank holds no narrator line for
 * it), every reply is met by a line, and a scene the official has just been
 * told is not told again word for word by the next person. The place is drawn;
 * set OFFICE_HOURS_SEED to replay.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import caseRules from "../../../src/core2/data/constituent-cases/problem-questions.json";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import type { ModuleRow } from "../../../src/core2/module-data";
import { CASES_MODULE_ID } from "../../../src/core2/modules/constituent-cases";
import { applyCoreEvent, coreAPI } from "../../../src/core2/state";
import { caseFacts } from "../../../src/director/constituent-help-facts";
import arcVariants from "../../../src/director/data/arc-variants.json";
import { purposeScene } from "../../../src/director/purpose-scene";
import { composeScene } from "../../../src/director/scene";

const base = process.env.OFFICE_HOURS_SEED ?? randomBytes(8).toString("hex");
/** Places drawn and days run before the test says it found no case. */
const DRAWS = 4;
const DAYS = 32;

it("every condition on the kind of case names a kind the case engine opens", () => {
  const kinds = Object.keys(caseRules.problems);
  for (const [name, row] of Object.entries(
    arcVariants.families["constituent-help"].variants as Record<
      string,
      {
        onlyFor?: { fact: string; is: string };
        forCause?: { fact: string; is: string };
      }
    >,
  ))
    for (const condition of [row.onlyFor, row.forCause])
      // `sick` waits for a care case: SG-STORY-constituent-help-rent-and-care-have-no-case.
      if (condition?.fact === "problem" && name !== "sick")
        expect(kinds, `${name}: ${condition.is}`).toContain(condition.is);
});

/** A drawn town's first job seeker at an official's door, the official played. */
function firstJobSeeker() {
  for (let draw = 0; draw < DRAWS; draw++) {
    const place = drawPlace(`${base}:${draw}`, "office-hours");
    const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const passed = new Set(core.durableLog.keys());
    for (let day = 0; day < DAYS; day++) {
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
      for (const record of core.durableLog.values()) {
        if (passed.has(record.id)) continue;
        passed.add(record.id);
        if (
          record.kind !== "office.approached" ||
          record.facts?.problem !== "looking-for-work"
        )
          continue;
        const me = record.facts.officialId! as typeof core.playerId & string;
        core.playerId = me;
        director.watch(core, me);
        const entry = director.ledger.people
          .get(me)
          ?.schedule.find(
            (row) =>
              row.momentId.includes(record.id) &&
              row.bindings.some((b) => b.typeKey === "office-hours"),
          );
        if (entry)
          return {
            core,
            director,
            me,
            entry,
            record,
            where: `${place.name}, ${place.state} (${place.key}), seed ${base}:${draw}`,
          };
      }
    }
  }
  throw new Error(`no job seeker at an office in ${DRAWS} draws, seed ${base}`);
}

it("someone out of work comes to the office and the scene plays", () => {
  const was = setBookkeeping(false);
  try {
    const { core, director, me, entry, record, where } = firstJobSeeker();
    process.stdout.write(`OFFICE HOURS ${where}\n`);
    const play = () =>
      purposeScene(core, director, me, entry, { typeKey: "office-hours" });
    const result = play();
    expect(
      result?.kind,
      `${where}: ${result?.kind === "skipped" ? result.reason : ""}`,
    ).toBe("composed");
    if (result?.kind !== "composed") return;
    const { scene } = result;
    expect(scene.variant?.variant, where).toBe("gary");

    // It never opens blank, and nobody tells the official they came in to see
    // the person who came to them.
    const opening = [
      ...scene.talk.narration,
      ...(composeScene(core, director, me, entry)?.narration ?? []),
    ].map((line) => line.text);
    expect(opening.length, where).toBeGreaterThan(0);
    for (const line of opening)
      expect(line, where).not.toMatch(
        /You've come in|is ready for you|you head to|you walk into/,
      );

    // Two replies are met by two different lines.
    const answers = scene.talk.tree.replies.map((reply) =>
      (reply.next?.lines ?? []).map((line) => line.text).join(" "),
    );
    expect(answers.length, where).toBeGreaterThan(1);
    for (const answer of answers) expect(answer, where).not.toBe("");
    expect(new Set(answers).size, where).toBe(answers.length);

    // Told the same scene by somebody else, the official does not hear it again.
    applyCoreEvent(core, {
      id: "scene.reply:told-by-another",
      date: core.date,
      kind: "scene.reply",
      personIds: [
        me,
        [...core.people.keys()].find(
          (id) => id !== me && id !== scene.askerId,
        )!,
      ],
      placeId: core.people.get(me)!.placeId,
      facts: {
        typeKey: "office-hours",
        causeId: "another-visit",
        variant: "gary",
      },
      source: {
        tag: "ESTIMATE",
        citation: "Test: the same scene, told the player by somebody else.",
        asOf: core.date,
      },
    });
    const again = play();
    expect(
      again?.kind === "composed" ? again.scene.variant?.variant : again?.kind,
      where,
    ).not.toBe("gary");

    // A relative of someone in jail is not taken for a person out of work.
    const cases = coreAPI(core).moduleState(CASES_MODULE_ID).table("cases");
    const row = cases.get(record.facts!.caseId!)!;
    const cause = { id: record.id, date: record.date, facts: record.facts! };
    const relative = [...core.people.keys()].find((id) => id !== me)!;
    cases.put({
      ...row,
      problem: "family-in-custody",
      facts: { relativeId: relative },
    } as unknown as ModuleRow);
    const facts = caseFacts(core, scene.askerId, cause);
    expect(facts["problem-custody"], where).toBeDefined();
    expect(facts.relative, where).toBeDefined();
    for (const key of ["problem-work", "since", "employer", "money-left"])
      expect(facts[key], `${where}: ${key}`).toBeUndefined();
  } finally {
    setBookkeeping(was);
  }
}, 600_000);
