import type { PageMoment } from "./page-world";
import type { CoreState } from "../../core2/types";
import { coreAPI } from "../../core2/state";
import { officialsIn } from "../../core2/modules/officials";
import {
  endedTermsOnSeat,
  termOnSeat,
  townSeats,
  OFFICES_MODULE_ID,
} from "../../core2/offices-reads";
import { outletsHere, PRESS_MODULE_ID } from "../../core2/modules/press";
import { townNameOf } from "../../core2/place-lookup";
import { town, ELECTIONS_MODULE_ID } from "../../core2/elections-reads";
import { nextElectionForSeat } from "../../core2/elections-calendar";
import { centuryRace } from "../../core2/modules/elections";
import { partySide } from "../../core2/party-sides";
import { addressPoints } from "../opening-facts";
import { macroHistory } from "../speech-outline";
import { fullName } from "../../english/said-as";
import { saidFact } from "../address-render";
import { countSaid } from "../../english/count-words";
import type { CenturyPresidency } from "../../core2/electorate-century";
import type { AddressPoint } from "../opening-facts";
export function inauguralRaces(
  core: PageMoment["core"],
  date: string,
  termYears: number | null,
) {
  const year = Number(date.slice(0, 4)) - 1;
  const now = centuryRace(core.seed, core.startedAt, year);
  const before = termYears
    ? centuryRace(core.seed, core.startedAt, year - termYears)
    : undefined;
  return { now, before };
}
function records(m: PageMoment) {
  const { opening: o, at, recordId, playerId } = m,
    core = m.core as CoreState;
  if (!recordId || at.date !== core.date) return;
  const event = core.durableLog.get(recordId);
  const facts = event?.facts;
  if (
    event?.kind !== "president.address" ||
    event.date !== at.date ||
    facts?.["address:kind"] !== "inaugural" ||
    facts["address:speaker"] === playerId
  )
    return;
  const api = coreAPI(core),
    [official, ...more] = officialsIn(api, "US:president");
  if (
    !official ||
    more.length ||
    official.id !== facts["address:speaker"] ||
    !core.modules.has(OFFICES_MODULE_ID)
  )
    return;
  const term = termOnSeat(api, official.seatId);
  if (!term || term.id !== official.termId || term.startDate !== event.date)
    return;
  const person = core.people.get(official.id);
  const history = endedTermsOnSeat(api, official.seatId)
    .filter((t) => t.startDate < event.date)
    .slice()
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
  const last = history[0];
  const previous = last
    ? { family: last.identity.familyName, party: last.party }
    : null;
  const rosters = ["US:us-house", "US:us-senate"].map((b) =>
    officialsIn(api, b).map((x) => x.party),
  );
  const geo = core.modules.has(ELECTIONS_MODULE_ID) ? town(api) : undefined;
  const here = geo && core.people.get(playerId)?.placeId === geo.townPlaceId;
  const houseSeat =
    geo && townSeats(api).find((x) => x.office.kind === "us-house");
  const next =
    geo &&
    houseSeat &&
    nextElectionForSeat({
      office: houseSeat.office,
      stateKey: geo.stateKey,
      placeGeoid: geo.geoid,
      termEnd: houseSeat.holder?.endDate ?? null,
      onDate: event.date,
    });
  const years =
    next && next.electionDate > event.date
      ? Number(next.electionDate.slice(0, 4)) -
        Number(event.date.slice(0, 4)) +
        (next.electionDate.slice(5) > event.date.slice(5) ? 1 : 0)
      : undefined;
  // Read the two elections independently. A missing earlier contest
  // leaves the payroll comparison open, but doesn't erase the current race.
  if (
    o &&
    (o.id !== recordId ||
      o.date !== event.date ||
      o.speechKind !== "inaugural" ||
      o.president.id !== facts["address:president"] ||
      o.president.id !== official.id)
  )
    return;
  const { now, before } = inauguralRaces(core, event.date, official.termYears);
  const race =
    now?.termStart === term.startDate &&
    partySide(official.party) === now.winnerSide
      ? now
      : undefined;
  const months = race
    ? macroHistory(core).filter((row) => row.month < event.date.slice(0, 7))
    : [];
  const start = months.find((x) => x.month === before?.termStart.slice(0, 7)),
    end = months.at(-1);
  return {
    race,
    first:
      race && Number.isInteger(race.personTerms) && race.personTerms > 0
        ? race.personTerms === 1
        : undefined,
    majority:
      race && race.winnerShare * (1 - (race.foundedParty?.share ?? 0)) >= 0.5,
    party: official.party,
    name: person?.givenName && person.familyName ? fullName(person) : undefined,
    family: person?.familyName,
    previous,
    house: rosters[0],
    senate: rosters[1],
    years,
    // A plan by itself cannot establish what was said. The matching opening
    // holds the stance and wording that the compact event leaves out.
    points:
      o &&
      o.id === event.id &&
      o.date === event.date &&
      o.president.id === official.id &&
      o.speechKind === "inaugural" &&
      saidFact(o.speechKind, o.address.sentences) === facts["address:said"]
        ? addressPoints(o)
        : undefined,
    town: here && core.placeMetadata.placeName ? townNameOf(core) : undefined,
    paper:
      here && core.modules.has(PRESS_MODULE_ID)
        ? outletsHere(api).some(
            (x) => x.tier === "local" && x.kind === "newspaper",
          )
        : undefined,
    start,
    end: start && end && start.month < end.month ? end : undefined,
    next: next?.electionDate,
  };
}

