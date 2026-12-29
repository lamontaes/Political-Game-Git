import { describe, expect, it } from "vitest";
import manifest from "../../../art/backdrops/manifest.json" with { type: "json" };
import scenePlaces from "../../../src/bench/data/scene-places.json" with { type: "json" };
import { realLocalities } from "../../../src/core2/places";
import { backdropFor } from "../../../src/bench/scene";
import type { CoreState } from "../../../src/core2/types";

const regions = Object.entries(
  scenePlaces.regionalVariants as unknown as Record<string, string[]>,
).filter(([variant]) => variant !== "about");
const town = (placeKey: string) =>
  ({ placeMetadata: { placeKey } }) as unknown as CoreState;
/** A real town in the state, drawn at random each run. */
function townIn(usps: string): string {
  const keys = realLocalities()
    .filter((row) => row.stateJurisdictionKey === `US-${usps}`)
    .map((row) => row.key);
  return keys[Math.floor(Math.random() * keys.length)]!;
}

describe("a place is drawn in its region's own character", () => {
  it("has a painting for every region it names, over its own midday painting", () => {
    for (const [variant] of regions)
      expect(
        manifest.backdrops.some((row) => row.variant === variant),
        variant,
      ).toBe(true);
  });

  it("draws the region's rebuild by day in every state of the region, and the plain place elsewhere", () => {
    for (const [variant, states] of regions) {
      const places = manifest.backdrops
        .filter((row) => row.variant === variant)
        .map((row) => row.place);
      for (const usps of states) {
        const key = townIn(usps);
        for (const place of places) {
          expect(backdropFor(town(key), place, 12 * 60).variant, key).toBe(
            variant,
          );
          // Use the region at this hour when painted, otherwise the venue's own light.
          for (const [minute, light] of [
            [8 * 60, "morning"],
            [0, "night"],
          ] as const) {
            const pictures = manifest.backdrops.filter(
              (row) => row.place === place,
            );
            const expected =
              pictures.find((row) => row.variant === `${variant}-${light}`) ??
              pictures.find((row) => row.variant === light);
            if (expected)
              expect(backdropFor(town(key), place, minute).file, key).toBe(
                expected.file,
              );
          }
        }
      }
    }
    // A state no region names: the place as painted.
    const named = new Set(regions.flatMap(([, states]) => states));
    const plain = ["OH", "VA", "MI", "IN"].find((usps) => !named.has(usps))!;
    for (const [variant] of regions)
      for (const row of manifest.backdrops.filter((r) => r.variant === variant))
        expect(
          backdropFor(town(townIn(plain)), row.place, 12 * 60).variant,
        ).toBe("midday");
  });
});
