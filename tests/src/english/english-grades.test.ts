import { describe, expect, it } from "vitest";
import { createStableId } from "../../../src/core2/kernel/ids";
import {
  composeGroundedLine,
  type ComposedLineBank,
} from "../../../src/english/english-composition";
import type { GroundedEnglishPacket } from "../../../src/english/grounded-english";
describe("the line composer reads no grades (owner, Dec 2)", () => {
  const packet: GroundedEnglishPacket = {
    surface: "dialogue",
    momentKey: "event-talk-1",
    worldSeed: "grades-seed",
    bankVersion: "1",
    stage: "open",
    sourceRecordIds: [createStableId("event", "event-talk-1")],
    facts: {},
    speaker: { personId: createStableId("person", "sam"), traits: {} },
    viewer: { personId: createStableId("person", "dana"), traits: {} },
    knowledge: [],
  };
  const greet: ComposedLineBank = {
    key: "talk.greet",
    version: "1",
    surface: "dialogue",
    act: "greet",
    parts: {
      core: {
        variants: [
          { key: "hi", kind: "template", text: "hi." },
          { key: "hello", kind: "template", text: "hello." },
        ],
      },
    },
  };
  it("renders directly from the admitted variants", () => {
    for (const variant of greet.parts.core.variants) {
      const line = composeGroundedLine(packet, {
        ...greet,
        parts: { core: { variants: [variant] } },
      });
      expect(line.kind).toBe("rendered");
      if (line.kind === "rendered")
        expect(line.parts[0]!.variantKey).toBe(variant.key);
    }
  });
});
