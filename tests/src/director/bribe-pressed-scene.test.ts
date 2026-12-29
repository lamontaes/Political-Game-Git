import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  BRIBE_OFFERED,
  BRIBE_PRESSED,
  considerBribe,
} from "../../../src/core2/modules/corruption";
import { coreAPI, registerModule } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";

// The open threat (owner, Nov 8: "subtle and open threats"). Someone offers the
// player's seat a bribe through the corruption engine; the player hands it
// back in the scene (the reply the scene writes); the engine writes the
// refusal, and the offerer's own reasons decide whether they press. When they
// do, the director stages the pressure as a scene for the player, citing the
// press record. Offers are asked of the player the way a lobbyist's would be;
// the answer is the scene's own reply record.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ATTEMPTS = 3;

it(`an offerer who presses after a refusal is a scene for the player (seed ${seed})`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(`${seed}:${attempt}`, "bribe-pressed");
    const where = `${place.name} (${place.key}), seed ${seed}:${attempt}`;
    const { core, director, playerId } = buildBenchWorld(
      place.seed,
      gameStartDate(),
      { twoLevel: true, placeKey: place.key },
    );
    const api = coreAPI(core);
    const me = playerId as PersonId;
    core.focusPersonIds.add(me);
    director.watch(core, me);
    const pressedIds: string[] = [];
    registerModule(core, {
      id: "test-pressed-tap",
      eventKinds: [BRIBE_PRESSED],
      onEvent: (_api, event) => {
        pressedIds.push(event.id);
      },
    });
    const adults = townResidentsByCash(core, coreAPI(core))
      .filter(
        (person) =>
          person.alive &&
          person.tier !== "husk" &&
          person.id !== me &&
          person.birthDate <= "2000-01-01",
      )
      .slice(0, 80);
    let pressedCrime: string | undefined;
    let offers = 0;
    for (const offerer of adults) {
      const record = considerBribe(api, {
        offererId: offerer.id,
        officialId: me,
        stakeMinor: 50000000,
        // A contract award's id (contracts.ts), so the favor is a contract the scene can name.
        subjectId: `contract:fixture:${offerer.id}:highways:2025-01-01`,
      });
      if (!record?.pending) continue;
      offers += 1;
      const before = pressedIds.length;
      // The player hands it back in the scene.
      api.emit({
        id: `scene.reply:test:${record.id}`,
        date: core.date,
        kind: "scene.reply",
        personIds: [me, offerer.id],
        placeId: core.people.get(me)!.placeId,
        facts: {
          typeKey: "bribe-offer",
          causeId: `${BRIBE_OFFERED}:${record.id}`,
          ending: "handed-back",
        },
        source: { tag: "SOURCED", asOf: core.date, citation: "test" },
      });
      if (pressedIds.length > before) {
        pressedCrime = record.id;
        break;
      }
    }
    if (!pressedCrime) {
      tried.push(`${where}: ${offers} offers to the player, none pressed`);
      continue;
    }
    advanceCore(core, addDays(makeIsoDate(core.date), 3));
    const book = director.ledger.people.get(me)!;
    const entry = book.schedule.find((row) =>
      row.bindings.some((binding) => binding.typeKey === "bribe-pressed"),
    );
    expect(
      entry,
      `${where}: a bribe-pressed moment for ${pressedCrime}`,
    ).toBeTruthy();
    const moment = book.momentsById.get(entry!.momentId)!;
    expect(moment.causeId, where).toBe(`${BRIBE_PRESSED}:${pressedCrime}`);
    return;
  }
  throw new Error(`no pressed scene: ${tried.join("; ")} (seed ${seed})`);
}, 1_800_000);
