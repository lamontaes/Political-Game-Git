import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  chargeDecision,
  JUSTICE_MODULE_ID,
  type InvestigationRow,
} from "../../../src/core2/modules/justice";
import {
  CORRUPTION_MODULE_ID,
  type CrimeRecord,
} from "../../../src/core2/modules/corruption";
import { coreAPI } from "../../../src/core2/state";
const ageOf = (birth: string, on: string) =>
  Number(on.slice(0, 4)) - Number(birth.slice(0, 4));

function chargedFacts(seed: string, draw: number) {
  setBookkeeping(false);
  const place = drawPlace(`${seed}:${draw}`, "court-case");
  const world = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const { core, director } = world;
  const playerId = world.playerId!;
  const api = coreAPI(core);
  director.watch(core, playerId);
  const home = core.households.get(
    core.people.get(playerId)!.householdId as never,
  );
  for (const id of home?.memberIds ?? []) director.watch(core, id);
  const accused = (home?.memberIds ?? []).find((id) => {
    const person = core.people.get(id);
    return (
      id !== playerId &&
      person?.alive &&
      ageOf(person.birthDate, core.date) >= 18
    );
  })!;
  const table = (name: string) =>
    api.moduleState(JUSTICE_MODULE_ID).table(name);
  const crime: CrimeRecord = {
    id: `crime:court-case:${seed}:${draw}`,
    kind: "bribe",
    date: core.date,
    offererId: accused,
    officialId: playerId,
    amountMinor: 100_000,
    subjectId: "",
    offered: true,
    taken: true,
    reasons: {},
  } as CrimeRecord;
  api
    .moduleState(CORRUPTION_MODULE_ID)
    .table("crimes")
    .put(crime as never);
  const investigation: InvestigationRow = {
    id: `investigation:court-case:${seed}:${draw}`,
    complaintIds: [],
    crimeId: crime.id,
    prosecutorOfficeId: "office:court-case",
    prosecutorPersonId: null,
    opened: true,
    date: core.date,
    reasons: {},
    targets: [
      { personId: accused, crimeIds: [crime.id], evidence: [], strength: 1 },
    ],
    status: "open",
  };
  table("investigations").put(investigation as never);
  chargeDecision(api, investigation.id);
  const caseId = `case:${investigation.id}:${accused}`;
  advanceCore(core, addDays(makeIsoDate(core.date), 1));
  const pretrial = core.durableLog.get(
    `justice.pretrial:${caseId}` as never,
  ) as {
    facts: Record<string, string>;
  };
  return pretrial.facts.decision;
}
describe("pretrial bail decision", () => {
  it("posts bail in Cinco Bayou", () => {
    expect(chargedFacts("court-h", 1)).toBe("posted");
  }, 120_000);
  it("holds the accused in North Druid Hills", () => {
    expect(chargedFacts("court-h", 0)).toBe("held");
  }, 120_000);
});
