/**
 * A sitting of calls for money ends by itself: the first call with no written
 * talk shows the sitting's total, and the ask is not offered again.
 */
import { expect, it } from "vitest";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };
import { callSitting } from "../../../src/bench/ui/phone-calls.mjs";

it("ends with the whole sitting's total at the first call with no written talk", async () => {
  const answers = [
    {
      calls: [{ givenMinor: 2600 }],
      dialogue: {},
      packet: { kind: "complete" },
      sitting: { from: 4, calls: 1, raisedMinor: 2600 },
    },
    {
      calls: [{ givenMinor: 0 }],
      dialogue: {},
      packet: { kind: "complete" },
      sitting: { from: 4, calls: 2, raisedMinor: 2600 },
    },
    {
      calls: [{ givenMinor: 500 }],
      packet: { kind: "complete" },
      sitting: { from: 4, calls: 3, raisedMinor: 3100 },
    },
  ];
  let offered = 0;
  const asked: (number | undefined)[] = [];
  const ended: string[][] = [];
  let press: (() => Promise<void>) | undefined;
  const talks: (() => void)[] = [];
  const start = callSitting({
    labels: controls.campaignContact,
    money: (minor: number) => `$${minor / 100}`,
    ask: {},
    dial: async (from?: number) => {
      asked.push(from);
      return answers.shift()!;
    },
    offer: (_lines: string[], _ask: unknown, next: () => Promise<void>) => {
      offered += 1;
      press = next;
    },
    talk: (_r: unknown, done: () => void) => talks.push(done),
    tell: () => {},
    end: (lines: string[]) => ended.push(lines),
    leave: () => {},
  });
  start([]);
  // Press whatever is offered, finishing each written talk, until nothing is.
  for (let presses = 0; press && presses < 10; presses += 1) {
    const next = press;
    press = undefined;
    await next();
    talks.shift()?.();
  }
  expect(offered).toBe(3);
  // Later calls say which call the sitting started with.
  expect(asked).toEqual([undefined, 4, 4]);
  expect(ended).toEqual([["3 calls · $31 raised"]]);
});
