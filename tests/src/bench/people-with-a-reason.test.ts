/**
 * The People screen lists nobody without the reason you know them (the CTO,
 * Dec 22, on the Kill Devil Hills play: nine of ten people stood under
 * "Others"). In a town drawn at random with a mayor to play as, everyone the
 * mayor knows stands in a group the screen has, with words that say why; a
 * friend by the Journal's own reader stands under Friends; an aide is "Your
 * aide"; someone in office here is named by the office.
 */
import { expect, it } from "vitest";
import { personCard } from "../../../src/bench/card";
import { servingTermsOf, townSeats } from "../../../src/core2/modules/offices";
import {
  servingStaffOf,
  staffCandidates,
} from "../../../src/core2/modules/staff";
import { hireAide } from "../../../src/bench/office";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { tieSide } from "../../../src/director/relation-facts";
import { playAs } from "../../support/office-play";

const seed = process.env.GOLDEN_PATH_SEED ?? "people-with-a-reason";
const GROUPS = ["family", "friends", "work", "politics"];

it("everyone the mayor knows is listed with the reason they know them", () => {
  const seen = { friend: 0, aide: 0, office: 0 };
  const notes: string[] = [];
  for (let draw = 0; draw < 4; draw += 1) {
    const play = playAs("mayor", `${seed}:${draw}`);
    const { core, where } = play;
    const me = play.personId as PersonId;
    const api = coreAPI(core);
    // Hired from the desk as the player does it, where the town can pay one.
    const [candidate] = staffCandidates(api, me);
    if (candidate && !servingStaffOf(api, me).length)
      hireAide(core, me, candidate.personId);
    const { known, home } = personCard(core, me);
    const seatsHere = new Set(townSeats(api).map(({ seat }) => seat.id));
    expect(known.length, where).toBeGreaterThan(0);
    const aides = new Set(servingStaffOf(api, me).map((row) => row.personId));
    for (const person of [...known, ...(home?.members ?? [])]) {
      const who = `${where}: ${person.name}`;
      expect(person.why, who).toMatch(/\S/);
      expect(person.why, who).not.toMatch(/[{}]|undefined/);
      expect(person.groups[0], who).toBeOneOf(GROUPS);
    }
    for (const person of known) {
      const who = `${where}: ${person.name}, "${person.why}"`;
      if (tieSide(core, me, person.personId)?.side === "friend") {
        seen.friend += 1;
        expect(person.groups, who).toContain("friends");
      }
      if (person.relation) continue;
      if (aides.has(person.personId)) {
        seen.aide += 1;
        expect(person.why, who).toBe("Your aide");
        expect(person.groups, who).toContain("work");
      } else if (
        servingTermsOf(api, person.personId).some((t) =>
          seatsHere.has(t.seatId),
        )
      ) {
        seen.office += 1;
        expect(person.townRank, who).toBe(0);
        expect(person.why, who).not.toMatch(/^Lives in/);
      }
    }
    const rows = known.map((p) => `${p.groups.join("+")}/${p.name}: ${p.why}`);
    notes.push(`${where}\n    ${rows.join("\n    ")}`);
    if (draw >= 2 && seen.friend && seen.aide && seen.office) break;
  }
  console.log(`PEOPLE ${JSON.stringify(seen)}\n  ${notes.join("\n  ")}`);
  expect(seen.friend, "a friend was drawn").toBeGreaterThan(0);
  expect(seen.aide, "an aide was drawn").toBeGreaterThan(0);
  expect(seen.office, "someone in office was drawn").toBeGreaterThan(0);
}, 900_000);
