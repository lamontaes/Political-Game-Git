/**
 * Who follows the news is made by the world's own people: each adult follows
 * a kind of outlet by their age and their habit of keeping up
 * (`followLikelihood`), through follow strengths fitted once to published
 * shares. The published shares live only here, as the calibration check; the
 * game keeps the strengths alone (owner, Dec 7: no real figures in the game).
 */
import { expect, it } from "vitest";
import {
  followLikelihood,
  pressParameter,
} from "../../../src/core2/modules/press";

// Pew Research Center, "Americans' Changing Relationship With Local News"
// (May 2024): the share of each age band who follow each local kind, read at
// a middle age of each band.
const PEW_2024: Record<string, Record<number, number>> = {
  newspaper: { 24: 0.38, 40: 0.42, 57: 0.47, 75: 0.55 },
  television: { 24: 0.48, 40: 0.58, 57: 0.71, 75: 0.8 },
  radio: { 24: 0.42, 40: 0.52, 57: 0.54, 75: 0.5 },
};

it("at the nation's habit, the follow strengths come back near the shares they were fitted to", () => {
  for (const [kind, byAge] of Object.entries(PEW_2024))
    for (const [age, share] of Object.entries(byAge))
      expect(
        Math.abs(followLikelihood(kind as "newspaper", Number(age), 0) - share),
        `${kind} at ${age}`,
      ).toBeLessThan(0.05);
});

it("a person who keeps up with the news is likelier to follow every kind, and the likelihood slides with no step", () => {
  for (const kind of [
    "newspaper",
    "television",
    "radio",
    "cable",
    "magazine",
    "online",
    "national-paper",
  ] as const) {
    let last = -1;
    for (let habit = -1; habit <= 1; habit += 0.02) {
      const likely = followLikelihood(kind, 45, habit);
      expect(likely, `${kind} at habit ${habit}`).toBeGreaterThan(last);
      if (last >= 0) expect(likely - last).toBeLessThan(0.1);
      last = likely;
    }
  }
  // Older adults follow local television more than younger ones at the same habit.
  expect(followLikelihood("television", 70, 0)).toBeGreaterThan(
    followLikelihood("television", 25, 0),
  );
  expect(pressParameter("followHabitLogOdds")).toBeGreaterThan(0);
});
