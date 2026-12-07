/**
 * O4 (pool item office-small-town-council-member-offered-staff-including-fellow-members):
 * `staffCandidates` offers candidates only when the office's government has a
 * budget line that can pay an aide, and never lists a sitting officeholder.
 * Drawn from all 56 places; set GOLDEN_PATH_SEED to replay.
 */
import { randomBytes } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { postPayCapDaily } from "../../../src/core2/budgets-treasury";
import { gameStartDate } from "../../../src/core2/game-start";
import { placeLocalGovernmentUnits } from "../../../src/core2/gov-rules/local-governments";
import { servingTermsOf, townSeats } from "../../../src/core2/modules/offices";
import { employerOf, staffCandidates } from "../../../src/core2/modules/staff";
import { corePlaceByKey } from "../../../src/core2/place-lookup";
import { lineHourlyMinor } from "../../../src/core2/public-payroll";
import { coreAPI, type CoreState } from "../../../src/core2/state";

const baseSeed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const before = setBookkeeping(false);
afterAll(() => {
  setBookkeeping(before);
});

const MAX_DRAWS = 12;

function isSmallTown(key: string): boolean {
  const place = corePlaceByKey(key);
  if (!place || place.population > 2000) return false;
  return placeLocalGovernmentUnits(place).municipal.length > 0;
}

it("lists no staff for a small-town council member whose budget cannot pay an aide, and never lists sitting officials for a state legislator", () => {
  const passedOver: string[] = [];
  let witnessed: string | null = null;

  for (let draw = 0; draw < MAX_DRAWS && !witnessed; draw += 1) {
    const placeSeed = draw === 0 ? baseSeed : `${baseSeed}:${draw}`;
    const place = drawPlace(placeSeed, "o4-staff-candidates", isSmallTown);
    const world = buildBenchWorld(placeSeed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const core = world.core as CoreState;
    const api = coreAPI(core);
    const seats = townSeats(api);

    const councilSeat = seats.find(
      (s) =>
        (s.office.kind === "council" || s.office.kind === "township-board") &&
        s.holder?.personId,
    );
    const stateSeat = seats.find(
      (s) =>
        s.office.level === "state" &&
        s.office.kind.startsWith("legislature-") &&
        s.holder?.personId,
    );
    if (!councilSeat?.holder?.personId || !stateSeat?.holder?.personId) {
      passedOver.push(
        `${place.name} (${placeSeed}): missing council or state legislator seat`,
      );
      continue;
    }

    const councilId = councilSeat.holder.personId;
    const stateId = stateSeat.holder.personId;
    const councilEmployer = employerOf(api, councilId);
    const councilCap = councilEmployer
      ? postPayCapDaily(api, councilEmployer, `staff:${councilId}`, 1)
      : 0;
    if (lineHourlyMinor(api, 1, councilCap) > 0) {
      passedOver.push(
        `${place.name} (${placeSeed}): municipal staff line has room (capDaily=${councilCap})`,
      );
      continue;
    }

    // Small-town council member with no payable staff line gets zero candidates.
    const councilCands = staffCandidates(api, councilId);
    expect(
      councilCands,
      `${place.name} (${placeSeed}): small-town council member ${councilId} offered ${councilCands.length} staff`,
    ).toHaveLength(0);

    // State legislator in the same world still gets candidates, and none is a sitting official
    // (even if the legislator knows a sitting colleague).
    const legislator = core.people.get(stateId)!;
    const otherOfficial = seats.find(
      (s) => s.holder?.personId && s.holder.personId !== stateId,
    )?.holder?.personId;
    if (otherOfficial) legislator.knownIds.add(otherOfficial);

    const stateCands = staffCandidates(api, stateId);
    expect(
      stateCands.length,
      `${place.name} (${placeSeed}): state legislator ${stateId} offered no staff`,
    ).toBeGreaterThan(0);
    for (const c of stateCands) {
      expect(
        servingTermsOf(api, c.personId).length,
        `${place.name} (${placeSeed}): sitting official ${c.personId} listed as staff candidate`,
      ).toBe(0);
    }

    witnessed = `${place.name} (seed ${placeSeed}): council ${councilId} -> 0 candidates (capDaily=${councilCap ?? "none"}); state legislator ${stateId} -> ${stateCands.length} candidates, 0 sitting officials`;
  }

  process.stdout.write(
    `O4 witnessed: ${witnessed ?? "none"}\n` +
      (passedOver.length
        ? `O4 passed over:\n  ${passedOver.join("\n  ")}\n`
        : ""),
  );
  expect(
    witnessed,
    `No drawn small town without staff budget room found in ${MAX_DRAWS} draws. Passed over: ${passedOver.join("; ")}`,
  ).not.toBeNull();
}, 300_000);
