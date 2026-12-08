/**
 * Neighbors known: of the world's households within a short walk, the share
 * a person's own contacts reach (nearby x (1 - exp(-contacts / nearby))),
 * times how far their years in place have run. No cap: a sparse place's
 * people know most of the few homes near them, a dense place's a few of
 * many. A drawn world's counted adults land near the Ownerly 2020 survey of
 * neighbors known, a level checked here and nowhere in play.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { ageOn } from "../../../src/core2/counted-groups";
import { countedResidents } from "../../../src/core2/elections-reads";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  nearbyHouseholds,
  neighborContacts,
  neighborsKnown,
  neighborsKnownOf,
} from "../../../src/core2/opening-ties";
import { parameter as p } from "../../../src/core2/parameters";

const seed = process.env.OPENING_TIES_SEED || randomBytes(8).toString("hex");
const place = drawPlace(seed, "opening-ties");

describe("the neighbors-known curve", () => {
  it("knows most of the few homes of a sparse place and about their contacts in a dense one", () => {
    const settled = 1000;
    // Few homes near: nearly all of them.
    expect(neighborsKnown(settled, 3, 12, 6)).toBeGreaterThan(2.9);
    // Many homes near: about the contacts, never more.
    const dense = neighborsKnown(settled, 2000, 12, 6);
    expect(dense).toBeGreaterThan(11.9);
    expect(dense).toBeLessThan(12);
    // More homes near: more known in count, a smaller share of them.
    let before = 0;
    let shareBefore = 1;
    for (const nearby of [2, 5, 10, 30, 100, 300, 1000]) {
      const known = neighborsKnown(settled, nearby, 12, 6);
      expect(known).toBeGreaterThan(before);
      expect(known / nearby).toBeLessThan(shareBefore);
      before = known;
      shareBefore = known / nearby;
    }
  });

  it("grows with years in place and contacts, smoothly, and knows no one with none", () => {
    expect(neighborsKnown(0, 50, 12, 6)).toBe(0);
    expect(neighborsKnown(5, 0, 12, 6)).toBe(0);
    expect(neighborsKnown(5, 50, 0, 6)).toBe(0);
    expect(neighborsKnown(6, 50, 12, 6)).toBeCloseTo(
      50 * (1 - Math.exp(-12 / 50)) * (1 - Math.exp(-1)),
      12,
    );
    for (let years = 0.5; years < 30; years += 0.5)
      expect(neighborsKnown(years + 0.1, 50, 12, 6)).toBeGreaterThan(
        neighborsKnown(years, 50, 12, 6),
      );
    expect(neighborsKnown(10, 50, 13, 6)).toBeGreaterThan(
      neighborsKnown(10, 50, 12, 6),
    );
  });
});

describe(`a drawn world's neighbors in ${place.name}, ${place.state} (seed ${seed})`, () => {
  it("lands its counted adults near the surveyed neighbors known, and a denser place knows a smaller share of its nearby homes", () => {
    setBookkeeping(false);
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const nearby = nearbyHouseholds(core);
    expect(nearby, "the town has households and land").toBeGreaterThan(0);
    let weight = 0;
    let known = 0;
    let most = 0;
    let mostDense = 0;
    let fewest = Infinity;
    let mostContacts = 0;
    const settle = p("neighborsKnownYears", core.data.parameters);
    for (const v of countedResidents(core)) {
      if (v.yearsInPlace === undefined || ageOn(v.birthDate, core.date) < 18)
        continue;
      const k = neighborsKnownOf(core, v.traits, v.yearsInPlace);
      weight += v.weight;
      known += v.weight * k;
      if (k >= nearby / 2) most += v.weight;
      // Each person's own warmth moves their contacts.
      const contacts = neighborContacts(core, v.traits);
      fewest = Math.min(fewest, contacts);
      mostContacts = Math.max(mostContacts, contacts);
      // The same people in a place ten times as dense.
      const dense = neighborsKnown(
        v.yearsInPlace,
        10 * nearby,
        contacts,
        settle,
      );
      if (dense >= (10 * nearby) / 2) mostDense += v.weight;
    }
    expect(weight).toBeGreaterThan(0);
    expect(mostContacts, "traits move contacts").toBeGreaterThan(fewest);
    const mean = known / weight;
    // Ownerly 2020 (2,700 US adults): 14% know none of their neighbors, 51%
    // one to five, 19% six to ten, 15% eleven or more, a mean of about 5.3
    // at the bands' middles. One drawn place: the 24 places of the fit ran
    // 2.6 to 7.1, a sparse place knowing fewer. Where the walk holds only a
    // few homes the survey's count cannot be reached: there the floor is
    // Pew's rural share (below) of the homes near (Camp Three, Montana,
    // seed 85d0fe42f610932c: 3.3 homes near, 1.6 known).
    expect(
      mean,
      `mean neighbors known (nearby ${nearby.toFixed(1)})`,
    ).toBeGreaterThan(Math.min(2, 0.4 * nearby));
    expect(mean).toBeLessThan(9);
    // Pew Research Center 2018: 40% of rural residents know all or most of
    // their neighbors against 24% of urban ones. Only the direction is held
    // here: the walk's disc holds far more homes in a city than the
    // neighbors Pew's respondents counted, so a dense place's share of its
    // nearby homes known runs well under Pew's.
    expect(mostDense / weight).toBeLessThanOrEqual(most / weight);
  }, 300_000);
});
