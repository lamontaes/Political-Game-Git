import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { gameStartDate } from "../../../src/core2/game-start";
import { familyFactsOf } from "../../../src/core2/closeness";
import { buildBenchWorld } from "../../../src/bench/world";
import { knownCard } from "../../../src/bench/card";

// A family member's card, seen by the player, never lists the player among
// that person's people: "Between us" already says the tie (CTO, Dec 10, on
// #10337: Alicia Kim's card listed "Nicholas Kim (partner)", the player).
// The bench world on a seed nobody chose, every module installed; a draw
// whose player has no family yet is passed over and named, and the next
// seed drawn.
type Built = ReturnType<typeof buildBenchWorld>;
const passedOver: string[] = [];
let world: Built | undefined;
let seed = "";
let kinIds: string[] = [];
for (let draw = 0; !world; draw++) {
  seed =
    process.env.CARD_KIN_SEED && draw === 0
      ? process.env.CARD_KIN_SEED
      : randomBytes(8).toString("hex");
  const built = buildBenchWorld(seed, gameStartDate(), { twoLevel: true });
  const player = built.core.people.get(built.playerId!);
  kinIds = [...familyFactsOf(player)]
    .filter(([id]) => built.core.people.get(id)?.alive)
    .map(([id]) => id);
  if (kinIds.length) world = built;
  else
    passedOver.push(
      `${built.place.key} (seed ${seed}): the player has no living family`,
    );
}
process.stdout.write(
  `card-viewer-not-kin: ${world.place.key}, seed ${seed}; passed over: ${passedOver.join("; ") || "none"}\n`,
);

describe(`a family member's card seen by the player (${world.place.key}, seed ${seed})`, () => {
  it("lists that person's family without the player", () => {
    const { core, playerId } = world!;
    for (const kinId of kinIds) {
      const card = knownCard(core, playerId!, kinId);
      expect(
        card.family.map((kin) => kin.personId),
        `${kinId}'s card`,
      ).not.toContain(playerId);
    }
  });
});
