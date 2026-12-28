/**
 * Shared setup for the incumbent-response tests (split across files so a shard runs them in parallel): the drawn places, the played world, the race finders and the readers of the records.
 */
import { randomBytes } from "node:crypto";
import { expect } from "vitest";
import { drawPlace } from "../golden-path/place";
import { buildBenchWorld } from "../../src/bench/world";
import { gameStartDate } from "../../src/core2/game-start";
import { advanceCore } from "../../src/core2/life";
import { setBookkeeping } from "../../src/core2/bookkeeping";
import { residentsRuntime } from "../../src/core2/modules/residents";
import { addDays, makeIsoDate } from "../../src/core2/kernel/dates";
import { coreAPI } from "../../src/core2/state";
import {
  campaignDayChoices,
  takeCampaignDayChoice,
} from "../../src/core2/campaign-day";
import type { CoreAPI, CoreState } from "../../src/core2/types";
import type { ModuleRow } from "../../src/core2/module-data";
import {
  OFFICES_MODULE_ID,
  type TermRow,
} from "../../src/core2/modules/offices";
import { holderOf } from "../../src/core2/modules/officials";
import {
  ballot,
  fileCandidacy,
  openContests,
  petitionCirculating,
  petitionOf,
  type ContestRow,
  type FilingRow,
} from "../../src/core2/modules/elections";
import {
  CAMPAIGNS_MODULE_ID,
  CANVASS_MESSAGE_KIND,
  askForDonation,
  campaignFor,
  commissionPoll,
  raceContestIds,
  raceReading,
  rivalDay,
  type PledgeRow,
  type PollRow,
} from "../../src/core2/modules/campaigns";
import { advanceToNextFilingOpen } from "./gov-test-clock";
import { townResidentsByCash } from "./resident-adults-test-kit";

export const START = "2026-01-05";

/**
 * The world's own days, played with the debug bookkeeping off, as the filing
 * wait plays them (tests/support/gov-test-clock.ts): bookkeeping only throws
 * on a broken invariant and writes nothing the records read, so the days come
 * out the same, and each place costs seconds, not minutes, to find out. A
 * day of doors cost 0.7 s with it on and 0.15 s off at Chalan Kanoa II,
 * Northern Mariana Islands, and Sunnyslope, Washington (Dec 11), and the word
 * case draws up to 24 places of sixty days each inside a 15-minute limit.
 * Bookkeeping is back on for everything a case then asserts.
 */
export function quietly<T>(run: () => T): T {
  const previous = setBookkeeping(false);
  try {
    return run();
  } finally {
    setBookkeeping(previous);
  }
}

/** The next day of the world, played quietly. */
export function nextDay(core: CoreState): void {
  quietly(() => advanceCore(core, addDays(makeIsoDate(core.date), 1)));
}

/**
 * Each case draws its places (owner, Nov 17: "be random with it"): a case that
 * needs a particular situation (an open race with a serving incumbent who can
 * run again and a poll showing the challenger ahead; a challenger's evening of
 * doors whose word reaches the incumbent; a counted resident who says yes and
 * opens the incumbent's door) takes the first drawn place where it holds, and
 * names every place it passed over and why. GOLDEN_PATH_SEED replays a draw.
 */
export interface DrawnPlace {
  readonly name: string;
  readonly state: string;
  readonly key: string;
  readonly seed: string;
}

export const seed =
  process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

export function* drawnPlaces(
  purpose: string,
  count: number,
): Generator<DrawnPlace> {
  for (let at = 0; at < count; at += 1) {
    const drawn = drawPlace(seed, `incumbent-response:${purpose}:${at}`);
    yield {
      name: drawn.name,
      state: drawn.state,
      key: drawn.key,
      seed: drawn.seed,
    };
  }
}

/**
 * A drawn place where one case found its race is tried first by the cases
 * after it: each case's needs (an open race with a serving incumbent who can
 * run again and a challenger who can file) are the same ones, and a place
 * that lacks them costs a world and several filing openings to find out. The
 * place was still drawn; the later cases then go on drawing their own.
 */
