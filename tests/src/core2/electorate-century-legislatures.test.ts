/**
 * Day one's state legislatures are the century's (owner, Nov 17, 2026, CTO line 6935086070 on
 * #9747: "Day one is whatever that history produced: who holds every office, party control"; the
 * PR 3b plan approved in CTO line 6937011121). Every legislative seat is elected in its own cycle
 * from 1925 on the one path with play: the played town's state seat by seat, every other state's
 * chambers as results. Every world is a drawn place (skill drawn-place-tests); each assertion
 * names it and its seed.
 */
import { describe, expect, it } from "vitest";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { partySide } from "../../../src/core2/appointments";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { setCenturyOpening } from "../../../src/core2/century-opening";
import {
  centuryDistrictLean,
  centuryLegislatures,
  centuryOf,
} from "../../../src/core2/electorate-century";
import {
  choosesPresident,
  legislativePlace,
  statePlaces,
  worldRoster,
} from "../../../src/core2/electorate-places";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  OFFICES_MODULE_ID,
  type TermRow,
} from "../../../src/core2/modules/offices";
import { partisanBallot } from "../../../src/core2/offices-state";
import { coreAPI } from "../../../src/core2/state";
import seatsAndBallots from "../../../data/research/offices/seats-and-ballots.json" with { type: "json" };

const RUN = `history-legislatures:${Date.now()}`;

/** Each place's chambers as the structure gives them: party ballot or not, and members by district. */
const CHAMBERS = (
  seatsAndBallots as unknown as {
    places: Record<
      string,
      {
        chambers?: Record<
          string,
          { partisanBallot: boolean; districtSeats: Record<string, number> }
        >;
      }
    >;
  }
).places;

/** The offices engine's kind for a roster chamber. */
const KIND: Readonly<Record<string, string>> = {
  upper: "legislature-upper",
  lower: "legislature-lower",
  legislature: "legislature-unicameral",
};

/** Every chamber of every place, keyed `<state>:<chamber>`, with whether it runs on a party ballot. */
function everyChamber(): Map<string, boolean> {
  const out = new Map<string, boolean>();
  for (const [stateKey, place] of Object.entries(CHAMBERS))
    for (const chamber of Object.keys(place.chambers ?? {}))
      out.set(
        `${stateKey}:${chamber}`,
        partisanBallot(stateKey, KIND[chamber]!),
      );
  return out;
}

/** Each state's chambers by Republican and Democratic seats after the century. */
function chambersOf(seed: string): Map<string, string> {
  const out = new Map<string, { r: number; d: number }>();
  for (const seat of centuryLegislatures(seed, gameStartDate()).values()) {
    const key = `${seat.stateKey}:${seat.rosterChamber}`;
    const count = out.get(key) ?? { r: 0, d: 0 };
    if (seat.side > 0) count.r += 1;
    else count.d += 1;
    out.set(key, count);
  }
  return new Map([...out].map(([key, c]) => [key, `${c.r}R-${c.d}D`]));
}

