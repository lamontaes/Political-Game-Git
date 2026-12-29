import { it, expect } from "vitest";
import { squareLines } from "../../../src/director/pages/first-speech";
import type { PageWorld } from "../../../src/director/pages/page-talk";
import page from "../../../data/english/pages/B008c.json" with { type: "json" };

// Verify the authored slots independently of the world run. A missing
// election date suppresses the entire exchange, including the opening.
const world: PageWorld = {
  fact: (key) => key === "audience.two",
  fill: (key) =>
    ({
      "you.name": "Dale Smith",
      "race.member-said": "governor",
      "race.day-said": "May 12",
    })[key],
};
const rent = "us-policy-positions:housing-land-use.rent-stabilization";
it.each([
  [1, 150],
  [-1, 151],
])("reads the selected rent position %s", (position, body) => {
  const lines = squareLines(world, rent, position, 36, 167);
  expect(lines?.map((l) => l.at)).toEqual([36, body, 167]);
  expect(lines?.[0]?.text).toContain("Both of you.");
  expect(lines?.[1]?.text).toBe(
    page.parts
      .flatMap((p) => p.pieces)
      .find((p) => p.at === body)
      ?.bits[0]?.say?.trim(),
  );
  expect(lines?.[2]?.text).toContain("May 12");
});
it("leaves an unsupported subject, absent date and unset position quiet", () => {
  expect(squareLines(world, "absent", 1, 36, 167)).toBeUndefined();
  expect(squareLines(world, rent, 0, 36, 167)).toBeUndefined();
  expect(
    squareLines(
      {
        ...world,
        fill: (key) => (key === "race.day-said" ? undefined : world.fill(key)),
      },
      rent,
      1,
      36,
      167,
    ),
  ).toBeUndefined();
});