export const goodPlaces: DrawnPlace[] = [];

export function* placesFor(
  purpose: string,
  count: number,
): Generator<DrawnPlace> {
  for (const place of [...goodPlaces]) yield place;
  for (const place of drawnPlaces(purpose, count))
    if (!goodPlaces.some((g) => g.key === place.key)) yield place;
}

export function rememberGood(place: DrawnPlace) {
  if (!goodPlaces.some((g) => g.key === place.key)) goodPlaces.push(place);
}

export const THREATENED_PLACES = () => placesFor("threatened", 8);

export const WORD_PLACES = () => placesFor("word", 24);

export const COUNTED_PLACES = () => placesFor("counted", 8);

/** The played world (`buildBenchWorld`, every module, the two-level population) in a drawn place: town seats are held by residents with their own circles, as in play. */
export function world(place: DrawnPlace) {
  process.stdout.write(
    `incumbent-response: looking at ${place.name}, ${place.state} (${place.key}), place seed ${place.seed}\n`,
  );
  const { core } = quietly(() =>
    buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    }),
  );
  return {
    core,
    api: coreAPI(core),
    where: `${place.name}, ${place.state} (${place.key}), place seed ${place.seed}`,
  };
}

/**
 * The first open contest whose serving incumbent is a living person who can
 * file again, filed with a challenger: the richest adult the contest's rules
 * let on the ballot. A reason (read from the world's records) where none.
 */
export function incumbentRace(
  api: CoreAPI,
  core: CoreState,
):
  | { contest: ContestRow; incumbent: FilingRow; challenger: FilingRow }
  | string {
  const adults = townResidentsByCash(core, coreAPI(core)).filter(
    (p) =>
      p.alive &&
      Number(START.slice(0, 4)) - Number(p.birthDate.slice(0, 4)) >= 35,
  );
  const file = (personId: string, contestId: string) => {
    const result = fileCandidacy(api, { personId, contestId, platform: [] });
    // An incumbent who is running again has filed already, as in play (the
    // world files them): their filing stands, it is not a refusal.
    if (
      result.status === "refused" &&
      result.unmet.some((u) => u.rule === "already-filed")
    )
      return (
        ballot(api, contestId).find((f) => f.personId === personId) ?? null
      );
    return result.status !== "refused" &&
      ["petitioning", "on-ballot"].includes(result.filing.status ?? "")
      ? result.filing
      : null;
  };
  const seen: string[] = [];
  for (const contest of openContests(api)) {
    if (!contest.incumbentTermId) continue;
    const term = api
      .moduleState(OFFICES_MODULE_ID)
      .table("terms")
      .get(contest.incumbentTermId) as unknown as TermRow | undefined;
    if (term?.status !== "serving") continue;
    // A seat's holder is a named official until someone meets them; the
    // engine's own path makes them a person (holderOf), as a race does.
    const holderId = holderOf(api, term).personId;
    const holder = holderId ? core.people.get(holderId) : undefined;
    if (!holder?.alive) continue;
    const incumbent = file(holder.id, contest.id);
    if (!incumbent) {
      seen.push(`${contest.id}: the incumbent could not file`);
      continue;
    }
    for (const adult of adults) {
      if (adult.id === holder.id) continue;
      const challenger = file(adult.id, contest.id);
      if (!challenger) continue;
      // The case is a two-way race: a poll names the one rival. A contest
      // already holding other candidates (a ticket's running mate, a third
      // party) names whoever leads, which is a different premise.
      const others = ballot(api, contest.id).filter(
        (f) => f.id !== incumbent.id && f.id !== challenger.id,
      );
      if (others.length) {
        seen.push(
          `${contest.id}: ${others.length} other candidate(s) on the ballot`,
        );
        break;
      }
      return { contest, incumbent, challenger };
    }
    seen.push(`${contest.id}: no challenger could file`);
  }
  return `no open contest with a serving incumbent who can run again (${seen.join("; ") || "none held"})`;
}

export type IncumbentRace = Exclude<ReturnType<typeof incumbentRace>, string>;

