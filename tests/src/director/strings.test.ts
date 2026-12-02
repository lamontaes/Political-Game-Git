/**
 * The director's strings (src/director/strings.ts): the cards a moment's
 * strings reach are exactly the causes the full library loop would try,
 * in the library's own order, and a record's rows are the rows that name its
 * kind.
 */
import { describe, expect, it } from "vitest";
import { CIRCUMSTANCES } from "../../../src/director/circumstance";
import { SITUATION_LIBRARY } from "../../../src/director/scheduling";
import {
  cardsByString,
  causesOnMoment,
  rowsOnRecord,
} from "../../../src/director/strings";

const index = cardsByString(SITUATION_LIBRARY, CIRCUMSTANCES);

/** The causes the full loop tried before the index: every type, every cause, in order. */
function everyCauseThatCouldMatch(moment: {
  label: string;
  causeKind: string;
}) {
  const out: unknown[] = [];
  for (const type of SITUATION_LIBRARY.types)
    for (const cause of type.causes) {
      const match = cause.match;
      if (!match) continue;
      if (match.label !== undefined && match.label !== moment.label) continue;
      if (
        match.labelPrefix !== undefined &&
        !moment.label.startsWith(match.labelPrefix)
      )
        continue;
      if (match.causeKind !== undefined && match.causeKind !== moment.causeKind)
        continue;
      out.push(cause);
    }
  return out;
}

describe("the director's strings", () => {
  it("is built once per library", () => {
    expect(cardsByString(SITUATION_LIBRARY, CIRCUMSTANCES)).toBe(index);
  });

  it("reaches the same causes as the full loop, in library order, for every label the library names", () => {
    const moments: { label: string; causeKind: string }[] = [
      { label: "no-such-label", causeKind: "no-such-kind" },
    ];
    for (const type of SITUATION_LIBRARY.types)
      for (const cause of type.causes) {
        const match = cause.match;
        if (!match) continue;
        moments.push({
          label: match.label ?? `${match.labelPrefix ?? ""}x`,
          causeKind: match.causeKind ?? "no-such-kind",
        });
      }
    expect(moments.length).toBeGreaterThan(1);
    for (const moment of moments)
      expect(causesOnMoment(index, moment).map((card) => card.cause)).toEqual(
        everyCauseThatCouldMatch(moment),
      );
  });

  it("gives a record's circumstance rows in file order, by the kinds each row names", () => {
    const kinds = new Set(CIRCUMSTANCES.rows.flatMap((row) => row.recordKinds));
    expect(kinds.size).toBeGreaterThan(0);
    for (const kind of kinds)
      expect(rowsOnRecord(index, kind)).toEqual(
        CIRCUMSTANCES.rows.filter((row) => row.recordKinds.includes(kind)),
      );
    expect(rowsOnRecord(index, "no-such-kind")).toEqual([]);
  });
});
