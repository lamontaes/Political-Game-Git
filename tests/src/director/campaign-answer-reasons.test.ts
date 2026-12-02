import { describe, expect, it } from "vitest";
import { adults, core, player } from "../../support/scene-talk-fixture";
import { campaignAnswer } from "../../../src/director/campaign-answer";

// The owner, Dec 1: "the 3-word answers and the nothing and the no". A person's
// yes or no to the player's volunteer or endorse ask is worded through the one
// scene word maker. The speaker now talks to the player by first name and from
// their own town (the same two facts every scene sets), so an answer can say
// why in more than three words: a line of four or more words must carry a slot
// (tests/guards/english/line-inserts.test.ts).
describe("a person's answer to a campaign ask", () => {
  const speakers = adults.filter((row) => row.id !== player.id).slice(0, 40);
  const answers = speakers.flatMap((speaker) =>
    (["volunteer", "endorse"] as const).flatMap((ask) =>
      [true, false].map((yes) => ({
        ask,
        yes,
        said: campaignAnswer(core, {
          speakerId: speaker.id,
          playerId: player.id,
          ask,
          yes,
          momentKey: `reasons|${speaker.id}`,
        }),
      })),
    ),
  );

  it("is worded for every speaker, ask and answer, with every slot filled", () => {
    for (const { ask, yes, said } of answers) {
      expect(said, `${ask} ${yes ? "yes" : "no"}`).toBeTruthy();
      expect(said!.text).not.toMatch(/[{}]/);
    }
  });

  it("says the player's first name in some answers and gives some a reason of more than three words", () => {
    const named = answers.filter(({ said }) =>
      said!.text.includes(player.givenName),
    );
    expect(named.length).toBeGreaterThan(0);
    const reasoned = answers.filter(
      ({ said }) => said!.text.split(/\s+/).length > 6,
    );
    expect(reasoned.length).toBeGreaterThan(0);
  });
});