/**
 * The race the case needs, waited for: a place's town elections open their
 * filing on the place's own calendar, so a world looked at on one day holds no
 * open contest in most places. The world is played to the next day a filing
 * window opens (`advanceToNextFilingOpen`), a few openings at most and none
 * opening more than a year after the world's first day, until a contest with
 * a serving incumbent who can run again and a challenger who can file is
 * open; the reason of the last look, and the day reached, is returned where
 * none opens.
 */
export function raceInPlace(w: { api: CoreAPI; core: CoreState }) {
  const horizon = addDays(makeIsoDate(gameStartDate()), 365);
  let reason = "";
  for (let opening = 0; opening < 6; opening += 1) {
    const race = incumbentRace(w.api, w.core);
    if (typeof race !== "string") return race;
    reason = race;
    const before = w.core.date;
    // Whether a window is open or not: one open now that holds nothing the
    // case needs (a state race whose window runs for months) is passed for
    // the next to open.
    advanceToNextFilingOpen(w.core, horizon);
    if (w.core.date === before) break;
  }
  return `${reason} (looked at each filing window opening to ${w.core.date}, none later than ${horizon})`;
}

/**
 * A drawn world where the incumbent's own poll, taken after the challenger
 * has walked the town's doors, shows the challenger ahead, and the town's
 * doors are on offer to the incumbent. Up to eight places are drawn; each
 * passed over is named with why.
 */
export function threatenedIncumbent() {
  const tried: string[] = [];
  for (const place of THREATENED_PLACES()) {
    const w = world(place);
    const race = raceInPlace(w);
    if (typeof race === "string") {
      tried.push(`${w.where}: ${race}`);
      continue;
    }
    const { api, core } = w;
    const holder = core.people.get(race.incumbent.personId)!;
    // The challenger's campaign gains steam: weeks of doors in town.
    takeCampaignDayChoice(api, race.challenger.id, "canvass", {
      world: true,
      hours: 400,
    });
    // Nothing else tells the incumbent how the race stands yet.
    if (raceReading(api, race.incumbent.id, holder, holder.placeId)) {
      tried.push(`${w.where}: the incumbent already had a reading`);
      continue;
    }
    // The incumbent's campaign raises what a poll costs from the people it
    // can ask, then commissions one.
    for (const id of [...core.people.keys()].sort())
      askForDonation(api, race.incumbent.id, id);
    const poll = commissionPoll(api, {
      filingId: race.incumbent.id,
      sampleSize: 100,
    });
    const reading = raceReading(api, race.incumbent.id, holder, holder.placeId);
    // A poll comes back all undecided when nobody who answers can be placed:
    // `commissionPoll` reads a respondent's warmth only from their
    // impressions, which full people keep, and otherwise their side's
    // candidate by party, and this race's filings carry no party. A counted
    // resident who told the challenger yes at the doors keeps it in the
    // pledges and doors rows, which the poll does not read (Kingston, Nevada,
    // 3238100, at seed 87e810eeb3330df0: all 100 who answered were counted
    // residents, 6 of them had told the challenger yes, and all 100 came back
    // undecided; at Bryant, Washington, 5308500, none of the 100 held an
    // impression, and all came back undecided). That is the poll
    // engine's to read, not this case's.
    if (!poll.contacted || !reading || reading.threat <= 0) {
      tried.push(
        `${w.where}: the incumbent's poll (${poll.contacted} answered, ${JSON.stringify(poll.answers)}) does not show the challenger ahead`,
      );
      continue;
    }
    const calm = (town: string) => {
      const polls = api.moduleState(CAMPAIGNS_MODULE_ID).table("polls");
      polls.remove(poll.id);
      const day = rivalDay(api, race.incumbent.id, holder, town);
      polls.put(poll as unknown as ModuleRow);
      return day;
    };
    // The town's doors on offer to them (a town with no door left to knock
    // offers none).
    const home = calm(holder.placeId);
    if (home.doorHours <= 0) {
      tried.push(`${w.where}: the incumbent's day has no doors on offer`);
      continue;
    }
    process.stdout.write(
      `incumbent-response (threatened): used ${w.where}; passed over ${tried.length}: ${tried.join("; ") || "none"}\n`,
    );
    rememberGood(place);
    return { ...w, race, holder, poll, reading, calm };
  }
  throw new Error(
    `no drawn place had a threatened incumbent (seed ${seed}): ${tried.join("; ")}`,
  );
}

