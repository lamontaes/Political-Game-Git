import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { historyOf } from "../../../src/core2/past-history";
import type { PersonId } from "../../../src/core2/types";
import { composeJournal, placeLabel } from "../../../src/director/journal";

// A chapter titled by a place is titled by where its own first record
// happened. It was titled by where the person lives now, so a chapter that
// opens "I was born in Haskins" was headed "Marietta, Ohio 1981 to 2004"
// (Renee Okafor, Marietta OH, Dec 1, 2026). The oracle is the history
// reader's place for the record the chapter's first line stands on, read
// independently of the Journal. A place is drawn on a seed nobody chose; a
// place with no person whose first record happened elsewhere is passed over.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");

it(`a chapter titled by a place names where its first record happened, seed ${seed}`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  try {
    for (let draw = 0; draw < 6; draw += 1) {
      const place = drawPlace(seed, `journal-chapter-title:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      let checked = 0;
      let elsewhere = 0;
      for (const person of core.people.values()) {
        if (!person.alive || person.tier === "husk") continue;
        const there = new Map(
          historyOf(core, { person: person.id }, { from: "past" }).flatMap(
            (event) =>
              event.placeId ? [[event.id, event.placeId] as const] : [],
          ),
        );
        const now = placeLabel(person.placeId);
        core.focusPersonIds.add(person.id);
        director.watch(core, person.id);
        const first = composeJournal(core, director, person.id as PersonId)[0];
        const line = first?.lines[0];
        if (!first || !line || !now) continue;
        const recordId = line.sourceRecordIds.find((id) => there.has(id));
        const happened = recordId ? placeLabel(there.get(recordId)) : null;
        if (!happened || happened === now) continue;
        // Only a chapter titled by a place says one: the title carries the
        // place the person lives now, or the one the record names.
        if (!first.title.includes(now) && !first.title.includes(happened))
          continue;
        elsewhere += 1;
        expect(
          first.title,
          `${where}: ${person.id}'s first chapter "${first.title}" stands on ${recordId}, which happened in ${happened}, not ${now}`,
        ).toContain(happened);
        checked += 1;
        if (checked >= 3) break;
      }
      if (!checked) {
        passedOver.push(
          `${where}: ${elsewhere} first chapters titled by a place`,
        );
        continue;
      }
      return;
    }
    throw new Error(
      `no drawn place had a first chapter titled by a place other than where the person lives: ${passedOver.join("; ")}`,
    );
  } finally {
    setBookkeeping(true);
  }
}, 3_600_000);
