import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { playTownRace } from "../../support/campaign-race-test-kit";
import { gameStartDate } from "../../../src/core2/game-start";
import { buildBenchWorld } from "../../../src/bench/world";

it("a one-paper town's unopposed race stories refer to distinct counts", () => {
  const draw = "de4ef0f8ff6efdfb:agree:19";
  const place = drawPlace(draw, "concession-reported");
  expect(place.name).toContain("Excursion Inlet");
  setBookkeeping(false);
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const played = playTownRace(core, place.name, 10);
  const races = played.printed.filter((s) =>
    String(s.facts.sourceRecordId).startsWith("election-result:"),
  );
  const outlets = new Set(
    races.map((s) => s.id.split(":").slice(1, 4).join(":")),
  );
  expect(outlets.size, `${place.name}: the town has one paper`).toBe(1);
  const unopposed = races.filter((s) => {
    const record = core.durableLog.get(String(s.facts.sourceRecordId));
    expect(record, s.id).toBeDefined();
    return (
      Object.keys(JSON.parse(String(record?.facts?.totals ?? "{}"))).length ===
      1
    );
  });
  expect(unopposed.length, place.name).toBeGreaterThan(2);
  expect(new Set(unopposed.map((s) => s.facts.sourceRecordId)).size).toBe(
    unopposed.length,
  );
}, 90_000);