export interface MessageLike {
  readonly id: string;
  readonly kind?: string;
  readonly candidateId: string;
  readonly date: string;
  readonly witnessIds: readonly string[];
}

export interface WordLike {
  readonly id: string;
  readonly candidateId: string;
  readonly date: string;
  readonly contestId?: string;
  readonly rivalId?: string;
  readonly messageId?: string;
  readonly tellerId?: string;
}

export interface DoorLike {
  readonly id: string;
  readonly campaignId: string;
  readonly householdId: string;
  readonly date: string;
  readonly lastDate?: string;
  readonly told?: Readonly<Record<string, readonly string[]>>;
}

/**
 * The yeses a candidate has been told, recounted from the records the
 * reading names: each yes to a candidate on the ballot held by someone they
 * know in town whose relationship with them was last in touch after that
 * word was first given (pledge row id to the candidate it is for), each yes
 * a resident still in town named at their latest answer at their own
 * campaign's doors and still holds, and everyone those people are. A race for
 * several seats is read whole: a yes for any of them counts.
 */
export function toldFromRecords(
  api: CoreAPI,
  core: CoreState,
  candidateId: string,
  town: string,
  contestId: string,
  campaignId: string,
) {
  const campaigns = api.moduleState(CAMPAIGNS_MODULE_ID);
  const pledges = campaigns.table("pledges");
  const candidate = core.people.get(candidateId)!;
  const race = raceContestIds(api, contestId);
  const onBallot = new Set(
    race.flatMap((id) => ballot(api, id).map((f) => f.personId)),
  );
  onBallot.add(candidateId);
  const store = residentsRuntime(core)?.store;
  const covered = new Set<string>();
  const told = new Map<string, string>();
  for (const id of candidate.knownIds) {
    const person = core.people.get(id);
    if (!person?.alive || person.placeId !== town) continue;
    covered.add(id);
    const [a, b] = [id, candidateId].sort();
    const last = core.relationships.get(`${a}:${b}`)?.lastContactDate;
    for (const pledge of pledges.query("byVoter", [
      id,
    ]) as unknown as PledgeRow[])
      if (
        race.includes(pledge.contestId) &&
        onBallot.has(pledge.candidateId) &&
        last !== undefined &&
        last > (pledge.firstDate ?? pledge.date)
      )
        told.set(pledge.id, pledge.candidateId);
  }
  const doors = campaigns
    .table("doors")
    .query("byCampaign", [campaignId]) as unknown as DoorLike[];
  const latest = new Map<string, { at: string; yes: readonly string[] }>();
  for (const row of doors)
    for (const [voterId, yes] of Object.entries(row.told ?? {})) {
      const at = row.lastDate ?? row.date;
      if (!latest.has(voterId) || at > latest.get(voterId)!.at)
        latest.set(voterId, { at, yes });
    }
  for (const [voterId, { yes }] of latest) {
    const person = core.people.get(voterId as never);
    const here = person
      ? person.alive && person.placeId === town
      : store?.countedMember(voterId as never) !== undefined;
    if (!here) continue;
    covered.add(voterId);
    for (const candidate of yes)
      for (const seat of race) {
        const id = `${voterId}|${seat}|${candidate}`;
        if (onBallot.has(candidate) && pledges.get(id)) told.set(id, candidate);
      }
  }
  const toldTo = (id: string) =>
    [...told].filter(([, c]) => c === id).map(([pledgeId]) => pledgeId);
  return { covered, told, toldTo, doors };
}

/**
 * The rival a reading names is the one told most: no rival on the ballot was
 * told of more yeses (ties by id), and none is named where no rival was told
 * of any.
 */
