// @vitest-environment node
// A story's page in the News menu reads whatever text the kept story holds and never throws:
// printed paragraphs, a broadcast, a lede, or the worded reason it has none. Two drawn places.
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import controls from "../../../src/bench/data/controls.json";
import { storyHeadline, storyText } from "../../../src/bench/ui/newspaper.mjs";

const none = controls.news.noStoryText;

for (const seed of ["news-reader-a", "news-reader-b"]) {
  const place = drawPlace(seed);
  describe(`story text, ${place.name} (${place.state}), seed ${seed}`, () => {
    const ctx = `${place.key} ${seed}`;
    it("does not throw on a story with neither paragraphs nor broadcast", () => {
      expect(
        storyText({ headline: `Headline ${place.name}` }, none),
        ctx,
      ).toEqual([none]);
    });
    it("reads the lede when that is all the story holds", () => {
      expect(
        storyText({ headline: "H", lede: `Lede for ${place.name}.` }, none),
        ctx,
      ).toEqual([`Lede for ${place.name}.`]);
    });
    it("does not print a lede that only repeats the headline", () => {
      expect(storyText({ headline: "H", lede: "H" }, none), ctx).toEqual([
        none,
      ]);
    });
    it("does not print a lede that stands in for the headline when it is all the story holds", () => {
      const lede = `${place.name}: the race for council member is decided.`;
      // No headline of its own: the page prints the lede as the headline, so the body has nothing left.
      expect(storyText({ lede }, none), ctx).toEqual([none]);
      expect(storyText({ lede, paragraphs: [lede] }, none), ctx).toEqual([
        none,
      ]);
      expect(
        storyText({ lede, broadcast: [{ text: lede }] }, none),
        ctx,
      ).toEqual([none]);
    });
    it("does not print a first paragraph that only repeats the headline (the lede stands in for one)", () => {
      const lede = `${place.name}: the race for council member is decided.`;
      expect(
        storyText(
          { lede, paragraphs: [lede, "The count was 61 to 12."] },
          none,
        ),
        ctx,
      ).toEqual(["The count was 61 to 12."]);
      expect(
        storyText(
          { headline: lede, lede, paragraphs: [lede, "A second line."] },
          none,
        ),
        ctx,
      ).toEqual(["A second line."]);
      // A paragraph that is not the headline's words stays, and so does a repeat later in the text.
      expect(
        storyText({ headline: "H", paragraphs: ["Not H.", "H"] }, none),
        ctx,
      ).toEqual(["Not H.", "H"]);
    });
    it("drops a first line that repeats the headline the page prints, for a story with no headline of its own", () => {
      // The page prints `storyHeadline(story)`: the headline, else the lede, else the newscast's
      // first line. A story with only a broadcast is headed by its first spoken line, so the body
      // does not open on it again.
      const first = `Tonight in ${place.name}.`;
      expect(
        storyText({ broadcast: [{ text: first }, { text: "Second." }] }, none),
        ctx,
      ).toEqual(["Second."]);
      expect(storyHeadline({ broadcast: [{ text: first }] }), ctx).toBe(first);
      // A broadcast whose first line is not the headline is read whole.
      expect(
        storyText(
          { headline: "H", broadcast: [{ text: first }, { text: "Second." }] },
          none,
        ),
        ctx,
      ).toEqual([first, "Second."]);
    });
    it("reads a broadcast", () => {
      expect(
        storyText({ headline: "H", broadcast: [{ text: "Tonight." }] }, none),
        ctx,
      ).toEqual(["Tonight."]);
    });
    it("prefers printed paragraphs", () => {
      expect(
        storyText(
          { paragraphs: ["One.", "Two."], broadcast: [{ text: "x" }] },
          none,
        ),
        ctx,
      ).toEqual(["One.", "Two."]);
    });
  });
}
