/**
 * M1-07 golden-path check, budgets and taxes at every level, in a played
 * world. Uses GOLDEN_PATH_SEED and GOLDEN_PATH_PLACE_KEY from the runner. The
 * drawn place is built as the player gets it (`buildBenchWorld`, every module
 * installed) and plays one game year with the cash journal watched
 * (setJournalTrace), so every posting a treasury made or took is read as the
 * journal admitted it. Passes when:
 * (1) every government the world has (federal, state, county, city or
 *     township) adopted a budget in the year, on the day its fiscal year
 *     starts, with an adoption event on record and who adopted it: federal
 *     October 1 (31 U.S.C. 1102), a state on the start its row in
 *     data/research/money/public-budget-bases.json records, a county or city
 *     on the fiscal year of the Census 2024 unit nearest it in population
 *     (src/core2/data/budgets/local-fiscal-years.json);
 * (2) federal money reached named residents and the town, and so did the
 *     state's: at least one journal entry from the federal treasury, and one
 *     from the state's, to a named person of the world, and one to the town
 *     (a town business, the town's resident group or the town's own
 *     government), by entry id;
 * (3) every dollar balances: every journal entry a treasury was part of nets
 *     to zero, and each treasury's balance at the end is its balance at the
 *     start plus what the journal moved through it;
 * (4) every level the world has (federal, state, county, city) reports its own
 *     taxes and spending per resident, and fails only when its budget at the
 *     end of the year differs from its own opening budget by more than the
 *     world's spread (budgetWorldLineSpreadShare). Every opening budget is made
 *     by the world (src/core2/budget-world-base.ts), so no published figure is
 *     held against it (owner, Dec 7, 2026: "no real figures in my game").
 * Exits nonzero naming each failed clause and each unchecked one.
 */
import { setJournalTrace } from "../../../src/core2/journal-state";
import budgetBases from "../../../data/research/money/public-budget-bases.json" with { type: "json" };
import {
  budgetsOf,
  governments,
  localFiscalYearStart,
} from "../../../src/core2/modules/budgets";
import { buildPlayedWorld, monthsAfter, playYear } from "./m1-played-year";

const world = buildPlayedWorld();
const { api, core } = world;
const failures: string[] = [];
const fail = (text: string) => {
  if (failures.length < 40) failures.push(text);
};
const govs = [...governments(api)];
const treasuryOf = new Map(govs.map((g) => [g.organizationId, g]));
const townId = world.placeId;
const end = monthsAfter(world.start, 12);

// The journal as it admitted each entry a treasury took part in.
interface Posting {
  owner: string;
  accountId: string;
  deltaMinor: number;
}
interface Entry {
  id: string;
  ref: string;
  postings: Posting[];
}
const entries: Entry[] = [];
let allEntries = 0,
  unbalanced = 0;
const openingBalance = new Map<string, number>();
const treasuryAccountDelta = new Map<string, number>();
for (const gov of govs)
  openingBalance.set(
    gov.organizationId,
    core.organizations.get(gov.organizationId)?.liquidMinor ?? 0,
  );
setJournalTrace((entry) => {
  allEntries += 1;
  let net = 0,
    touches = false;
  const postings = entry.postings.map((p) => {
    net += p.deltaMinor;
    const owner = core.cashJournal.accounts.get(p.accountId)?.ownerId ?? "?";
    if (treasuryOf.has(owner)) touches = true;
    return { owner, accountId: p.accountId, deltaMinor: p.deltaMinor };
  });
  if (net !== 0) {
    unbalanced += 1;
    fail(`${entry.id} (${entry.sourceRef.id}) nets ${net}, not zero`);
  }
  if (!touches) return;
  for (const p of postings)
    if (treasuryOf.has(p.owner))
      treasuryAccountDelta.set(
        p.owner,
        (treasuryAccountDelta.get(p.owner) ?? 0) + p.deltaMinor,
      );
  entries.push({ id: entry.id, ref: entry.sourceRef.id, postings });
});
try {
  playYear(world);
} finally {
  setJournalTrace(null);
}

