import { expect } from "vitest";
import type { electionNight } from "../../src/bench/election-night";

type Night = NonNullable<ReturnType<typeof electionNight>>;

/**
 * Election night's board against itself: the count never falls as places come in, every place on
 * the board is part of the count above it, what the last places bring reaches the call's totals,
 * and nobody is marked as the winner before the call.
 */
export function checkNightAddsUp(night: Night, where: string) {
  const votesOf = (step: Night["steps"][number]) =>
    new Map(step.totals.map((row) => [row.id, row.votes]));
  const call = night.steps.at(-1)!;
  expect(call.in, `${where}: the call has every place in`).toBe(night.places);
  // A race one town votes in has one count: nothing comes in before it.
  if (!night.places) expect(night.steps.length, where).toBe(1);
  let before = new Map(call.totals.map((row) => [row.id, 0]));
  for (const step of night.steps) {
    const now = votesOf(step);
    expect([...now.keys()].sort(), where).toEqual([...before.keys()].sort());
    for (const [id, votes] of now)
      expect(votes, `${where}: ${id} lost votes`).toBeGreaterThanOrEqual(
        before.get(id)!,
      );
    if (step !== call)
      expect(
        step.totals.filter((row) => row.won).map((row) => row.id),
        `${where}: called with ${step.in} of ${night.places} in`,
      ).toEqual([]);
    // The board holds every place that is in: together they are the count.
    if (step.places.length === step.in)
      for (const [id, votes] of now)
        if (step !== call)
          expect(
            step.places.reduce((sum, row) => sum + (row.votes[id] ?? 0), 0),
            `${where}: ${id} with ${step.in} places in`,
          ).toBe(votes);
    before = now;
  }
}
