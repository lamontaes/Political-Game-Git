// The writers' page carries notes to us: stage directions, brackets and "go to"
// lines. None of them may reach the player.
import { describe, expect, it } from "vitest";
import script from "../../../data/english/fundraiser.json";

const NOTE = /[()[\]*_#]|go to|next time|Keep that/i;
/** Filled from the player's record before the line is shown. */
const FILLED = /\[your first name\]|\[the office\]/g;

describe("the fundraiser's words", () => {
  it("shows the player no note, bracket or instruction", () => {
    const shown = Object.values(script.nodes).flatMap((node) => [
      ...node.lines.map((line) => line[1]!),
      ...[...node.choices, node.silent].flatMap((choice) => [
        ...("say" in choice ? [choice.say] : []),
        ...choice.reply.map((line) => line[1]!),
      ]),
    ]);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.filter((text) => NOTE.test(text.replace(FILLED, "")))).toEqual(
      [],
    );
  });

  it("offers words that name the time only when the clock fits", () => {
    const choices = Object.values(script.nodes).flatMap((node) => [
      ...node.choices,
      node.silent,
    ]);
    const timed = choices.filter((choice) =>
      choice.reply.some((line) => /tonight|weeknight/i.test(line[1]!)),
    );
    expect(timed.length).toBeGreaterThan(0);
    expect(timed.filter((choice) => !("when" in choice))).toEqual([]);
  });
});