// (1) Every level adopts on its real calendar.
const stateKey = govs.find((g) => g.level === "state")?.id ?? "";
// The federal fiscal year starts October 1 (31 U.S.C. 1102).
const federalStart = "10-01";
const basesStart = (
  budgetBases.places as unknown as Record<string, { fiscalYearStart: string }>
)[stateKey]?.fiscalYearStart;
function expectedStart(gov: (typeof govs)[number]): string | undefined {
  if (gov.level === "federal") return federalStart;
  if (gov.level === "state") return basesStart;
  return localFiscalYearStart(
    stateKey,
    gov.level === "county" ? "county" : "municipal",
    gov.residents,
  );
}
const adopted: Record<string, unknown>[] = [];
for (const gov of govs) {
  const expected = expectedStart(gov);
  if (!expected) {
    fail(`${gov.id}: no recorded fiscal year start to hold its calendar to`);
    continue;
  }
  if (gov.fiscalYearStart !== expected)
    fail(
      `${gov.id}: runs a fiscal year from ${gov.fiscalYearStart}, the record says ${expected}`,
    );
  const inYear = budgetsOf(api, gov.id).filter(
    (row) => row.startsOn > world.start && row.startsOn <= end,
  );
  if (inYear.length !== 1) {
    fail(`${gov.id}: ${inYear.length} budgets start in the year, expected 1`);
    continue;
  }
  const budget = inYear[0]!;
  if (budget.startsOn.slice(5) !== expected)
    fail(
      `${budget.id}: starts ${budget.startsOn}, the calendar says ${expected}`,
    );
  if (budget.adoptedOn !== budget.startsOn)
    fail(
      `${budget.id}: adopted ${budget.adoptedOn}, not on its first day ${budget.startsOn}`,
    );
  if (!core.eventIds.has(`budget-adopted:${budget.id}`))
    fail(`${budget.id}: no budget-adopted event on record`);
  if (!budget.adoptedBy) fail(`${budget.id}: no record of who adopted it`);
  adopted.push({
    government: gov.id,
    level: gov.level,
    budget: budget.id,
    startsOn: budget.startsOn,
    adoptedOn: budget.adoptedOn,
    adoptedBy: budget.adoptedBy.kind,
  });
}

// (2) Federal and state money reaches named residents and the town.
const townGovernmentTreasuries = new Set(
  govs
    .filter((g) => g.level === "county" || g.level === "city")
    .map((g) => g.organizationId),
);
type Reach = { person: string[]; town: string[]; counted: number };
const reach = new Map<string, Reach>();
for (const gov of govs)
  if (gov.level === "federal" || gov.level === "state")
    reach.set(gov.id, { person: [], town: [], counted: 0 });
for (const entry of entries) {
  for (const from of entry.postings) {
    const gov = treasuryOf.get(from.owner);
    const row = gov && reach.get(gov.id);
    if (!row || from.deltaMinor >= 0) continue;
    for (const to of entry.postings) {
      if (to.deltaMinor <= 0 || to.owner === from.owner) continue;
      const organization = core.organizations.get(to.owner);
      if (core.people.has(to.owner as never)) row.person.push(entry.id);
      else if (townGovernmentTreasuries.has(to.owner)) row.town.push(entry.id);
      else if (organization && organization.placeId === townId) {
        row.town.push(entry.id);
        if (to.owner.startsWith("residents:")) row.counted += 1;
      }
    }
  }
}
for (const [id, row] of reach) {
  if (!row.person.length)
    fail(`${id}: no journal entry from its treasury to a named person`);
  if (!row.town.length)
    fail(`${id}: no journal entry from its treasury to the town`);
}

// (3) Every dollar balances.
if (unbalanced)
  fail(`${unbalanced} of ${allEntries} journal entries did not net to zero`);
for (const gov of govs) {
  const start = openingBalance.get(gov.organizationId) ?? 0;
  const close = core.organizations.get(gov.organizationId)?.liquidMinor ?? 0;
  const moved = treasuryAccountDelta.get(gov.organizationId) ?? 0;
  if (close - start !== moved)
    fail(
      `${gov.id}: balance went from ${start} to ${close} (${close - start}) but the journal moved ${moved} through its accounts`,
    );
}

