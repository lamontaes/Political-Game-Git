/**
 * The President's own record at the opening (officials generation): the home
 * state, the office held before, the last presidential election won and the
 * states the campaign reached, each a past fact with its source. The opening's
 * address may name a place only from these facts, and the opening's screens
 * read the home state and the office before. No campaign runs: the election,
 * its year and day, its map and the office before all come from the world's
 * own century (electorate-century.ts); only the home state among the states
 * the party carried, and each visit's day, are drawn once from the world's seed.
 */
import { coreStateName } from "./place-lookup";
import { OFFICIALS_DATA, uniform } from "./officials-roster";
import { partySide } from "./party-sides";
import type { CoreState, PersonInput, Source } from "./types";
import { centuryOf, centuryPresidency } from "./modules/elections";
import type { CenturyPresidency } from "./modules/elections";
import { novemberGeneralElectionDay } from "./elections-calendar";
import { nthWeekdayOfMonth } from "./kernel/dates";
import { gameStartDate } from "./game-start";

type PastFact = NonNullable<PersonInput["pastFacts"]>[number];

interface PresidentData {
  priorOffice: {
    titles: Record<PriorOffice, string>;
    strength: Record<PriorOffice, { value: number }>;
  };
}

/** The offices a President can come to the presidency from, in the century's record. */
type PriorOffice = "vice-president" | "governor" | "us-senate";
const DATA = (OFFICIALS_DATA as unknown as { president: PresidentData })
  .president;

/**
 * The presidential election that seated the sitting President on day one: the century's last
 * (electorate-century.ts); none where the century held none.
 */
function lastPresidency(
  seed: string,
  date: string = gameStartDate(),
): CenturyPresidency | undefined {
  return centuryPresidency(seed, date);
}

/**
 * This world's map of its last presidential election, each state's Democratic two-party share:
 * the century's own count of that election; none where the century did not hold it.
 */
function worldMap(
  seed: string,
  date: string = gameStartDate(),
): readonly { usps: string; share: number }[] {
  return (lastPresidency(seed, date)?.states ?? [])
    .map((row) => ({
      usps: row.stateKey.slice(3),
      share: 1 - row.republicanShare,
    }))
    .sort((a, b) => a.usps.localeCompare(b.usps));
}

const CENTURY_MAP_SOURCE =
  "The century's count of its last presidential election (src/core2/electorate-century.ts), state by state.";

/**
 * The general-election campaign of a presidential year: from Labor Day (the first Monday of
 * September, 5 U.S.C. 6103) to election day (the Tuesday after the first Monday of November,
 * 3 U.S.C. 1). Calendar rules, read for the year the century held the election.
 */
function campaignOf(year: number): { from: string; day: string } {
  return {
    from: nthWeekdayOfMonth(year, 9, 1, 1),
    day: novemberGeneralElectionDay(year),
  };
}

/**
 * The office the President held before the presidency, from the century's own record of their
 * first win. Each office the party held going into that win counts: the vice presidency where the
 * party already held the White House, the home state's governorship where the party held it, and
 * each of the home state's Senate seats the party held. Each counts by how strongly holding that
 * office leads to the presidency (`priorOffice.strength`, a cited relationship); who the President
 * was among them is drawn once from the world's seed (who exists). None where the party held none
 * of them: the President came to the office from outside elected office.
 */
function priorOfficeOf(
  seed: string,
  date: string,
  sitting: CenturyPresidency,
  homeKey: string,
): PriorOffice | null {
  const century = centuryOf(seed, date);
  const first =
    century.presidencies.find(
      (row) => row.presidentId === sitting.presidentId,
    ) ?? sitting;
  const side = first.winnerSide;
  let governor: number | undefined;
  for (const change of century.governorSides.get(homeKey) ?? [])
    if (change.year < first.year) governor = change.side;
  let senators = 0;
  for (const index of [0, 1]) {
    const seat = century.seats.get(`${homeKey}:senate:${index}`);
    if (!seat) continue;
    const before = seat.races.filter((race) => race.year < first.year).at(-1);
    if ((before?.winnerSide ?? seat.side) === side) senators += 1;
  }
  const strength = DATA.priorOffice.strength;
  const held: [PriorOffice, number][] = [
    ["governor", governor === side ? strength.governor.value : 0],
    ["us-senate", senators * strength["us-senate"].value],
    [
      "vice-president",
      first.partyTerms > 1 ? strength["vice-president"].value : 0,
    ],
  ];
  const total = held.reduce((sum, [, weight]) => sum + weight, 0);
  if (total <= 0) return null;
  let pick = uniform(`${seed}:president:prior-office`) * total;
  return (held.find(([, weight]) => (pick -= weight) < 0) ?? held.at(-1)!)[0];
}

/** Past-fact kinds the President's record uses. */
export const PRESIDENT_FACT = {
  homeState: "identity:home-state",
  priorOffice: "career:prior-office",
  elected: "campaign:elected",
  visit: "campaign:visit",
} as const;

/**
 * The states contested on the map of the century's last presidential election: the tipping-point
 * state, whose electors gave the winner a majority counting from the winner's safest state, and
 * every state at least as close to even as it, on either side. How many there are is the world's
 * own: a close race narrows them, a landslide widens them.
 */