export function expectBestRival(
  api: CoreAPI,
  reading: { readonly rivalId: string | null },
  records: ReturnType<typeof toldFromRecords>,
  candidateId: string,
  contestId: string,
  where: string,
) {
  // Everyone standing for any seat of the race, as the reading hears them.
  const rivals = raceContestIds(api, contestId)
    .flatMap((id) => ballot(api, id).map((f) => f.personId))
    .filter((id) => id !== candidateId)
    .map((id) => [id, records.toldTo(id).length] as const)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const best = rivals[0];
  expect(reading.rivalId, `${where}: the best rival is named`).toBe(
    best && best[1] > 0 ? best[0] : null,
  );
}

/**
 * A drawn world where the challenger's evening of doors met people the
 * incumbent knows and, in the days that follow, one of them passed word of
 * it on to the incumbent, who has no poll of their own: the word is what
 * they read the race from. Many places pass it over for a reason the world
 * gives (no seat held, no one met who knows the incumbent, or an incumbent
 * their own circle is warmer to), so up to 24 are drawn; each passed over is
 * named with why.
 */
export function wordOfDoors(
  /** A further premise a case needs of the place found: a reason to pass it over, or null. */
  needs?: (found: {
    core: CoreState;
    api: CoreAPI;
    race: IncumbentRace;
    holder: NonNullable<ReturnType<CoreState["people"]["get"]>>;
    town: string;
  }) => string | null,
  /**
   * `word: false` is for a case that takes the word away itself (the doors and
   * told cases): the place needs the same race and a challenger whose doors
   * met people, not word reaching the incumbent, which only about one place in
   * twelve shows and which each place costs minutes to find out.
   */
  options: { word?: boolean } = {},
) {
  const needWord = options.word !== false;
  const tried: string[] = [];
  for (const place of WORD_PLACES()) {
    const w = world(place);
    const race = raceInPlace(w);
    if (typeof race === "string") {
      tried.push(`${w.where}: ${race}`);
      continue;
    }
    const { api, core } = w;
    const campaigns = api.moduleState(CAMPAIGNS_MODULE_ID);
    const town = (
      campaigns.table("town").get("town") as unknown as { townPlaceId: string }
    ).townPlaceId;
    // Word of the doors reaches only a candidate who knows someone: the
    // campaigns engine passes it on through a person met at a door whom the
    // candidate knows (`rivalWordPassedOn` skips a candidate who knows
    // nobody). An incumbent who knows nobody is passed over before the days
    // of doors. (Seed 87e810eeb3330df0: at Washington, D.C. and Spelter,
    // West Virginia the incumbent knew nobody on the first day and still
    // nobody after sixty days of doors.)
    if (
      needWord &&
      core.people.get(race.incumbent.personId)!.knownIds.size === 0
    ) {
      tried.push(
        `${w.where}: the incumbent knows nobody, so no one can pass word of the doors on`,
      );
      continue;
    }
    // The challenger's campaign gains steam at the doors, an evening of them
    // every day, while the days pass in the world. The campaigns engine's
    // own day passes word of an evening on once someone met at a door who
    // knows the incumbent has been in touch with them since.
    const canvassed = () =>
      new Map(
        (
          campaigns
            .table("messages")
            .query("byContest", [race.contest.id]) as unknown as MessageLike[]
        )
          .filter(
            (m) =>
              m.kind === CANVASS_MESSAGE_KIND &&
              m.candidateId === race.challenger.personId,
          )
          .map((m) => [m.id, m]),
      );
    const wordOf = () => {
      const messages = canvassed();
      return (
        campaigns
          .table("rivalWord")
          .query("byCandidate", [
            race.incumbent.personId,
          ]) as unknown as WordLike[]
      ).find((r) => !!r.messageId && messages.has(r.messageId));
    };
    // The challenger's campaign has gained steam before the days begin: weeks
    // of doors in town (as in the threatened case), so their yeses can outnumber
    // the incumbent's among those who tell the incumbent. A world incumbent
    // usually leads the yeses people tell, so a race where the challenger leads
    // is the one this case reads.
    takeCampaignDayChoice(api, race.challenger.id, "canvass", {
      world: true,
      hours: 400,
    });
    let word: WordLike | undefined;
    // Every evening of the sixty, gathered day by day: the engine keeps a
    // message only while word of it can still pass on (`foldRivalWord`).
    const evenings = new Map<string, MessageLike>();
    for (
      let day = 0;
      day < (needWord ? 60 : 20) && !(needWord && word);
      day += 1
    ) {
      if (
        campaignDayChoices(api, race.challenger.id, true).find(
          (c) => c.kind === "canvass",
        )?.available
      )
        takeCampaignDayChoice(api, race.challenger.id, "canvass", {
          world: true,
        });
      nextDay(core);
      for (const [id, message] of canvassed()) evenings.set(id, message);
      word = wordOf();
    }
    if (!needWord) {
      const holderNow = core.people.get(race.incumbent.personId)!;
      const met = new Set(
        [...evenings.values()].flatMap((m) =>
          m.witnessIds.filter((id) => holderNow.knownIds.has(id as never)),
        ),
      );
      if (met.size === 0) {
        tried.push(
          `${w.where}: in twenty days of doors (${evenings.size} evenings), none met know the incumbent`,
        );
        continue;
      }
    } else if (!word) {
      const holderNow = core.people.get(race.incumbent.personId)!;
      const met = new Set(
        [...evenings.values()].flatMap((m) =>
          m.witnessIds.filter((id) => holderNow.knownIds.has(id as never)),
        ),
      );
      tried.push(
        `${w.where}: in sixty days of doors (${evenings.size} evenings), word did not reach the incumbent from the ${met.size} met who know them`,
      );
      continue;
    }
    const filingId = race.incumbent.id;
    const polls = (
      campaigns
        .table("polls")
        .query("byContest", [race.contest.id]) as unknown as PollRow[]
    ).filter((p) => p.campaignId === campaignFor(api, filingId).id);
    if (polls.length) {
      tried.push(`${w.where}: the incumbent's campaign took a poll meanwhile`);
      continue;
    }
    const holder = core.people.get(race.incumbent.personId)!;
    const reading = raceReading(api, filingId, holder, town);
    if (
      needWord &&
      (!reading || reading.sourceRecordId !== word?.id || reading.threat <= 0)
    ) {
      tried.push(
        `${w.where}: the word does not show the challenger ahead among the incumbent's circle (${JSON.stringify(reading)})`,
      );
      continue;
    }
    // The same day with no word of any rival.
    const unheard = () => {
      const table = campaigns.table("rivalWord");
      const rows = (
        table.query("byCandidate", [holder.id]) as unknown as WordLike[]
      ).slice();
      for (const row of rows) table.remove(row.id);
      const day = rivalDay(api, filingId, holder, town);
      for (const row of rows) table.put(row as unknown as ModuleRow);
      return day;
    };
    const calm = unheard();
    if (calm.doorHours <= 0 && holder.placeId === town) {
      tried.push(`${w.where}: the incumbent's day has no doors on offer`);
      continue;
    }
    if (
      !campaignDayChoices(api, filingId, true).find((c) => c.kind === "canvass")
        ?.available
    ) {
      tried.push(
        `${w.where}: the town offers the incumbent's canvass no doors`,
      );
      continue;
    }
    const why = needs?.({ core, api, race, holder, town });
    if (why) {
      tried.push(`${w.where}: ${why}`);
      continue;
    }
    const message = word ? canvassed().get(word.messageId!) : undefined;
    process.stdout.write(
      `incumbent-response (word): used ${w.where}; passed over ${tried.length}: ${tried.join("; ") || "none"}\n`,
    );
    rememberGood(place);
    return {
      ...w,
      race,
      holder,
      town,
      message: message as MessageLike,
      word: word as WordLike,
      reading: reading as NonNullable<typeof reading>,
      calm,
    };
  }
  throw new Error(
    `no drawn place passed word of the challenger's doors to the incumbent with more people telling them of a yes to the challenger than to them, in the drawn places (seed ${seed}): ${tried.join("; ")}`,
  );
}

