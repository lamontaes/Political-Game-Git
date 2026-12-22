import { randomBytes } from "node:crypto";
import { describe, it, expect } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { closenessBetween } from "../../../src/core2/closeness";
import { ageInYears } from "../../../src/core2/kernel/dates";
import { gameStartDate } from "../../../src/core2/game-start";
import { lawChain } from "../../../src/core2/modules/laws";
import { coreAPI } from "../../../src/core2/state";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { createLifeCore } from "../../../src/core2/life";
import { createDirector } from "../../../src/director/ledger";
import {
  registerModuleStopV1,
  releaseModuleStopV1,
} from "../../../src/core2/player-stops-v1";
import { advancePlayerV1 } from "../../../src/core2/player-v1";
import { BenchPlayer } from "../../../src/bench/player";
import type { CoreInput } from "../../../src/core2/types";

// Controlled edge fixtures only; screen-receipt.json proves ordinary generated worlds.
const source = {
  tag: "SOURCED" as const,
  asOf: "2020-01-01",
  citation: "Explicit bench adapter edge fixture",
};
/**
 * The fixture world. A case that needs a quiet week sets the player's own
 * scene setting to allow no scene kind (setSceneFilter), leaving only the
 * stops the case registers.
 */
function fixture(birthDate = "1980-01-01", scenes = true) {
  const input: CoreInput = {
    seed: "bench-adapter-edge-fixture",
    startedAt: "2021-01-01",
    people: [
      {
        id: "other",
        givenName: "Second",
        familyName: "Resident",
        birthDate: "1982-01-01",
        placeId: "place",
        householdId: "home",
        tier: "weekly",
        traits: {},
        liquidMinor: 0,
        livingCostDailyMinor: 0,
        source,
        familyIds: [],
        knownIds: [],
      },
      {
        id: "person",
        givenName: "Fixture",
        familyName: "Resident",
        birthDate,
        placeId: "place",
        householdId: "home",
        tier: "weekly",
        traits: {},
        liquidMinor: 0,
        livingCostDailyMinor: 0,
        source,
        familyIds: [],
        knownIds: [],
      },
    ],
    households: [
      { id: "home", placeId: "place", memberIds: ["person", "other"], source },
    ],
    organizations: [],
    jobs: [],
    focusPersonIds: [],
    focusPlaceIds: [],
    calendarDates: [],
    gaps: [],
  };
  const director = createDirector();
  const core = createLifeCore(input, {
    modules: [director.module, { id: "fixture-offer-owner" }],
  });
  director.start(core);
  if (!scenes) director.setSceneFilter("person", [], "2021-01-01");
  const player = new BenchPlayer(core, director);
  player.select("person");
  return { core, director, player };
}
/** A calendar jump a year past the fixture's start. */
const A_YEAR_ON = "2022-01-02";
describe("bench public player adapter", () => {
  it("stops at a tied exact held deadline and refuses to waive it", () => {
    const { core, player } = fixture();
    const at = { date: "2021-01-02", minuteOfDay: 0 };
    const token = registerModuleStopV1(core, {
      moduleId: "fixture-offer-owner",
      recordId: "recorded-offer",
      controlledPersonId: "person",
      at,
      kind: "offer-deadline",
      reasonKey: "recorded-offer-expiration",
      source,
      hold: true,
    });
    const result = player.advance("calendar", A_YEAR_ON);
    expect(result.packet.kind).toBe("stop");
    expect(result.packet.at).toEqual(at);
    expect(result.earliest?.at).toEqual(at);
    if (result.packet.kind !== "stop")
      throw new Error("Expected deadline stop");
    expect(
      player.resume({ kind: "stop", pauseId: result.packet.pauseId }).packet,
    ).toBe(result.packet);
    releaseModuleStopV1(core, token);
    expect(
      player.resume({ kind: "stop", pauseId: result.packet.pauseId }).packet,
    ).not.toBe(result.packet);
  });
  it("does not invent scores for an absent record", () => {
    const { player, core } = fixture();
    const before = core.sequence;
    const trace = player.trace("not-a-saved-record");
    expect(trace.status).toBe("record-not-found");
    expect(trace.scoresStatus).toBe("none-saved");
    expect(core.sequence).toBe(before);
  });
  it("lets the character answer its own choices when the day advances", () => {
    const { player, core } = fixture("1980-01-01", false);
    // The first press reaches the first morning, before the day has opened: nothing is done yet.
    expect(player.advance("day").selfChosen).toEqual([]);
    const day = player.advance("day");
    // Day never opens a choice list (owner, Oct 14, 2026).
    expect(day.packet.kind).toBe("complete");
    expect(day.selfChosen.length).toBeGreaterThan(0);
    expect(day.selfChosen[0]).toMatchObject({ why: "advancing" });
    const result = player.advance("calendar", A_YEAR_ON);
    expect(result.selfChosen.length).toBeGreaterThan(1);
    // Nothing needs the player in a year here: the jump runs to its day.
    expect(result.packet.kind).toBe("complete");
    expect(result.packet.at.date).toBe(result.through.date);
    expect(core.date >= "2021-12-31").toBe(true);
  });
  it("stops a calendar jump at a big moment's own time while the character chooses for itself", () => {
    const { player, core } = fixture("1980-01-01", false);
    const at = { date: "2021-03-01", minuteOfDay: 600 };
    registerModuleStopV1(core, {
      moduleId: "fixture-offer-owner",
      recordId: "recorded-moment",
      controlledPersonId: "person",
      at,
      kind: "interrupt",
      reasonKey: "recorded-fixture-moment",
      source,
      hold: false,
    });
    const result = player.advance("calendar", A_YEAR_ON);
    expect(result.packet.kind).toBe("stop");
    expect(result.packet.at).toEqual(at);
    expect(result.selfChosen.length).toBeGreaterThan(0);
  });
  it("a scene stops the week on its own day; a player who allows no scenes is never stopped by one", () => {
    const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
    /** A first week for a resident of a drawn town who has just got to know several neighbors; the scene that stopped it, if one did. */
    const firstWeek = (
      place: ReturnType<typeof drawPlace>,
      scenes: boolean,
    ) => {
      const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      const town = lawChain(api).townPlaceId;
      const [you, ...others] = [...core.people.values()].filter(
        (row) =>
          row.alive &&
          row.placeId === town &&
          ageInYears(row.birthDate, core.date) >= 25,
      );
      const player = new BenchPlayer(core, director);
      // Set before the first scene is staged: one already waiting still opens after a change of setting.
      if (!scenes) director.setSceneFilter(you!.id, [], core.date);
      player.select(you!.id);
      // People from other homes and other workplaces, whom nothing but this ties to the player.
      const workplace = (row: typeof you) =>
        core.jobs.get(row!.jobId ?? "")?.organizationId;
      for (const row of others
        .filter(
          (each) =>
            each.householdId !== you!.householdId &&
            !you!.familyIds.has(each.id) &&
            closenessBetween(core, you!.id, each.id) === 0 &&
            (!workplace(each) || workplace(each) !== workplace(you)),
        )
        .slice(0, 5))
        api.relationship(you!.id, row.id, "contact", 100);
      const { packet } = player.advance("week");
      const story =
        packet.kind === "stop"
          ? packet.stop.modules.find(
              (row) =>
                row.moduleId === "p13-story-director" &&
                row.kind === "interrupt",
            )
          : undefined;
      return story
        ? {
            at: packet.at,
            entry: director.ledger.people
              .get(you!.id)
              ?.schedule.find((row) => row.momentId === story.recordId),
          }
        : undefined;
    };
    const quiet: string[] = [];
    for (let draw = 0; draw < 6; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "player-week");
      const where = `${place.name}, ${place.state} (${place.key}), seed ${place.seed}`;
      const stopped = firstWeek(place, true);
      // A new friendship is a scene only where a town meeting is posted for the two to talk about.
      if (!stopped) {
        quiet.push(where);
        continue;
      }
      expect(stopped.entry?.outcome, where).toBe("scene-now");
      expect(stopped.entry?.stop?.at, where).toEqual(stopped.at);
      expect(firstWeek(place, false), where).toBeUndefined();
      return;
    }
    throw new Error(`No scene stopped a first week in ${quiet.join("; ")}`);
  }, 300_000);
  it("Week advances seven days and a director stop ends it on its own day", () => {
    const { player, core } = fixture("1980-01-01", false);
    const week = player.advance("week");
    expect(week.packet.kind).toBe("complete");
    expect(week.packet.at.date).toBe("2021-01-09");
    const at = { date: "2021-01-12", minuteOfDay: 600 };
    registerModuleStopV1(core, {
      moduleId: "fixture-offer-owner",
      recordId: "recorded-week-moment",
      controlledPersonId: "person",
      at,
      kind: "interrupt",
      reasonKey: "recorded-fixture-moment",
      source,
      hold: false,
    });
    const next = player.advance("week");
    expect(next.packet.kind).toBe("stop");
    expect(next.packet.at).toEqual(at);
  });
  it("Week stops on an 18th birthday that falls on the first day, then goes on", () => {
    // Born 2003-01-02: the day after the fixture's 2021-01-01 start.
    const { player } = fixture("2003-01-02");
    const week = player.advance("week");
    expect(week.packet.at.date).toBe("2021-01-02");
    const onward = player.advance("week");
    expect(onward.packet.at.date > "2021-01-02").toBe(true);
  });
  it("a calendar jump reaches tomorrow's morning from a night with nothing open", () => {
    const { player, core } = fixture();
    const tomorrow = addDays(makeIsoDate(core.date), 1);
    const jumped = player.advance("calendar", tomorrow);
    expect(jumped.packet.at.date).toBe(tomorrow);
  });
  it("a calendar jump cannot go backward", () => {
    const { player } = fixture();
    expect(() => player.advance("calendar", "2021-01-01")).toThrow(
      "can't go backward",
    );
  });
  it("switches residents mid-day: the first finishes its day on its own", () => {
    const { player, core } = fixture();
    player.advance("day");
    player.select("other");
    expect(player.personId).toBe("other");
    const next = player.advance("day").packet;
    expect(next.controlledPersonId).toBe("other");
    expect(core.date >= "2021-01-02").toBe(true);
  });
  it("hands the clock to a connected person when the controlled character dies", () => {
    const { player, core } = fixture();
    player.advance("day");
    // The character dies at the end of the day the clock is on.
    (core.people.get("person") as { alive: boolean }).alive = false;
    player.select("other");
    expect(player.personId).toBe("other");
    const next = player.advance("day").packet;
    expect(next.controlledPersonId).toBe("other");
    expect(core.people.get("other")!.alive).toBe(true);
  });
  it("switches before any time has passed", () => {
    const { player } = fixture();
    player.select("other");
    expect(player.advance("day").packet.controlledPersonId).toBe("other");
  });
  it("keeps an issued choice pending when an unavailable offer is submitted", () => {
    const { player, core } = fixture();
    const packet = advancePlayerV1(core, {
      controlledPersonId: "person",
      through: { date: "2021-01-03", minuteOfDay: 0 },
    });
    expect(packet.kind).toBe("choice");
    if (packet.kind !== "choice") throw new Error("Expected issued choice");
    player.packet = packet;
    const before = core.sequence;
    expect(() =>
      player.resume({
        kind: "choice",
        pauseId: packet.pauseId,
        offerId: "unissued",
      }),
    ).toThrow(/unavailable/);
    expect(core.sequence).toBe(before);
    expect(player.packet).toBe(packet);
  });
  it("rejects backward calendar movement and foreign answers before mutation", () => {
    const { player, core } = fixture();
    expect(() => player.advance("calendar", "2020-01-01")).toThrow(
      /after today/,
    );
    const before = core.sequence;
    expect(() =>
      player.resume({
        kind: "choice",
        pauseId: "unissued",
        offerId: "unissued",
      }),
    ).toThrow();
    expect(core.sequence).toBe(before);
  });
});
