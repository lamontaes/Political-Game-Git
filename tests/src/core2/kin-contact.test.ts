import { describe, expect, it } from "vitest";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import { closenessBetween } from "../../../src/core2/closeness";
import {
  FAMILY_CONTACT,
  FAMILY_GATHERING_MISSED,
} from "../../../src/core2/modules/kin-contact";
import { livesElsewhere } from "../../../src/core2/modules/moves";
import { partnershipsModule } from "../../../src/core2/modules/partnerships";
import { registerModule } from "../../../src/core2/state";
import { drawPlace } from "../../golden-path/place";
import { generatedOpening } from "../../../src/core2/generated-world";
import type { CoreEventInput } from "../../../src/core2/types";
import { ageOnDate, makeIsoDate } from "../../../src/core2/kernel/dates";

// Word from relatives elsewhere (Lives, Nov 8, 2026): a town resident's close
// kin living elsewhere are in touch in proportion to the tie's closeness; a
// tie at nothing brings no contact, and a small child contacts nobody. A place drawn from all 56, one year.
const drawn = drawPlace("kin-contact", "lives-kin-contact");
const seed = process.env.GOLDEN_PATH_SEED ?? drawn.seed;
const key = process.env.GOLDEN_PATH_PLACE_KEY ?? drawn.key;
const input = generatedOpening(
  { seed, key },
  { economy: false, settings: { population: 700 } },
);
const core = createLifeCore(input, { modules: [partnershipsModule] });
const events: CoreEventInput[] = [];
registerModule(core, {
  id: "kin-contact:watch",
  eventKinds: [FAMILY_CONTACT, FAMILY_GATHERING_MISSED],
  onEvent: (_api, event) => void events.push(event),
});
const end = new Date(`${input.startedAt}T00:00:00Z`);
end.setUTCFullYear(end.getUTCFullYear() + 1);
advanceCore(core, end.toISOString().slice(0, 10));

const missed = () =>
  events.filter((row) => row.kind === FAMILY_GATHERING_MISSED);

describe(`word from relatives elsewhere in ${input.placeMetadata?.placeName} (seed ${seed})`, () => {
  it("has relatives elsewhere stay in touch with town residents they are close to", () => {
    const contacts = events.filter((e) => e.kind === FAMILY_CONTACT);
    expect(contacts.length).toBeGreaterThan(0);
    for (const row of contacts) {
      const [resident, kin] = row.personIds.map((id) => core.people.get(id)!);
      expect(resident!.tier).not.toBe("husk");
      expect(livesElsewhere(core, kin!)).toBe(true);
      expect(resident!.familyIds.has(kin!.id)).toBe(true);
      expect(Number(row.facts?.closeness)).toBeGreaterThan(0);
      expect(row.facts?.kinId).toBe(kin!.id);
      // How they were in touch isn't on the record, so nothing can tell it as
      // a letter.
      expect(row.facts).not.toHaveProperty("how");
    }
  });

  it("never has a small child get in touch on their own", () => {
    const fromAge = core.data.parameters.kinContactFromAge!.value;
    for (const row of events.filter((e) => e.kind === FAMILY_CONTACT)) {
      const kin = core.people.get(row.personIds[1]!)!;
      expect(
        ageOnDate(makeIsoDate(kin.birthDate), makeIsoDate(row.date)),
        `${kin.givenName} ${kin.familyName}, born ${kin.birthDate}, on ${row.date}`,
      ).toBeGreaterThanOrEqual(fromAge);
    }
    // The case is here: a small relative elsewhere, close to an adult in town.
    const small = [...core.people.values()].some(
      (person) =>
        person.alive &&
        person.tier !== "husk" &&
        ageOnDate(makeIsoDate(person.birthDate), makeIsoDate(core.date)) >=
          core.data.parameters.votingAge!.value &&
        [...person.familyIds].some((id) => {
          const kin = core.people.get(id);
          return (
            !!kin &&
            livesElsewhere(core, kin) &&
            ageOnDate(makeIsoDate(kin.birthDate), makeIsoDate(core.date)) <
              fromAge &&
            closenessBetween(core, person.id, id) > 0
          );
        }),
    );
    expect(small, "no small relative elsewhere in this town").toBe(true);
  });

  it("misses the closest relative elsewhere at a birthday table at home", () => {
    expect(missed().length).toBeGreaterThan(0);
    for (const row of missed()) {
      const [honoree, absent] = row.personIds.map((id) => core.people.get(id)!);
      expect(row.facts?.occasion).toBe("birthday");
      expect(honoree!.tier).not.toBe("husk");
      expect(livesElsewhere(core, absent!)).toBe(true);
      expect(row.date.slice(5)).toBe(honoree!.birthDate.slice(5));
    }
  });

  it("writes each contact as time together on the tie, so closeness is read from it", () => {
    const row = events.find((e) => e.kind === FAMILY_CONTACT)!;
    const [reader, writer] = row.personIds;
    expect(
      core.relationships.get(
        reader! < writer! ? `${reader}:${writer}` : `${writer}:${reader}`,
      )?.lastContactDate,
    ).toBeTruthy();
    expect(closenessBetween(core, reader!, writer!)).toBeGreaterThan(0);
  });
});
