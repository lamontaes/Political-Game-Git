import { expect, it } from "vitest";
import { speechBackdrop } from "../../../src/bench/campaign";
import type { CoreState } from "../../../src/core2/types";

const town = (placeKey: string) =>
  ({ placeMetadata: { placeKey } }) as unknown as CoreState;
const square = "rally-courthouse-square";

it("uses Durham's regional painting for the light at the start of a speech", () => {
  const durham = town("3319620");
  for (const [minute, light] of [
    [8 * 60, "morning"],
    [18 * 60 + 59, "midday"],
    [19 * 60, "night"],
    [21 * 60, "night"],
  ] as const) {
    const file = `${square}__region-new-england-${light}.jpg`;
    expect(speechBackdrop(durham, square, minute)).toMatchObject({
      file,
      url: `/art/backdrops/${file}`,
    });
  }
});

it("keeps the daytime Midwest square only until night starts", () => {
  const luther = town("2649740");
  for (const place of [square, "courthouse-square"]) {
    expect(speechBackdrop(luther, place, 8 * 60).file).toBe(
      `${square}__region-midwest-morning.jpg`,
    );
    expect(speechBackdrop(luther, place, 18 * 60 + 59).file).toBe(
      "courthouse-square__midwest.png",
    );
    expect(speechBackdrop(luther, place, 19 * 60).file).toBe(
      `${square}__region-midwest-night.jpg`,
    );
  }
});

it("keeps other Midwest speech venues at their own address", () => {
  expect(
    speechBackdrop(town("2649740"), "school-gym-town-hall", 21 * 60).file,
  ).toBe("school-gym-town-hall__night.jpg");
});
