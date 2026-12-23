import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { partiesHere } from "../../../src/core2/elections-reads";
import { gameStartDate } from "../../../src/core2/game-start";
import { joinParty, stateParties } from "../../../src/core2/modules/parties";
import { causeRecordFacts } from "../../../src/director/cause-facts";
import { partySaid } from "../../../src/director/meeting-facts";
import { coreAPI } from "../../../src/core2/state";
import placeMap from "../../../src/core2/data/places/place-map.json" with { type: "json" };

// A scene's `party` fact is the party's whole name, "the Democratic Party" or "the Partido Popular
// Democrático", so a line says "the {party}" and never adds the word itself (the CTO, Dec 22, 2026:
// so nobody reads "Party Party" or "with the Democratic").
const SEED = "party-said";
const RUN = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const STATES = [
  ...new Set(JSON.stringify(placeMap).match(/US-[A-Z]{2}/g) ?? []),
];
const NAMES = [
  ...new Set(
    STATES.flatMap((state) => stateParties(state, SEED).map((row) => row.name)),
  ),
];

it("says every party of every place whole, with one word for a party in it", () => {
  expect(NAMES.length).toBeGreaterThan(1);
  for (const name of NAMES)
    expect(partySaid(name).match(/part(?:y|ido)\b/gi), name).toHaveLength(1);
});

it("gives a scene's first lines the whole name from the record of joining", () => {
  const place = drawPlace(RUN, "party-said");
  const where = `${place.name}, ${place.state} (${place.key}), seed ${place.seed}`;
  const { core, playerId } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  const party = partiesHere(api)[0];
  expect(party, where).toBeDefined();
  joinParty(api, playerId!, party!.id);
  const joined = [...core.durableLog.values()].find(
    (row) => row.kind === "party-joined" && row.personIds.includes(playerId!),
  );
  expect(joined, where).toBeDefined();
  expect(causeRecordFacts(core, joined!.id).party?.text, where).toBe(
    partySaid(party!.name),
  );
}, 300_000);

it("leaves the word Party out of every scene line that names one", () => {
  for (const bank of ["scene-talk", "scene-words"]) {
    const { parts } = JSON.parse(
      readFileSync(`data/english/parts/${bank}.json`, "utf8"),
    ) as { parts: { key: string; text: string }[] };
    const named = parts.filter((part) => part.text.includes("{party}"));
    expect(named.length, bank).toBeGreaterThan(0);
    expect(
      named.filter((part) => /\{party\} party/i.test(part.text)),
      bank,
    ).toEqual([]);
  }
});
