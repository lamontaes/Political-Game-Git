import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { historyOf } from "../../../src/core2/past-history";
import type { PersonId } from "../../../src/core2/types";
import { composeJournal } from "../../../src/director/journal";

// The Journal's "came with me" after a move names the children the move's
// own record says came (the moves engine writes them: the children at home
// that day). It once named every child born before the move, so a mother
// whose grown daughter lived elsewhere wrote "My daughter Alexis came with
// me" beside a record that names only the mother (Renee Okafor, Marietta OH,
// Dec 1, 2026). The oracle is the move record's people and `childIds`, read
// independently of the Journal. A place is drawn on a seed nobody chose;
// a place with no mover who left an older child behind is passed over.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");

it(`a move's Journal line names only the children its record says came, seed ${seed}`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  try {
    for (let draw = 0; draw < 6; draw += 1) {
      const place = drawPlace(seed, `journal-moved-with:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      let checked = 0;
      let left = 0;
      for (const person of core.people.values()) {
        if (!person.alive || person.tier === "husk") continue;
        const move = historyOf(
          core,
          { person: person.id },
          { kinds: ["person.moved-in"], from: "past" },
        )[0];
        if (!move) continue;
        const came = new Set<string>([
          ...move.personIds,
          ...String(move.facts?.childIds ?? "")
            .split(" ")
            .filter(Boolean),
        ]);
        const stayed = [...(person.pastFacts ?? [])].filter(
          (fact) =>
            fact.kind === "family:child" &&
            fact.date < move.date &&
            !came.has(String(fact.facts?.otherPersonId)),
        );
        if (!stayed.length) continue;
        left += 1;
        core.focusPersonIds.add(person.id);
        director.watch(core, person.id);
        const lines = composeJournal(
          core,
          director,
          person.id as PersonId,
        ).flatMap((chapter) => chapter.lines);
        for (const line of lines) {
          if (!line.sourceRecordIds.includes(move.id)) continue;
          checked += 1;
          for (const fact of stayed)
            expect(
              line.sourceRecordIds,
              `${where}: ${person.id}'s move ${move.id} on ${move.date} does not name ${String(fact.facts?.otherPersonId)}, yet the line "${line.text}" reads that child`,
            ).not.toContain(String(fact.facts?.otherPersonId));
        }
        if (checked >= 3) break;
      }
      if (!checked) {
        passedOver.push(
          `${where}: ${left} movers left a child behind, ${checked} move lines`,
        );
        continue;
      }
      return;
    }
    throw new Error(
      `no drawn place had a move line past a child who stayed: ${passedOver.join("; ")}`,
    );
  } finally {
    setBookkeeping(true);
  }
}, 3_600_000);
