import { expect, it } from "vitest";
import { SITUATION_LIBRARY } from "../../../src/director/scheduling";
const type = SITUATION_LIBRARY.types.find((row) => row.key === "bribe-offer")!;
it("fires from the engine's offer record and from nothing else", () => {
  expect(type.causes).toHaveLength(1);
  expect(type.causes[0]).toMatchObject({
    causeRecord: "corruption.bribe-offered",
    match: { label: "cause:event:corruption.bribe-offered" },
  });
  expect(type.causes[0]!).not.toHaveProperty("awaitingProducer");
});