export function contestedStates2024(
  seed: string,
  date?: string,
): readonly {
  usps: string;
  democraticTwoPartyShare: number;
}[] {
  const race = lastPresidency(seed, date);
  if (!race?.states.length) return [];
  const side = race.winnerSide;
  const total = race.states.reduce((sum, row) => sum + row.electors, 0);
  // The winner's share of each state, safest first.
  const byWinner = [...race.states].sort(
    (a, b) =>
      side * (b.republicanShare - a.republicanShare) ||
      a.stateKey.localeCompare(b.stateKey),
  );
  let electors = 0;
  const tipping =
    byWinner.find((row) => (electors += row.electors) * 2 > total) ??
    byWinner.at(-1)!;
  const reach = Math.abs(tipping.republicanShare - 0.5);
  return worldMap(seed, date)
    .filter((row) => Math.abs(row.share - 0.5) <= reach)
    .map((row) => ({
      usps: row.usps,
      democraticTwoPartyShare: row.share,
    }));
}

function dayBetween(from: string, to: string, u: number): string {
  const start = Date.parse(`${from}T00:00:00Z`);
  const days = Math.floor((Date.parse(`${to}T00:00:00Z`) - start) / 86_400_000);
  return new Date(start + Math.floor(u * days) * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/**
 * The state a national official calls home: one their party carried in the last presidential race,
 * drawn once from the world's seed. `who` is the office ("president" for the
 * President), so every national official is filled in at home by one rule.
 */
export function nationalHomeState(
  seed: string,
  who: string,
  party: string | null,
  date?: string,
): { usps: string; share: number } {
  const side = partySide(party);
  const map = worldMap(seed, date);
  const carried = map.filter((row) =>
    side > 0 ? row.share < 0.5 : side < 0 ? row.share > 0.5 : true,
  );
  return (
    carried[Math.floor(uniform(`${seed}:${who}:home`) * carried.length)] ??
    map[0]!
  );
}

/**
 * The President's past facts. `townState` is the played town's state key
 * (`US-XX`); it is visited only when the map says it was contested.
 */
export function presidentRecord(input: {
  seed: string;
  personId: string;
  party: string | null;
  townState: string;
  date: string;
}): PastFact[] {
  const source = (citation: string): Source => ({
    tag: "ESTIMATED",
    citation,
    asOf: input.date,
    estimatedFrom: "src/core2/data/officials/officials.json#president",
  });
  // A home state the President's party carried in the last presidential race.
  const home = nationalHomeState(
    input.seed,
    "president",
    input.party,
    input.date,
  );
  const mapCitation = CENTURY_MAP_SOURCE;
  const homeKey = `US-${home.usps}`;
  const facts: PastFact[] = [
    {
      id: `${input.personId}:home-state`,
      date: input.date,
      kind: PRESIDENT_FACT.homeState,
      summary: homeKey,
      source: source(
        `A state the President's party carried in the last presidential race (${mapCitation}), drawn once from the world's seed.`,
      ),
      facts: {
        stateKey: homeKey,
        stateName: coreStateName(home.usps) ?? home.usps,
      },
    },
  ];
  const sitting = lastPresidency(input.seed, input.date);
  if (!sitting) return facts;
  const campaign = campaignOf(sitting.year);
  // The office before, from the century's record of the President's first win.
  const office = priorOfficeOf(input.seed, input.date, sitting, homeKey);
  if (office)
    facts.push({
      id: `${input.personId}:prior-office`,
      date: input.date,
      kind: PRESIDENT_FACT.priorOffice,
      summary: office,
      source: source(
        "The century's record of the President's first win (src/core2/electorate-century.ts): the offices their party held going into it (the vice presidency, the home state's governorship and Senate seats), each weighed by how strongly it leads to the presidency, drawn once from the world's seed.",
      ),
      facts: {
        office,
        title: DATA.priorOffice.titles[office],
        ...(office === "governor" || office === "us-senate"
          ? { stateKey: homeKey }
          : {}),
      },
    });
  facts.push({
    id: `${input.personId}:elected-${sitting.year}`,
    date: campaign.day,
    kind: PRESIDENT_FACT.elected,
    summary: "president",
    source: source(mapCitation),
    facts: { office: "president", year: String(sitting.year) },
  });
  // Every contested state, and the home state.
  const contested = contestedStates2024(input.seed, input.date);
  const visited = new Map(
    contested.map((row) => [`US-${row.usps}`, row.democraticTwoPartyShare]),
  );
  if (homeKey !== input.townState || visited.has(homeKey))
    visited.set(homeKey, home.share);
  for (const [stateKey, share] of [...visited].sort((a, b) =>
    a[0].localeCompare(b[0]),
  ))
    facts.push({
      id: `${input.personId}:visit:${stateKey}`,
      date: dayBetween(
        campaign.from,
        campaign.day,
        uniform(`visit:${stateKey}:${input.seed}`),
      ),
      kind: PRESIDENT_FACT.visit,
      summary: stateKey,
      source: {
        tag: "ESTIMATED",
        citation: `${mapCitation} A contested state (as close to even as the state whose electors decided the race, or closer) or the home state; the day is drawn once from the world's seed.`,
        asOf: input.date,
        estimatedFrom: "src/core2/data/officials/officials.json#president",
      },
      facts: {
        stateKey,
        stateName: coreStateName(stateKey.slice(3)) ?? stateKey,
        democraticTwoPartyShare: String(share),
        contested: String(
          contested.some((row) => `US-${row.usps}` === stateKey),
        ),
      },
    });
  return facts;
}

/** Give the seated President their record, once. */
export function recordPresident(
  core: CoreState,
  input: Parameters<typeof presidentRecord>[0],
): void {
  const person = core.people.get(input.personId);
  if (!person) return;
  const have = new Set((person.pastFacts ?? []).map((fact) => fact.id));
  const added = presidentRecord(input).filter((fact) => !have.has(fact.id));
  if (added.length)
    (person as { pastFacts?: readonly PastFact[] }).pastFacts = [
      ...(person.pastFacts ?? []),
      ...added,
    ];
}
