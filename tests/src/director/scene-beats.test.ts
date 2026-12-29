import { expect, it } from "vitest";
import { applyCoreEvent } from "../../../src/core2/state";
import { relationFacts } from "../../../src/director/relation-facts";
import {
  addDays,
  ageOnDate,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { enrichCivicInputs } from "../../../src/core2/civic-inputs";
import { initialFocusPeople } from "../../../src/core2/focus";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import { buildPopulation } from "../../../src/core2/population";
import { createDirector } from "../../../src/director/ledger";
import { SITUATION_LIBRARY } from "../../../src/director/scheduling";
it("the next scene between the two reads what the last beat left, by its reply record", () => {
  const seed = process.env.GOLDEN_PATH_SEED ?? "scene-talk-test";
  const base = enrichCivicInputs(
    buildPopulation({
      seed,
      ...(process.env.GOLDEN_PATH_SEED
        ? { placeKey: process.env.GOLDEN_PATH_PLACE_KEY }
        : {}),
      startedAt: "2021-01-01",
      minimumPeople: 300,
    }),
  );
  const age = (birth: string) =>
    ageOnDate(makeIsoDate(birth), makeIsoDate(base.startedAt));
  const adults = base.people.filter(
    (person) => person.tier !== "husk" && age(person.birthDate) >= 25,
  );
  const player = adults[0]!;
  const input = { ...base, playerId: player.id };
  const director = createDirector({
    watch: [...initialFocusPeople(input)],
  });
  const core = createLifeCore(input, { modules: [director.module] });
  director.start(core);
  advanceCore(core, "2021-01-03");
  const askerId = adults[1]!.id;
  const askedId = player.id;
  const type = SITUATION_LIBRARY.types.find(
    (row) => row.purpose === "ask-to-run",
  )!;
  const record = (id: string, facts: Record<string, string>) =>
    applyCoreEvent(core, {
      id,
      date: core.date,
      kind: "scene.reply",
      personIds: [askedId, askerId],
      placeId: core.people.get(askedId)!.placeId,
      facts: { typeKey: type.key, causeId: "beat-test", ...facts },
      source: { tag: "SOURCED", citation: "Test reply.", asOf: core.date },
    });
  // The yes that settled the ask carries its ending; the reply inside the
  // condition beat that turned it down carries what the beat left.
  record("scene-reply:beat-test:0", {
    move: "agree",
    ending: "running",
    keeps: "promise",
  });
  record("scene-reply:beat-test:0.1", {
    move: "decline",
    beat: "condition",
    leaves: "condition",
    beatTaken: "no",
    inBeat: "condition",
  });
  advanceCore(core, addDays(makeIsoDate(core.date), 1));
  const passed = relationFacts(core, askerId, askedId).passed;
  expect(passed.left).toEqual({
    condition: { taken: [], turnedDown: ["scene-reply:beat-test:0.1"] },
  });
  // Turning down the condition is not a no to the ask.
  expect(passed.refusedBefore).not.toContain("scene-reply:beat-test:0.1");
  expect(passed.askedBefore).toContain("scene-reply:beat-test:0");
});
