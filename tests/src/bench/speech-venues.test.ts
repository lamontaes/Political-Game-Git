import { expect, it } from "vitest";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };
import places from "../../../src/bench/data/scene-places.json" with { type: "json" };

it("gives each speech venue a distinct name on the campaign screen", () => {
  const labels: Record<string, string> = controls.venues;
  const names = places.speechPlaces.map((id) => labels[id]?.trim());
  expect(places.speechPlaces.filter((_, index) => !names[index])).toEqual([]);
  expect(new Set(names).size).toBe(places.speechPlaces.length);
});