// (4) Every level on its own: the federal government, the state, the county
// and the city each report their taxes and spending per resident. A level
// fails only when its budget in force at the end of the year differs from its
// own opening budget by more than the world's spread parameter, as taxes
// doubled would (owner, Nov 8: ranges are not targets).
const TAX_LINES = [
  "individualIncomeTax",
  "corporateIncomeTax",
  "generalSalesTax",
  "selectiveSalesTaxes",
  "propertyTax",
  "vehicleAndOtherTaxes",
];
const sum = (record: Readonly<Record<string, number>>, keys?: string[]) =>
  Object.entries(record)
    .filter(([key]) => !keys || keys.includes(key))
    .reduce((n, [, v]) => n + v, 0);
const perResidentFigures: Record<string, unknown> = {};
const unchecked: string[] = [];
const spread = core.data.parameters.budgetWorldLineSpreadShare?.value ?? 0.06;
// The nation's residents, as the budgets count them: every place's residents in its row.
const usPopulation = Object.values(
  budgetBases.places as unknown as Record<
    string,
    {
      population2024?: number;
      puertoRicoPopulation2025?: number;
      islandAreaPopulation2020?: number;
    }
  >,
).reduce(
  (n, place) =>
    n +
    (place.population2024 ??
      place.puertoRicoPopulation2025 ??
      place.islandAreaPopulation2020 ??
      0),
  0,
);
const levelFigures: Record<string, unknown> = {};
for (const gov of govs) {
  const rows = budgetsOf(api, gov.id)
    .filter((row) => row.startsOn <= end)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const opening = rows[0];
  const closing = rows.at(-1);
  // The federal government's residents are the nation's (the budgets leave its own at zero).
  const residents = gov.level === "federal" ? usPopulation : gov.residents;
  if (!opening || !closing || !(residents > 0)) {
    unchecked.push(
      `${gov.level} ${gov.id}: no budget in force or no residents for its per-resident taxes and spending`,
    );
    continue;
  }
  const lines = gov.level === "federal" ? undefined : TAX_LINES;
  const figure = (row: typeof opening) => ({
    taxes: sum(row.revenueMinor, lines) / 100 / residents,
    spending: sum(row.spendingMinor) / 100 / residents,
  });
  const first = figure(opening),
    last = figure(closing);
  for (const what of ["taxes", "spending"] as const)
    if (first[what] > 0 && Math.abs(last[what] / first[what] - 1) > spread)
      fail(
        `${gov.level} ${what} per resident: ${last[what].toFixed(0)} dollars at the end of the year against ${first[what].toFixed(0)} at its opening, more than the world's spread of ${(spread * 100).toFixed(0)} percent`,
      );
  levelFigures[gov.level] = {
    government: gov.id,
    openingTaxesPerResident: Math.round(first.taxes),
    openingSpendingPerResident: Math.round(first.spending),
    taxesPerResident: Math.round(last.taxes),
    spendingPerResident: Math.round(last.spending),
    spreadShare: spread,
  };
}
perResidentFigures.everyLevel = levelFigures;

console.log(
  JSON.stringify({
    place: world.placeName,
    placeId: townId,
    seed: world.seed,
    start: world.start,
    state: stateKey,
    calendarSources: {
      federal: "31 U.S.C. 1102",
      state: "public-budget-bases",
      local: "Census 2024 unit files, local-fiscal-years.json",
    },
    adopted,
    reach: Object.fromEntries(
      [...reach].map(([id, row]) => [
        id,
        {
          toNamedPeople: row.person.length,
          toTheTown: row.town.length,
          toCountedResidentGroups: row.counted,
          samplePersonEntries: row.person.slice(0, 3),
          sampleTownEntries: row.town.slice(0, 3),
        },
      ]),
    ),
    journalEntriesWatched: allEntries,
    journalEntriesThroughTreasuries: entries.length,
    journalEntriesNotNettingZero: unbalanced,
    treasuryBalanceChangeMinor: Object.fromEntries(
      govs.map((g) => [
        g.id,
        [
          openingBalance.get(g.organizationId),
          core.organizations.get(g.organizationId)?.liquidMinor,
          treasuryAccountDelta.get(g.organizationId) ?? 0,
        ],
      ]),
    ),
    perResident: perResidentFigures,
    unchecked,
  }),
);
if (failures.length || unchecked.length) {
  console.error(
    [
      ...failures,
      ...unchecked.map((text) => `unchecked mandatory clause: ${text}`),
    ].join("\n"),
  );
  process.exit(1);
}
