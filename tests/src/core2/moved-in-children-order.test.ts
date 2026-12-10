import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { knownCard } from "../../../src/bench/card";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { livesElsewhere } from "../../../src/core2/modules/people";
import { preStartHistory } from "../../../src/core2/past";
import type { CoreState, PersonId } from "../../../src/core2/types";

setBookkeeping(false);

// One history (owner, Nov 25): the record of a person's move into the county,
// with the children who came with them, is the same whichever relative's card
// was opened first. Two co-parents elsewhere with a child at home each read the
// other's arrival to settle who brought the child; the first opened used to see
// the other as never having arrived. The case needs two relatives elsewhere
// who share a young child, so it draws places until one has them, names the
// places it passed over, and fails by name when none does.
const seed = process.env.MOVED_IN_SEED ?? randomBytes(8).toString("hex");
const ATTEMPTS = Number(process.env.MOVED_IN_ATTEMPTS ?? 12);
const REPRO = { seed: "50fe2d1143af", key: "7212806", label: "named repro" };

const build = (worldSeed: string, key: string) =>
  buildBenchWorld(worldSeed, gameStartDate(), { twoLevel: true, placeKey: key })
    .core;

/** Relatives elsewhere on the player's list: those whose card could be opened. */
function relativesElsewhere(core: CoreState): PersonId[] {
  const player = core.people.get(core.playerId as PersonId)!;
  return [...new Set([...player.familyIds, ...player.knownIds])]
    .map((id) => core.people.get(id as PersonId))
    .filter((person) => person && livesElsewhere(core, person))
    .map((person) => person!.id)
    .sort();
}

/** Two of them who are parents of one child still at home. */
function coParents(core: CoreState, ids: readonly PersonId[]): PersonId[] {
  for (const id of ids) {
    const person = core.people.get(id)!;
    for (const fact of person.pastFacts ?? []) {
      if (fact.kind !== "family:child") continue;
      const child = core.people.get(fact.facts?.otherPersonId as PersonId);
      if (!child || !child.alive || child.householdId !== person.householdId)
        continue;
      const other = ids.find(
        (candidate) =>
          candidate !== id &&
          (core.people.get(candidate)!.pastFacts ?? []).some(
            (row) =>
              row.kind === "family:child" &&
              row.facts?.otherPersonId === child.id,
          ),
      );
      if (other) return [id, other];
    }
  }
  return [];
}

const movedIn = (core: CoreState, id: string) =>
  JSON.stringify(
    preStartHistory(core, { personId: id as PersonId }).filter(
      (row) => row.kind === "person.moved-in",
    ),
  );

it(`a move's children are the same whichever co-parent's card is opened first (seed ${seed})`, () => {
  const passedOver: string[] = [];
  const places = [
    {
      seed: REPRO.seed,
      key: REPRO.key,
      where: `${REPRO.label} (${REPRO.key}), seed ${REPRO.seed}`,
    },
    ...Array.from({ length: ATTEMPTS }, (_, attempt) => {
      const place = drawPlace(seed, `moved-in-children:${attempt}`);
      return {
        seed: place.seed,
        key: place.key,
        where: `${place.name} (${place.key}), seed ${place.seed}`,
      };
    }),
  ];
  let proved = 0;
  for (const place of places) {
    if (proved >= 2) break;
    const a = build(place.seed, place.key);
    const pair = coParents(a, relativesElsewhere(a));
    if (pair.length === 0) {
      passedOver.push(
        `${place.where} (no two relatives elsewhere share a child at home)`,
      );
      continue;
    }
    const playerId = a.playerId as PersonId;
    for (const id of pair) knownCard(a, playerId, id);
    // The same world, the same two cards, the other order and one twice.
    const b = build(place.seed, place.key);
    for (const id of [...pair].reverse()) knownCard(b, playerId, id);
    knownCard(b, playerId, pair[0]!);
    for (const id of pair)
      expect(
        movedIn(b, id),
        `${place.where}: ${id}'s move differs by order`,
      ).toBe(movedIn(a, id));
    // Never both: the child comes with the parent whose arrival is earliest.
    const withChildren = pair.filter((id) =>
      movedIn(a, id).includes('"childIds"'),
    );
    expect(
      withChildren.length,
      `${place.where}: both co-parents bring the children`,
    ).toBeLessThanOrEqual(1);
    if (withChildren.length === 0) {
      passedOver.push(
        `${place.where} (the order did not matter, and neither brought a child: both came before it was born)`,
      );
      continue;
    }
    process.stdout.write(
      `moved-in-children: ${place.where}; ${withChildren[0]} brings them; passed over ${passedOver.length ? passedOver.join("; ") : "none"}\n`,
    );
    proved += 1;
  }
  process.stdout.write(
    `moved-in-children: ${proved} place(s) held the case; passed over ${passedOver.length ? passedOver.join("; ") : "none"}\n`,
  );
  if (proved === 0)
    throw new Error(
      `no place had two relatives elsewhere sharing a child at home (seed ${seed}); passed over ${passedOver.join("; ")}`,
    );
}, 1_800_000);
