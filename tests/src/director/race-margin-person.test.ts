import { expect, it } from "vitest";
import type { CoreState } from "../../../src/core2/types";
import { raceMargin } from "../../../src/director/race-margin";

// A race's width is read for the person it is told to (R16, Dec 4): a
// winner's lead over the first who missed the cut, a loser's gap behind the
// first finisher, over the votes cast. Without a person it is the winner's
// lead over the runner-up, as the Journal has always read it. These are
// hand-built result records, so they prove the rule's edges; the played
// world's own scenes are checked in race-margin-facts.test.ts.
const core = (totals: Record<string, number>, outIds: string[]) =>
  ({
    durableLog: new Map([
      [
        "r",
        {
          facts: {
            totals: JSON.stringify(totals),
            outIds: JSON.stringify(outIds),
          },
        },
      ],
    ]),
  }) as unknown as CoreState;

it("a third-place finisher in a close race for first is not close", () => {
  const state = core({ a: 55, b: 50, c: 2 }, ["b", "c"]);
  expect(raceMargin(state, "r")).toBe("close");
  expect(raceMargin(state, "r", "a")).toBe("close");
  expect(raceMargin(state, "r", "b")).toBe("close");
  expect(raceMargin(state, "r", "c")).toBe("wide");
});

it("a winner of one of several seats leads the first who missed the cut, and with nobody missing has no rival", () => {
  expect(
    raceMargin(core({ a: 60, b: 58, c: 20, d: 19 }, ["d"]), "r", "a"),
  ).toBe("wide");
  expect(raceMargin(core({ a: 60, b: 58, c: 20 }, []), "r", "a")).toBe("alone");
  expect(raceMargin(core({ a: 60, b: 58, c: 20 }, []), "r")).toBe("close");
});

it("a person outside the count, a lone candidate and a record with no totals read as before", () => {
  expect(raceMargin(core({ a: 60, b: 40 }, ["b"]), "r", "z")).toBe("wide");
  expect(raceMargin(core({ a: 60 }, []), "r", "a")).toBe("alone");
  expect(raceMargin(core({}, []), "r", "a")).toBe("middle");
});
