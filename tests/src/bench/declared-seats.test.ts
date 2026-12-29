import { describe, expect, it } from "vitest";
import { declaredSeats, settledSeats } from "../../../src/bench/results";

const seat = (winnerId: string, recountId?: string) => ({
  winnerId,
  winnerCandidateId: winnerId,
  ...(recountId ? { recountId } : {}),
});

describe("seats in a race for several", () => {
  it("keeps the decided seats while one is recounted", () => {
    const totals = { a: 9, b: 7, c: 5, d: 4 };
    const counts = [seat("a"), seat("b"), seat("c", "recount:c")];
    expect(settledSeats(counts, totals)).toBeNull();
    expect([...declaredSeats(counts, totals).keys()]).toEqual(["a", "b"]);
  });
});
