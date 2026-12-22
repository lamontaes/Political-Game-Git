import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setCenturyOpening } from "../../../src/core2/century-opening";
import {
  centuryDistrictLean,
  centuryLegislatures,
} from "../../../src/core2/electorate-century";
import { legislativePlace } from "../../../src/core2/electorate-places";
import { gameStartDate } from "../../../src/core2/game-start";
import { districtIdentityCatalog } from "../../../src/districts/catalog";
import {
  legislativeDistrictResult,
  legislativeSeatParts,
} from "../../../src/core2/legislative-district-results";

describe("legislative district results", () => {
  it("reads a seat id's state, chamber and district", () => {
    expect(legislativeSeatParts("seat:US-MN:lower:01A:0")).toEqual({
      usps: "MN",
      chamber: "lower",
      district: "01A",
    });
    expect(legislativeSeatParts("seat:US-NE:unicameral:001:0")?.chamber).toBe(
      "unicameral",
    );
    expect(legislativeSeatParts("seat:US-MN:governor")).toBeNull();
  });

  it("matches most contested Census districts in a state with coded labels", () => {
    const tx = districtIdentityCatalog().filter(
      (d) => d.stateUsps === "TX" && d.chamber === "state-lower",
    );
    const found = tx.filter((d) =>
      legislativeDistrictResult("TX", "lower", d.districtCode),
    );
    // Texas has 150 House seats; many were uncontested by one party in 2024.
    expect(found.length).toBeGreaterThan(70);
    for (const d of found) {
      const r = legislativeDistrictResult("TX", "lower", d.districtCode)!;
      expect(r.democratic).toBeGreaterThan(0);
      expect(r.republican).toBeGreaterThan(0);
    }
  });

  it("matches named and lettered districts by name", () => {
    const named = (usps: string, chamber: "state-lower" | "state-upper") =>
      districtIdentityCatalog()
        .filter((d) => d.stateUsps === usps && d.chamber === chamber)
        .filter((d) =>
          legislativeDistrictResult(
            usps,
            chamber === "state-lower" ? "lower" : "upper",
            d.districtCode,
          ),
        ).length;
    expect(named("MA", "state-lower")).toBeGreaterThan(20);
    expect(named("MN", "state-lower")).toBeGreaterThan(60);
    expect(named("VT", "state-upper")).toBeGreaterThan(4);
  });

  it("has no result for a state the source lacks", () => {
    expect(legislativeDistrictResult("MD", "lower", "003")).toBeNull();
    expect(legislativeDistrictResult("PR", "lower", "001")).toBeNull();
  });

  it("stands each legislative district where the century's last count left it, at drawn century worlds", () => {
    const run = `legislative-district-results:${Date.now()}`;
    const days: string[] = [];
    const named: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      const place = drawPlace(`${run}:${i}`, "legislative-district-results");
      const where = `${place.name} (${place.key}), world seed ${place.seed}`;
      named.push(where);
      setCenturyOpening(place.seed, gameStartDate(), place.state);
      let read = 0;
      const leans: string[] = [];
      for (const seat of centuryLegislatures(
        place.seed,
        gameStartDate(),
      ).values()) {
        const usps = seat.stateKey.slice(3);
        const at = legislativePlace(usps, seat.key, 10, 0, null, place.seed);
        const lean = centuryDistrictLean(place.seed, { seatId: seat.key });
        if (!at || lean === undefined) continue;
        read += 1;
        expect(at.rightShare, `${where}: ${seat.key}`).toBe(lean);
        if (read <= 200) leans.push(lean.toFixed(6));
      }
      expect(
        read,
        `${where}: legislative districts read from the century`,
      ).toBeGreaterThan(1000);
      days.push(leans.join(","));
    }
    expect(new Set(days).size, named.join("; ")).toBe(days.length);
  }, 180_000);
});