type Race = Pick<
  CenturyPresidency,
  "personTerms" | "partyTerms" | "incumbentRan" | "winnerShare" | "foundedParty"
>;
type Month = {
  payrollJobsThousands: number;
  hourlyEarnings: number;
  priceIndex: number;
};
type Input = {
  race?: Race;
  first?: boolean;
  majority?: boolean;
  start?: Month;
  end?: Month;
  party?: string | null;
  name?: string;
  family?: string;
  previous?: { family?: string; party?: string | null } | null;
  house?: readonly (string | null)[];
  senate?: readonly (string | null)[];
  years?: number;
  points?: readonly AddressPoint[];
  town?: string;
  paper?: boolean;
};
export function answers(x: Input) {
  const r = x.race,
    side = partySide(x.party);
  const names = (s: number) =>
    s === 1
      ? ["Republican", "Republican", "Republicans"]
      : s === -1
        ? ["Democrat", "Democratic", "Democrats"]
        : [];
  const [one, adj, many] = names(side),
    [other, otherAdj, others] = names(-side);
  const beforeSide = partySide(x.previous?.party);
  const lead = (rows?: readonly (string | null)[]) => {
    if (!side || !rows?.length || rows.some((p) => !p)) return;
    return Math.sign(
      rows.filter((p) => partySide(p) === side).length * 2 - rows.length,
    );
  };
  const h = lead(x.house),
    s = lead(x.senate),
    known = h !== undefined && s !== undefined;
  const split = known ? h * s < 0 : undefined;
  const { start: a, end: b } = x;
  const work =
    a &&
    b &&
    [a.payrollJobsThousands, b.payrollJobsThousands].every(
      (n) => Number.isFinite(n) && n >= 0,
    )
      ? b.payrollJobsThousands - a.payrollJobsThousands
      : undefined;
  const pay =
    a &&
    b &&
    [a.hourlyEarnings, b.hourlyEarnings, a.priceIndex, b.priceIndex].every(
      (n) => Number.isFinite(n) && n > 0,
    )
      ? b.hourlyEarnings * a.priceIndex - a.hourlyEarnings * b.priceIndex
      : undefined;
  const first = x.first;
  const same =
    r && first !== undefined
      ? first && !r.incumbentRan && r.partyTerms > 1
      : undefined;
  const different =
    r && first !== undefined
      ? first && !r.incumbentRan && r.partyTerms === 1
      : undefined;
  const previous = beforeSide || (same ? side : different ? -side : 0);
  const [lastOne, , lastMany] = names(previous);
  const share =
    r && r.winnerShare >= 0 && r.winnerShare <= 1
      ? r.winnerShare * (1 - (r.foundedParty?.share ?? 0))
      : undefined;
  return {
    facts: {
      "jobs.down-since-term": work === undefined ? undefined : work < 0,
      "president.won-majority":
        r && share !== undefined && Number.isFinite(share)
          ? x.majority
          : undefined,
      "president.second-term":
        r && Number.isInteger(r.personTerms) && r.personTerms > 0
          ? r.personTerms > 1
          : undefined,
      "president.first-term": r ? first : undefined,
      "president.beat-sitting":
        r && first !== undefined ? first && r.incumbentRan : undefined,
      "president.after-own-party": same,
      "president.after-other-party": different,
      "president.last-unnamed":
        x.previous === undefined ? undefined : x.previous === null,
      "president.lost-popular-vote":
        r && share !== undefined ? r.winnerShare < 0.5 : undefined,
      "president.won-plurality":
        r && share !== undefined && x.majority !== undefined
          ? r.winnerShare >= 0.5 && !x.majority
          : undefined,
      "jobs.up-since-term": work === undefined ? undefined : work > 0,
      "pay.outran-prices": pay === undefined ? undefined : pay > 0,
      "prices.outran-pay": pay === undefined ? undefined : pay < 0,
      "congress.president-has-both": known ? h > 0 && s > 0 : undefined,
      "congress.other-has-both": known ? h < 0 && s < 0 : undefined,
      "congress.split": split,
      "town.has-paper": x.paper,
    },
    fills: {
      "president.name": x.name,
      "president.family-name": x.family,
      "president.last-family-name": x.previous?.family,
      "president.last": x.previous?.family
        ? "President " + x.previous.family
        : undefined,
      "president.last-party-one": lastOne,
      "president.last-party-many": lastMany,
      "president.party-one": one,
      "president.party-adjective": adj,
      "president.other-party-one": other,
      "president.other-party-adjective": otherAdj,
      "president.vote-percent":
        share !== undefined ? Math.round(share * 100) + " percent" : undefined,
      "president.first-asked":
        x.points?.find((p) => p.kind === "policy" && p.stance === "for")?.to ||
        undefined,
      "president.said-no-to":
        x.points?.find((p) => p.kind === "policy" && p.stance === "against")
          ?.about || undefined,
      "congress.own-party-many": many,
      "congress.other-party-many": others,
      "congress.own-chamber": split ? (h! > 0 ? "House" : "Senate") : undefined,
      "congress.other-chamber":
        h === -1 ? "House" : h !== undefined && s === -1 ? "Senate" : undefined,
      "congress.years-to-election":
        x.years && x.years > 0 ? countSaid(x.years) : undefined,
      "town.name": x.town,
    },
  };
}

export function inaugural(moment: PageMoment) {
  return answers(records(moment) ?? {});
}
