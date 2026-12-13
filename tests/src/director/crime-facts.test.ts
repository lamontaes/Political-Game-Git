/**
 * The accusation scene's facts come from the crime the complaint is about
 * (the CTO, Dec 11, 12:21 a.m., on #11686: "Pass them to the scene so a line
 * can say what the money was and which side the player was on"). HAND-STAGED:
 * the player offers officials money for a road contract and each refuses, as
 * accusation-variants.test.ts stages it; the crime, the complaint and the
 * accusation record are the engines' own. A drawn place each run, named.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { considerBribe } from "../../../src/core2/modules/corruption";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { bribeCrimeFacts } from "../../../src/director/crime-facts";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

it(`an accusation's facts name the bribe it is about (seed ${seed})`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const place = drawPlace(seed, `crime-facts:${attempt}`);
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core, playerId } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const me = playerId as PersonId;
    advanceCore(core, addDays(makeIsoDate(core.date), 30));
    core.people.get(me)!.liquidMinor = 5_000_000;
    const officials = [...core.people.values()]
      .filter((p) => p.alive && p.id !== me && p.tier !== "husk")
      .sort((a, b) => a.id.localeCompare(b.id))
      .slice(0, 25);
    for (const official of officials)
      considerBribe(api, {
        offererId: me,
        officialId: official.id,
        stakeMinor: 20_000_000,
        subjectId: `contract:${place.key}:highways:${core.date}`,
        pick: { offer: true, take: false },
      });
    let accused;
    for (let day = 0; day < 20 && !accused; day += 1) {
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
      accused = [...core.durableLog.values()].find(
        (row) => row.kind === "justice.accused" && row.personIds[0] === me,
      );
    }
    if (!accused) {
      tried.push(`${where}: no complaint`);
      continue;
    }
    const accuserId = accused.personIds[1] as PersonId;
    const say = (person: { id: string }) => {
      const row = core.people.get(person.id as PersonId)!;
      return `${row.givenName} ${row.familyName}`;
    };
    const facts = bribeCrimeFacts(core, accused, accuserId, me, say);
    const text = Object.fromEntries(
      Object.entries(facts).map(([key, fact]) => [key, fact.text]),
    );
    process.stdout.write(`CRIME FACTS ${where}: ${JSON.stringify(text)}\n`);
    expect(text["charge-bribery"], where).toBe("yes");
    expect(text["bribe-amount"], where).toMatch(/\$/);
    expect(text["bribe-day"], where).toBeTruthy();
    expect(text["bribe-offerer"], where).toBe(say({ id: me }));
    expect(text["bribe-official"], where).toBe(say({ id: accuserId }));
    expect(text["you-offered"], where).toBe("yes");
    expect(text["bribe-taken"], where).toBeUndefined();
    expect(text["favor-contract"], where).toBe("contract");
    expect(text.wanted, where).toBe("the road contract");
    for (const fact of Object.values(facts))
      expect(fact.sourceRecordIds, where).toContain(accused.id);
    return;
  }
  throw new Error(`no accusation staged: ${tried.join("; ")}`);
}, 1_200_000);
