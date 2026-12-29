import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { partiesHere } from "../../../src/core2/elections-reads";
import { gameStartDate } from "../../../src/core2/game-start";
import { joinParty, stateParties } from "../../../src/core2/modules/parties";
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

it("keeps the full party name on the record of joining", () => {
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
  expect(joined!.facts?.partyId, where).toBe(party!.id);
  expect(joined!.facts?.party, where).toBe(party!.name);
  expect(partySaid(joined!.facts!.party!), where).toBe(partySaid(party!.name));
});
