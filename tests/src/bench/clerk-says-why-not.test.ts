/**
 * Where state law keeps a person to one office on a ballot, the clerk says so
 * when the player asks to file for a second (Hessen Cassel, Indiana; the CTO,
 * Dec 22, 2026: she turned the player away without a word). The place is
 * drawn from those whose law bars it; the test files for one race and asks
 * the counter for another on the same day.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import {
  chooseAtCounter,
  openBenchFilingVisit,
} from "../../../src/bench/filing";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { oneOfficeRule } from "../../../src/core2/elections-reads";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  checkEligibility,
  fileCandidacy,
  filingOfficeFor,
  openContests,
  playerContests,
} from "../../../src/core2/modules/elections";
import { placeStateKey } from "../../../src/core2/place-map";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const PLACES = 6;
const WEEKS = 104;
const RULE = "one-office-per-ballot";

it(`the clerk says why a second office on one ballot is refused (seed ${seed})`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let attempt = 0; attempt < PLACES; attempt += 1) {
    const place = drawPlace(seed, `clerk-says-why-not:${attempt}`, (key) => {
      const state = placeStateKey(key);
      return !!state && oneOfficeRule(state).rule === "barred";
    });
    const where = `${place.name}, ${place.state} (${place.key}), seed ${seed}, place seed ${place.seed}`;
    const { core, playerId } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const town = core.people.get(playerId!)?.placeId;
    const grown = [...core.people.values()]
      .filter(
        (row) =>
          row.alive && row.placeId === town && row.birthDate < "1990-01-01",
      )
      .sort((a, b) => a.id.localeCompare(b.id))
      .slice(0, 40);
    // Two races of one day, both open to one resident, whose counter takes both.
    const findPair = () => {
      const open = new Set(openContests(api).map((row) => row.id));
      for (const person of grown) {
        core.playerId = person.id as PersonId;
        const may = playerContests(api).filter(
          (row) =>
            open.has(row.id) &&
            checkEligibility(api, person.id, row.id).every((c) => c.met),
        );
        for (const first of may)
          for (const second of may)
            if (
              first.officeId !== second.officeId &&
              first.electionDate === second.electionDate
            )
              return { person, first, second };
      }
      return undefined;
    };
    let pair = findPair();
    for (let week = 0; week < WEEKS && !pair; week += 1) {
      advanceCore(core, addDays(makeIsoDate(core.date), 7));
      pair = findPair();
    }
    if (!pair) {
      tried.push(`${where}: no two races of one day open to one resident`);
      continue;
    }
    const me = pair.person.id as PersonId;
    core.playerId = me;
    const filed = fileCandidacy(api, {
      personId: me,
      contestId: pair.first.id,
      platform: [],
    });
    expect(["petitioning", "on-ballot"], where).toContain(filed.status);
    const refused = checkEligibility(api, me, pair.second.id)
      .filter((row) => !row.met)
      .map((row) => row.rule);
    if (!refused.includes(RULE)) {
      tried.push(`${where}: the law lets these two offices stand together`);
      continue;
    }
    const counter = openBenchFilingVisit(
      core,
      me,
      filingOfficeFor(api, pair.second.id).filedWith,
      10 * 60,
    );
    const before = counter.visit.lines.length;
    const after = chooseAtCounter(core, counter, `pick:${pair.second.id}`);
    const said = after.visit.lines.slice(before);
    process.stdout.write(
      `the clerk says why: ${where}; ${pair.first.title}, then ${pair.second.title}: ${said.map((row) => `${row.speaker}: ${row.text}`).join(" / ")}\n`,
    );
    const why = said.filter((row) => row.speaker === "clerk").at(-1)!;
    expect(why.text, where).toMatch(/the law here/i);
    // Nothing is left to file: the player takes the refusal.
    expect(
      after.visit.choices.map((row) => row.action.kind),
      where,
    ).toEqual(["done"]);
    return;
  }
  throw new Error(`No drawn place gave the case: ${tried.join("; ")}`);
}, 1_800_000);
