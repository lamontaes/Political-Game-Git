import { expect, it } from "vitest";
import { representativeVotes } from "../../../src/bench/government-bodies";

const member = { cardId: "person-a", name: "Jordan Gray", seatId: "seat-a" };
it("does not assign a missing vote by shared name, seat or a conflicting record", () => {
  const other = { cardId: "person-b", name: member.name };
  const seat = { cardId: "official:seat-a" };
  expect(representativeVotes([member], { yes: [], no: [] })).toEqual([]);
  expect(representativeVotes([member], { yes: [other], no: [seat] })).toEqual(
    [],
  );
  expect(
    representativeVotes([member], { yes: [member], no: [member] }),
  ).toEqual([]);
});
it("uses only the matched representative's recorded side", () => {
  const sameName = { cardId: "person-b", name: member.name };
  expect(
    representativeVotes([member, sameName], { yes: [sameName], no: [member] }),
  ).toEqual([
    { cardId: member.cardId, name: member.name, vote: "no" },
    { ...sameName, vote: "yes" },
  ]);
});
