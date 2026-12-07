import { expect, it } from "vitest";
import { renderLine } from "../../../src/english/bank-line";

// The line's own "a" before a slot whose words open on a vowel sound says
// "an" (the CTO, Dec 2: "I came into a America"); one that sounds like a
// consonant ("a union") keeps "a".
const say = (text: string, value: string) =>
  renderLine({
    seed: "an-test",
    surface: "dialogue",
    holderId: "person:a",
    bankKey: "an-test",
    version: "1",
    variants: [{ key: "an-test.1", text }],
    facts: { nation: { text: value, sourceRecordIds: ["test:nation"] } },
    momentKey: "an-test",
    fallbackSourceId: "test:nation",
  })?.text;

it("says 'an' before a slot that opens on a vowel sound, and 'a' before one that does not", () => {
  expect(say("I came into a {{nation}} that was hurting.", "America")).toBe(
    "I came into an America that was hurting.",
  );
  expect(say("It is a {{nation}} worth the work.", "union of states")).toBe(
    "It is a union of states worth the work.",
  );
  expect(say("It is a {{nation}} worth the work.", "country")).toBe(
    "It is a country worth the work.",
  );
});

it("says 'an' in an address sentence worded from its pieces, the one the State of the Union said 'a America' in", async () => {
  const { sentenceText } = await import("../../../src/director/address-render");
  expect(
    sentenceText({
      pieces: [
        "outline-call.report.w2-i-came-into-a-nation-that-was-already-carrying-a",
      ],
      values: { nation: "America" },
    }),
  ).toBe(
    "I came into an America that was already carrying a heavy load, and I say so to explain, not to excuse.",
  );
});
