/**
 * The swearing-in's facts say the office's level and its state (owner, Dec 3,
 * Story B's SB1 gap: a real oath names the level's constitution). A player
 * is sworn into one seat of each level at a drawn place, the way a count seats
 * a winner (`seatWinner`), and the facts the scene reads (`swornLevelFacts`,
 * which `composeBinding` merges into the scene's facts) come from the offices
 * engine's own rows: `level-<level>` for the level, `state` for the state's
 * name, and no `state` for the presidency. The scene itself composes once the
 * Story B oath lines are in the bank, so this reads the facts, not the lines.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { coreStateName } from "../../../src/core2/place-lookup";
import { seatWinner, townSeats } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";
import { buildBenchWorld } from "../../../src/bench/world";
import { swornLevelFacts } from "../../../src/director/purpose-scene";
import { stateInSentence } from "../../../src/director/words";
import { swornOffice, TOOK_OFFICE } from "../../../src/director/swearing-in";

const SEED = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
/** One office kind of each level of government a player may be sworn into. */
const KINDS = ["council", "county-board", "governor", "us-house", "president"];

it(`the swearing-in's facts carry the office's level and state at a drawn place (seed ${SEED})`, () => {
  setBookkeeping(false);
  const place = drawPlace(SEED, "swearing-in-level-state");
  const where = `${place.name} (${place.key}), seed ${SEED}`;
  const stateName = stateInSentence(coreStateName(place.state.slice(3))!);
  const seen: string[] = [];
  const passedOver: string[] = [];
  for (const kind of KINDS) {
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const { core } = world;
    const api = coreAPI(core);
    const found = townSeats(api).find((row) => row.office.kind === kind);
    if (!found) {
      passedOver.push(`${kind}: this place's world holds no such seat`);
      continue;
    }
    const playerId = core.playerId!;
    const player = core.people.get(playerId)!;
    seatWinner(api, {
      seatId: found.seat.id,
      officeId: found.office.id,
      personId: playerId,
      identity: {
        givenName: player.givenName,
        familyName: player.familyName,
        gender: "recorded",
        birthDate: player.birthDate,
        homeState: place.state,
      },
      party: null,
      endDate: null,
      reached: `elected ${core.date}`,
      resultId: `swearing-in-level-state:${found.seat.id}`,
      title: found.office.title,
      winnerId: playerId,
      news: true,
    });
    advanceCore(core, addDays(makeIsoDate(core.date), 1));
    const took = [...core.durableLog.values()].find(
      (row) => row.kind === TOOK_OFFICE && row.personIds.includes(playerId),
    );
    expect(took, `${where}: ${kind}: no took-office record`).toBeTruthy();
    const sworn = swornOffice(core, took!.id);
    expect(sworn, `${where}: ${kind}: no sworn office`).toBeTruthy();
    const facts = swornLevelFacts(sworn!, took!.id);
    const level = found.office.level;
    // The level: one `level-<level>` fact, and no other level's.
    expect(
      Object.keys(facts).filter((key) => key.startsWith("level-")),
      `${where}: ${kind}`,
    ).toEqual([`level-${level}`]);
    expect(facts[`level-${level}`]!.sourceRecordIds, where).toEqual([
      took!.id,
      found.office.id,
    ]);
    // The state: the state the office sits in, from the offices engine's rows.
    // Every office a place's player can be sworn into but the president's is in
    // the place's own state.
    if (kind === "president") {
      expect(facts.state, `${where}: the presidency has no state`).toBe(
        undefined,
      );
    } else {
      expect(facts.state?.text, `${where}: ${kind}`).toBe(stateName);
      expect(facts.state!.sourceRecordIds, where).toEqual([
        took!.id,
        found.office.id,
      ]);
    }
    seen.push(`${kind}=${level}${facts.state ? `/${facts.state.text}` : ""}`);
  }
  process.stdout.write(
    `swearing-in level and state at ${where}: ${seen.join(", ")}; passed over: ${passedOver.join("; ") || "none"}\n`,
  );
  // A place with no seat of a kind is named above; it must still hold a city
  // or county seat and a state one, or the test proved nothing.
  expect(
    seen.length,
    `${where}: passed over ${passedOver.join("; ")}`,
  ).toBeGreaterThanOrEqual(3);
}, 300_000);
