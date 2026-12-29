import { expect, it } from "vitest";
import situationFile from "../../../src/director/data/situation-types.json" with { type: "json" };
it("has at least sixteen situation types with a purpose", () => {
  expect(
    situationFile.types.filter((row) => "purpose" in row && row.purpose).length,
  ).toBeGreaterThanOrEqual(16);
});
