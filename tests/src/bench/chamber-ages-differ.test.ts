import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { localRaces } from "../../../src/bench/government";
import { coreAPI } from "../../../src/core2/state";
import { placeLocalities } from "../../../src/core2/places";
import {
  ELECTIONS_MODULE_ID,
  ballot,
  fileCandidacy,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import {
  OFFICES_MODULE_ID,
  type TermRow,
} from "../../../src/core2/modules/offices";
import filing from "../../../data/research/elections/filing-requirements.json" with { type: "json" };

// A state's upper chamber can ask more of its members than its lower chamber
// (a state Senate at 25 beside a House at 21). The clerk reads the age of the
// office a person files for, and the seating reads the same one. The test
// finds its places in the research (every place whose upper chamber asks more
// than its lower), draws them by the seed it prints, and in each builds a
// player who is old enough for the lower chamber and a year short of the upper
// one: the upper race is refused for age, with the day the age is met, and the
// lower race is not. The upper chamber's sitting members and filers are none
// younger than the age the clerk reads. A drawn place whose upper chamber has
// no race the player's home can file for in the window is passed over, named.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const opening = "2026-10-12";
type Row = { minimumAge?: number; minimumAgeByOffice?: Record<string, number> };
const rows = (
  filing as unknown as { places: Record<string, { stateLegislative?: Row }> }
).places;
const differing = Object.entries(rows)
  .filter(([, place]) => {
    const upper =
      place.stateLegislative?.minimumAgeByOffice?.["legislature-upper"];
    return upper !== undefined && upper > place.stateLegislative!.minimumAge!;
  })
  .map(([stateKey]) => stateKey)
  .sort();

const rank = (key: string) =>
  createHash("sha256").update(`${seed}:${key}`).digest("hex");
const ageOn = (born: string, on: string) => {
  const years = Number(on.slice(0, 4)) - Number(born.slice(0, 4));
  return on.slice(5) < born.slice(5) ? years - 1 : years;
};

describe(`each state chamber has its own age (seed ${seed})`, () => {
  it("the research gives a place's upper chamber an age above its lower chamber's in more than one place", () => {
    expect(differing.length).toBeGreaterThan(1);
  });

  it("the clerk refuses a player old enough for the lower chamber at the upper, saying the day they reach its age, and the seating holds the same age", () => {
    const passed: string[] = [];
    // Places are drawn from the ones that differ, then each of the state's
    // localities, in the seed's order; the first with an upper-chamber race
    // the home can file for is the one proved, the rest are named.
    const states = [...differing].sort((a, b) =>
      rank(a).localeCompare(rank(b)),
    );
    let proved = "";
    for (const stateKey of states.slice(0, 8)) {
      const place = [...placeLocalities(stateKey)].sort((a, b) =>
        rank(a.key).localeCompare(rank(b.key)),
      )[0]!;
      const label = `${stateKey} ${place.displayName} (${place.key}, seed ${seed})`;
      const row = rows[stateKey]!.stateLegislative!;
      const lower = row.minimumAge!;
      const upper = row.minimumAgeByOffice!["legislature-upper"]!;
      // A player a year short of the upper chamber's age on the opening day.
      const asked = `${Number(opening.slice(0, 4)) - (upper - 1)}-03-15`;
      const world = buildBenchWorld(seed, opening, {
        twoLevel: true,
        placeKey: place.key,
        playerBirthDate: asked,
      });
      const { core } = world;
      const api = coreAPI(core);
      const player = core.people.get(core.playerId!)!;
      // The town gives the resident nearest the birthday asked for, so the
      // player's own birthday is read; one not between the two ages is passed over.
      const born = player.birthDate;
      const age = ageOn(born, opening);
      if (age < lower || age >= upper) {
        passed.push(
          `${label}: the player drawn is ${age}, not in ${lower}..${upper - 1}`,
        );
        continue;
      }
      const contests = api
        .moduleState(ELECTIONS_MODULE_ID)
        .table("contests")
        .rows() as unknown as ContestRow[];
      const kind = (id: string) => id.slice(id.lastIndexOf(":") + 1);
      const chamberOf = (contestId: string) =>
        kind(contests.find((c) => c.id === contestId)!.officeId);
      const races = localRaces(core).races;
      const upperRace = races.find((r) =>
        r.contestIds.some((id) => chamberOf(id) === "legislature-upper"),
      );
      if (!upperRace) {
        passed.push(`${label}: no upper-chamber race on the page`);
        continue;
      }
      const lowerRace = races.find((r) =>
        r.contestIds.some((id) => chamberOf(id) === "legislature-lower"),
      );

      // The upper race says the age and the day it is met; the lower does not
      // stop the player for age.
      const turns = `${Number(born.slice(0, 4)) + upper}${born.slice(4)}`;
      expect(upperRace.cannotFile, label).toMatchObject({
        rule: "minimum-age",
        required: String(upper),
        actual: String(age),
        metOn: turns,
      });
      if (lowerRace)
        expect(lowerRace.cannotFile?.rule, label).not.toBe("minimum-age");
      else passed.push(`${label}: no lower-chamber race on the page`);

      // The upper filing first (a second office on one ballot is refused for
      // its own reason): refused for age, with the upper chamber's age.
      const refused = fileCandidacy(api, {
        personId: core.playerId!,
        contestId: upperRace.contestId,
        platform: [],
        party: null,
      });
      expect(refused.status, label).toBe("refused");
      if (refused.status === "refused")
        expect(
          refused.unmet.find((u) => u.rule === "minimum-age"),
          label,
        ).toMatchObject({ required: String(upper) });
      if (lowerRace) {
        const answer = fileCandidacy(api, {
          personId: core.playerId!,
          contestId: lowerRace.contestId,
          platform: [],
          party: null,
        });
        if (answer.status === "refused")
          expect(
            answer.unmet.map((u) => u.rule),
            label,
          ).not.toContain("minimum-age");
      }

      // Nobody seated in the upper chamber, and nobody filed for it, is younger
      // than the age the clerk reads.
      const terms = api
        .moduleState(OFFICES_MODULE_ID)
        .table("terms")
        .rows() as unknown as TermRow[];
      // The drawn state's own offices: another state's chamber asks its own age.
      const own = (officeId: string) =>
        officeId.startsWith(`office:${stateKey}:`) &&
        kind(officeId) === "legislature-upper";
      const seated = terms.filter((t) => own(t.officeId));
      expect(seated.length, label).toBeGreaterThan(0);
      for (const term of seated)
        expect(
          ageOn(term.identity.birthDate, term.serviceStart ?? term.startDate),
          `${label} ${term.id}`,
        ).toBeGreaterThanOrEqual(upper);
      for (const contest of contests.filter((c) => own(c.officeId)))
        for (const filer of ballot(api, contest.id)) {
          const person = core.people.get(filer.personId);
          if (person)
            expect(
              ageOn(person.birthDate, contest.electionDate),
              `${label} ${filer.personId}`,
            ).toBeGreaterThanOrEqual(upper);
        }
      proved = label;
      break;
    }
    process.stdout.write(
      `chamber-ages-differ: proved at ${proved || "no place"}; passed over: ${passed.join("; ") || "none"}\n`,
    );
    expect(proved, passed.join("; ")).not.toBe("");
  }, 900_000);
});
