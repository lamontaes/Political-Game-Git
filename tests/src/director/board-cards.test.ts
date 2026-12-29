import { expect, it } from "vitest";
import { readExists } from "../../../src/director/arc-variant";
import { knownFact } from "../../../src/director/card-facts";
import { CIRCUMSTANCES } from "../../../src/director/circumstance";
import { SITUATION_LIBRARY } from "../../../src/director/scheduling";

it("every card's facts and reads are known", () => {
  for (const row of [...SITUATION_LIBRARY.types, ...CIRCUMSTANCES.rows]) {
    const id = "key" in row ? row.key : row.id;
    for (const fact of [...(row.requires ?? []), ...(row.excludes ?? [])])
      expect(knownFact(fact), `${id}: ${fact}`).toBe(true);
    for (const term of row.weights ?? [])
      expect(readExists(term.read), `${id}: ${term.read}`).toBe(true);
  }
});