/**
 * The played world (`buildBenchWorld`, every module, the two-level
 * population) in a drawn place, where the challenger's canvass, which
 * reaches counted residents as a count, took yeses from some, and the
 * incumbent's own canvass then walked the town's doors the same day, once
 * both petitions are in; then the days pass in the world until word of a
 * rival reaches the incumbent, and the reading it sets them on is read.
 * Up to six places are drawn; each passed over is named with why (no seat
 * held, a petition out past eight months, no counted resident who said yes
 * opening the incumbent's door, no word within 150 days, or no counted
 * resident's yes left told by then).
 */
export function countedAtTheDoor() {
  const tried: string[] = [];
  for (const place of COUNTED_PLACES()) {
    const { core } = quietly(() =>
      buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      }),
    );
    const api = coreAPI(core);
    const w = {
      core,
      api,
      where: `${place.name}, ${place.state} (${place.key}), place seed ${place.seed}`,
    };
    const race = raceInPlace(w);
    if (typeof race === "string") {
      tried.push(`${w.where}: ${race}`);
      continue;
    }
    const campaigns = api.moduleState(CAMPAIGNS_MODULE_ID);
    // A circulating petition's doors ask for signatures, not the vote: the
    // days pass in the world until both petitions are in, if that is within
    // eight months (the soonest contest's, `openContests`).
    const filingIds = [race.challenger.id, race.incumbent.id];
    const circulating = () =>
      filingIds.some((id) => petitionCirculating(api, id));
    const due = filingIds
      .map((id) => petitionOf(api, id)?.due ?? "")
      .sort()
      .at(-1)!;
    const limit = addDays(makeIsoDate(core.date), 240);
    if (circulating() && due > limit) {
      tried.push(`${w.where}: a petition circulates until ${due}`);
      continue;
    }
    if (circulating())
      quietly(() => advanceCore(core, addDays(makeIsoDate(due), 1)));
    while (circulating() && core.date <= limit) nextDay(core);
    const canvasses = (filingId: string) =>
      campaignDayChoices(api, filingId, true).find((c) => c.kind === "canvass")
        ?.available;
    if (!canvasses(race.challenger.id) || !canvasses(race.incumbent.id)) {
      tried.push(
        `${w.where}: a canvass has no doors on offer on ${core.date} (petitions circulating: ${circulating()})`,
      );
      continue;
    }
    takeCampaignDayChoice(api, race.challenger.id, "canvass", {
      world: true,
      hours: 400,
    });
    const countedYeses = (
      campaigns
        .table("pledges")
        .query("byCandidate", [
          race.challenger.personId,
        ]) as unknown as PledgeRow[]
    ).filter(
      (p) =>
        p.contestId === race.contest.id && !core.people.has(p.voterId as never),
    );
    if (!countedYeses.length) {
      tried.push(
        `${w.where}: no counted resident said yes at the challenger's doors by ${core.date}`,
      );
      continue;
    }
    const campaignId = campaignFor(api, race.incumbent.id).id;
    const toldAt = () =>
      (
        campaigns
          .table("doors")
          .query("byCampaign", [campaignId]) as unknown as DoorLike[]
      ).flatMap((door) =>
        Object.entries(door.told ?? {}).map(([voterId, yes]) => ({
          door,
          voterId,
          yes,
          counted: !core.people.has(voterId as never),
          pledgeId: `${voterId}|${race.contest.id}|${race.challenger.personId}`,
        })),
      );
    // What the incumbent's doors were told before this evening.
    const before = new Map(
      toldAt().map((t) => [`${t.door.id}|${t.voterId}`, t.yes]),
    );
    takeCampaignDayChoice(api, race.incumbent.id, "canvass", {
      world: true,
      hours: 400,
    });
    const told = toldAt();
    const doors = new Set(told.map((t) => t.door.id));
    // Told this evening: an answer the doors rows did not hold before.
    const fresh = told.filter(
      (t) => before.get(`${t.door.id}|${t.voterId}`)?.join() !== t.yes.join(),
    );
    const pledges = campaigns.table("pledges");
    const counted = told.filter(
      (t) =>
        t.counted &&
        t.yes.includes(race.challenger.personId) &&
        pledges.get(t.pledgeId) !== undefined,
    );
    if (!counted.length) {
      tried.push(
        `${w.where}: of ${countedYeses.length} counted residents who said yes to the challenger, none opened the incumbent's door (${told.length} answered it)`,
      );
      continue;
    }
    // What each who answered this evening holds now, before the days pass.
    const seats = raceContestIds(api, race.contest.id);
    const heldNow = (voterId: string) =>
      (pledges.query("byVoter", [voterId]) as unknown as PledgeRow[])
        .filter((p) => seats.includes(p.contestId))
        .map((p) => p.candidateId);
    const answeredThisEvening = fresh.map((t) => ({
      ...t,
      held: heldNow(t.voterId),
    }));
    const firstHeld = heldNow(counted[0]!.voterId);
    const firstPledge = pledges.get(counted[0]!.pledgeId) as unknown as
      PledgeRow | undefined;
    // The days pass in the world (both campaigns' own turns, word passing
    // as the campaigns engine passes it) until word of a rival sets the
    // incumbent reading the race, or 150 days, or the eve of the election.
    const holder = core.people.get(race.incumbent.personId)!;
    const town = (
      campaigns.table("town").get("town") as unknown as { townPlaceId: string }
    ).townPlaceId;
    const eve = addDays(makeIsoDate(race.contest.electionDate), -1);
    const waitUntil = [addDays(makeIsoDate(core.date), 150), eve].sort()[0]!;
    let reading: ReturnType<typeof raceReading> = null;
    while (core.date < waitUntil && reading?.sourceKind !== "word") {
      nextDay(core);
      reading = holder.alive
        ? raceReading(api, race.incumbent.id, holder, town)
        : null;
    }
    if (reading?.sourceKind !== "word") {
      tried.push(
        `${w.where}: no word of a rival set the incumbent reading the race by ${core.date}`,
      );
      continue;
    }
    const records = toldFromRecords(
      api,
      core,
      holder.id,
      town,
      race.contest.id,
      campaignId,
    );
    // A counted resident is never someone the incumbent knows: their told
    // yes came through the incumbent's own doors.
    const countedTold = records
      .toldTo(race.challenger.personId)
      .filter((id) => !core.people.has(id.split("|")[0] as never));
    if (!countedTold.length) {
      tried.push(
        `${w.where}: word came on ${core.date}, by when no counted resident still held a yes to the challenger they told the incumbent's doors`,
      );
      continue;
    }
    process.stdout.write(
      `incumbent-response (counted): used ${w.where}; passed over ${tried.length}: ${tried.join("; ") || "none"}\n`,
    );
    return {
      ...w,
      race,
      campaignId,
      doors,
      told,
      answeredThisEvening,
      counted,
      countedYeses,
      firstHeld,
      firstPledge,
      holder,
      town,
      reading,
      records,
      countedTold,
    };
  }
  throw new Error(
    `no drawn place had a counted resident who said yes to the challenger open the incumbent's door and still tell it when word reached the incumbent, in the drawn places (seed ${seed}): ${tried.join("; ")}`,
  );
}

/**
 * A candidate's evenings of doors, each the day's own hours (the game's
 * canvass choice, no hours given), one a day for `evenings` days; the clock
 * stands on the last evening's day.
 */
export function walkEvenings(
  api: CoreAPI,
  core: CoreState,
  filingId: string,
  evenings: number,
): void {
  for (let i = 0; i < evenings; i += 1) {
    if (
      campaignDayChoices(api, filingId, true).find((c) => c.kind === "canvass")
        ?.available
    )
      takeCampaignDayChoice(api, filingId, "canvass", { world: true });
    if (i < evenings - 1) nextDay(core);
  }
}