describe("the century elects day one's state legislatures", () => {
  it("seats the century's legislators in the town's state, and its roster and race places read the century, at three drawn places", () => {
    setBookkeeping(false);
    const passed: string[] = [];
    let worlds = 0;
    for (let i = 0; worlds < 3 && i < 12; i += 1) {
      const place = drawPlace(`${RUN}:${i}`, "history-legislatures");
      const where = `${place.name} (${place.key}), world seed ${place.seed}`;
      // A town whose adults all live in group quarters has no one to play: a new game passes over it.
      let world: ReturnType<typeof buildBenchWorld>;
      try {
        world = buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        });
      } catch (error) {
        if (!(error instanceof NoPlayerHereError)) throw error;
        passed.push(`${where}: no one to play (every adult in group quarters)`);
        continue;
      }
      const legislatures = centuryLegislatures(place.seed, gameStartDate());
      const mine = [...legislatures.values()].filter((seat) => !seat.hidden);
      // A state whose chambers are not elected on the two national sides keeps its record.
      if (!mine.length) {
        passed.push(
          `${where}: its legislature is not elected on the two sides`,
        );
        continue;
      }
      // A place with no presidential vote (a territory) has no race places in play: its
      // legislative seats are not raced after day one (stopgap SG-GOV-territory-legislature-race).
      if (!statePlaces(place.state.slice(3), place.seed).length) {
        passed.push(
          `${where}: its seats are not raced in play (no counted places)`,
        );
        continue;
      }
      worlds += 1;
      expect(
        mine.every((seat) => seat.stateKey === place.state),
        `${where}: the seats counted one by one are the town's state's`,
      ).toBe(true);
      const api = coreAPI(world.core);
      const offices = api.moduleState(OFFICES_MODULE_ID).table("offices");
      let checked = 0;
      for (const row of api
        .moduleState(OFFICES_MODULE_ID)
        .table("terms")
        .query("byStatus", ["serving"]) as unknown as TermRow[]) {
        const office = offices.get(row.officeId) as unknown as
          { kind: string; jurisdiction: string } | undefined;
        if (
          office?.jurisdiction !== place.state ||
          !office.kind.startsWith("legislature")
        )
          continue;
        const seat = legislatures.get(row.seatId);
        expect(seat, `${where}: ${row.seatId}`).toBeDefined();
        expect(partySide(row.party), `${where}: ${row.seatId}`).toBe(
          seat!.side,
        );
        checked += 1;
      }
      expect(checked, `${where}: the state's legislators`).toBe(mine.length);
      // Every engine's chambers (worldRoster) are the century's count.
      const roster = worldRoster(place.seed).places[place.state] ?? {};
      for (const [key, counted] of chambersOf(place.seed))
        if (key.startsWith(`${place.state}:`)) {
          const chamber = roster[key.slice(place.state.length + 1)];
          const r = Object.entries(chamber?.parties ?? {})
            .filter(([party]) => partySide(party) > 0)
            .reduce((sum, [, n]) => sum + n, 0);
          const d = Object.entries(chamber?.parties ?? {})
            .filter(([party]) => partySide(party) < 0)
            .reduce((sum, [, n]) => sum + n, 0);
          expect(`${r}R-${d}D`, `${where}: roster ${key}`).toBe(counted);
        }
      // The next race in a seat counts its district where the century left it, not at 2024.
      const seat = mine[0]!;
      const district = legislativePlace(
        place.state.slice(3),
        seat.key,
        mine.filter((s) => s.officeId === seat.officeId).length,
        seat.side,
        null,
        place.seed,
      );
      const left = centuryDistrictLean(place.seed, { seatId: seat.key });
      expect(left, `${where}: ${seat.key}`).toBeDefined();
      expect(district?.rightShare, `${where}: ${seat.key}`).toBe(left);
    }
    expect(
      worlds,
      `three drawn worlds whose legislatures the century elects; passed over: ${passed.join("; ") || "none"}`,
    ).toBe(3);
  }, 300_000);

  it("ends the century with different chambers in the same states in two drawn worlds, and elects only chambers on the two sides", () => {
    const a = drawPlace(`${RUN}:a`, "history-legislatures");
    const b = drawPlace(`${RUN}:b`, "history-legislatures");
    const where = `${a.name} (${a.key}), world seed ${a.seed}, and ${b.name} (${b.key}), world seed ${b.seed}`;
    setCenturyOpening(a.seed, gameStartDate(), a.state);
    setCenturyOpening(b.seed, gameStartDate(), b.state);
    // CTO line 6937011121, condition 2: no two races anyone can open print one winning share,
    // across Congress, the statewide offices and every legislature, in both worlds.
    for (const world of [a, b]) {
      const shares = new Map<number, string>();
      for (const seat of [
        ...centuryOf(world.seed, gameStartDate()).seats.values(),
        ...centuryLegislatures(world.seed, gameStartDate()).values(),
      ])
        for (const race of seat.races) {
          expect(
            shares.get(race.winnerShare),
            `${world.name} (${world.key}), world seed ${world.seed}: ${race.id}`,
          ).toBe(undefined);
          shares.set(race.winnerShare, race.id);
        }
    }
    const ca = chambersOf(a.seed);
    const cb = chambersOf(b.seed);
    // CTO line 6937011121, condition 1: the same outside state ends the century differently.
    const outside = [...ca.keys()].filter(
      (key) => !key.startsWith(`${a.state}:`) && !key.startsWith(`${b.state}:`),
    );
    const differ = outside.filter((key) => ca.get(key) !== cb.get(key));
    expect(
      differ.length * 2,
      `${where}: chambers that differ, of ${outside.length}: ${differ
        .slice(0, 8)
        .map((key) => `${key} ${ca.get(key)} and ${cb.get(key)}`)
        .join("; ")}`,
    ).toBeGreaterThan(outside.length);
    // The century elects exactly the chambers on a party ballot (seats-and-ballots.json), and no
    // chamber elected without party labels.
    const chambers = everyChamber();
    for (const key of ca.keys())
      expect(chambers.get(key), `${where}: ${key} is on a party ballot`).toBe(
        true,
      );
    for (const [key, partisan] of chambers)
      expect(ca.has(key), `${where}: ${key} counted`).toBe(partisan);
  }, 120_000);
  it("counts the territories' partisan chambers from their own delegate's place, at drawn worlds", () => {
    // A place with no presidential vote (a territory) has its chambers on a party ballot elected
    // through the century, every member of every district (seats-and-ballots.json); a chamber
    // elected without party labels keeps none.
    const chambers = everyChamber();
    const territory = (key: string) => !choosesPresident(key.split(":")[0]!);
    const counted = [...chambers]
      .filter(([key, partisan]) => partisan && territory(key))
      .map(([key]) => key);
    const kept = [...chambers]
      .filter(([key, partisan]) => !partisan && territory(key))
      .map(([key]) => key);
    expect(
      counted.length,
      "the territories' party-ballot chambers",
    ).toBeGreaterThan(0);
    const days: string[] = [];
    const named: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      const place = drawPlace(
        `${RUN}:territories:${i}`,
        "history-legislatures",
      );
      const where = `${place.name} (${place.key}), world seed ${place.seed}`;
      named.push(where);
      setCenturyOpening(place.seed, gameStartDate(), place.state);
      const seats = [
        ...centuryLegislatures(place.seed, gameStartDate()).values(),
      ];
      const of = (chamber: string) =>
        seats.filter((s) => `${s.stateKey}:${s.rosterChamber}` === chamber);
      const sides: string[] = [];
      for (const chamber of counted) {
        const [stateKey, rosterChamber] = chamber.split(":") as [
          string,
          string,
        ];
        const members = Object.values(
          CHAMBERS[stateKey]?.chambers?.[rosterChamber]?.districtSeats ?? {},
        ).reduce((a, b) => a + b, 0);
        expect(members, `${where}: ${chamber}'s members`).toBeGreaterThan(0);
        expect(of(chamber).length, `${where}: ${chamber}'s seats`).toBe(
          members,
        );
        // Each seat is raced through the century, not held from 1925.
        for (const seat of of(chamber))
          expect(seat.races.length, `${where}: ${seat.key}`).toBeGreaterThan(0);
        sides.push(
          of(chamber)
            .map((s) => s.side)
            .join(""),
        );
      }
      for (const chamber of kept)
        expect(of(chamber), `${where}: ${chamber}`).toHaveLength(0);
      days.push(sides.join("|"));
    }
    expect(
      new Set(days).size,
      `the territories' chambers across ${named.join("; ")}`,
    ).toBe(days.length);
  }, 120_000);
});
