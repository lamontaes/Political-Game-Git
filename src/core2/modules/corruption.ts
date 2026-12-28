/**
 * Basic corruption (M3-09). A bribe is two decisions made through the core's
 * one chooser: someone who wants a favor decides whether to offer, and the
 * official decides whether to take it, each from their own traits, money and
 * tie to the other. A taken bribe moves the offerer's own money to the
 * official's own money through the cash journal, so every dollar balances and
 * the payment is on the books, and both hold the crime as a record. Nothing
 * rolls to catch anyone: it surfaces only through a real route, such as one
 * party falling out with the other and deciding to tell someone.
 */
import { scoreOffers, decisionFromScores } from "../choice";
import { closenessBetween, currentCloseness } from "../closeness";
import { decisionKinds } from "../trait-decision-table";
import rows from "../data/corruption/parameters.json" with { type: "json" };
import { isExplicitlyControlledPersonV1 } from "../player-control-state-v1";
import type { CashJournalPosting } from "./people";
import type { Parameter } from "../parameters";
import type {
  ActionDefinition,
  ActOffer,
  CoreAPI,
  CoreModule,
  CoreState,
  PersonId,
  PersonState,
} from "../types";
import { fieldsOf } from "../module-fields";

export const CORRUPTION_MODULE_ID = "corruption";
/** A bribe taken to the press: public record the news carries. */
export const SCANDAL_REPORTED = "scandal.reported";
/** A bribe offered to the player's seat: the cause record of the bribe-offer scene. */
export const BRIBE_OFFERED = "corruption.bribe-offered";
/** An official turned a bribe down (the player or anyone else), a record other engines and the director read. */
export const BRIBE_REFUSED = "corruption.bribe-refused";
/** The person who offered it pressed the official again after the refusal. */
export const BRIBE_PRESSED = "corruption.bribe-pressed";
const offerEventId = (crimeId: string) => `${BRIBE_OFFERED}:${crimeId}`;
const SOURCE_KIND = "corruption:bribe";
const PARAMETERS = rows as Readonly<Record<string, Parameter>>;
const c = (api: CoreAPI, key: string) => {
  const row = PARAMETERS[key];
  if (!row) return api.parameter(key);
  if (row.stopgapId) api.stopgap(row.stopgapId);
  return row.value;
};

export interface BribeAsk {
  offererId: PersonId;
  officialId: PersonId;
  /** What the favor is worth to the person who wants it, in minor units. */
  stakeMinor: number;
  /** What the favor is: a vote, a permit, a contract (a record id). */
  subjectId: string;
  /**
   * A chosen answer in place of the engine's (dev mode): whether the offerer offers and whether the
   * official takes. The decision is made at the same point and kept with the same reasons, with the
   * pick and what the engine would have said recorded beside them. Left out, the engine decides.
   */
  pick?: { offer?: boolean; take?: boolean };
}

export interface CrimeRecord {
  id: string;
  kind: "bribe";
  date: string;
  offererId: PersonId;
  officialId: PersonId;
  amountMinor: number;
  subjectId: string;
  offered: boolean;
  taken: boolean;
  /**
   * An offer to the person the player controls, which waits for the player's
   * own answer in the scene (the cause record `corruption.bribe-offered`): a
   * trait decides only for people the player is not (owner, Nov 8).
   */
  pending?: true;
  /** Taken bribes by this official that the offerer had learned of when offering (knowledge records). */
  heardOf?: readonly string[];
  reasons: Readonly<Record<string, Readonly<Record<string, number>>>>;
}

const table = (api: CoreAPI, name: string) =>
  api.moduleState(CORRUPTION_MODULE_ID).table(name);
const pending = new WeakMap<
  object,
  { role: "offer" | "take" | "tell"; values: Record<string, number> }
>();
const journalRecords = new WeakMap<object, Map<string, unknown>>();
/** People party to a taken bribe, rebuilt from the table when first read. */
const partySets = new WeakMap<object, Set<PersonId>>();
function partiesOf(api: CoreAPI): Set<PersonId> {
  let set = partySets.get(api.state);
  if (!set) {
    set = new Set();
    for (const row of table(api, "crimes").rows() as unknown as CrimeRecord[])
      if (row.taken) set.add(row.offererId).add(row.officialId);
    partySets.set(api.state, set);
  }
  return set;
}

function closeness(api: CoreAPI, a: PersonId, b: PersonId): number {
  return closenessBetween(api.state, a, b);
}

function decide(
  api: CoreAPI,
  personId: PersonId,
  role: "offer" | "take" | "tell",
  values: Record<string, number>,
  targetId: string,
  picked?: boolean,
): { yes: boolean; values: Record<string, number> } {
  const action = (id: string, yes: boolean): ActionDefinition => ({
    id,
    actKinds: decisionKinds(`corruption.${role}`, id),
    goalKinds: [],
    need: "money",
    effortParameter: "zero",
    effectParameter: "one",
    targetKind: "crime",
    effect: "corruption",
    reasonBindings: [
      {
        id: "circumstances",
        provider: "corruption-circumstances",
        weightParameter: "one",
        arguments: { yes: String(yes) },
        stopgapId: "SG-P15-corruption-weights",
      },
    ],
  });
  const offers: ActOffer[] = [
    action(`corruption-${role}-no`, false),
    action(`corruption-${role}-yes`, true),
  ].map((definition) => ({
    definition,
    targetId,
    availableHours: api.parameter("hoursPerDay"),
  }));
  pending.set(api.state, { role, values });
  const scored = scoreOffers(api.state, personId, offers, {
    needValues: { money: api.parameter("zero") },
  });
  pending.delete(api.state);
  const decision = decisionFromScores(api.state, personId, scored);
  // The record keeps temperament beside the circumstances: the chooser's
  // trait term toward yes over no, at the decision's own weight.
  const trait = (yes: boolean) =>
    scored.find(
      (row) =>
        row.offer.definition.id === `corruption-${role}-${yes ? "yes" : "no"}`,
    )?.reasons.trait ?? api.parameter("zero");
  const engineYes =
    decision.selected?.definition.id === `corruption-${role}-yes`;
  return {
    yes: picked ?? engineYes,
    values: {
      ...values,
      temperament: trait(true) - trait(false),
      // A chosen answer is on the record beside what the engine would have said (1 yes, -1 no).
      ...(picked === undefined
        ? {}
        : { picked: picked ? 1 : -1, engineSaid: engineYes ? 1 : -1 }),
    },
  };
}

/**
 * A person's money pressure: a month of their living costs against that month
 * plus the cash they hold, between 0 (a deep cushion) and 1 (nothing put by).
 * An official weighs it in deciding whether to take a bribe.
 */
function pressure(api: CoreAPI, person: Readonly<PersonState>): number {
  const month = person.livingCostDailyMinor * c(api, "daysPerMonth");
  return (
    (c(api, "corruptionPressureWeight") * month) /
    (month + person.liquidMinor + api.parameter("one"))
  );
}

/**
 * What an official weighs in taking a bribe of this size from someone this
 * close, besides their temperament (the shared chooser's trait term, at the
 * decision's own weight): the bribe's share of itself plus a month of living
 * costs and the cash on hand, their own money pressure, and the tie. Each is
 * a share between 0 and 1, so a larger bribe tempts more without overwhelming
 * honesty. Read without paying, so a calibration can order a town's adults by
 * it.
 */
export function takeValues(
  api: CoreAPI,
  official: Readonly<PersonState>,
  amountMinor: number,
  tie: number,
): Record<string, number> {
  const month = official.livingCostDailyMinor * c(api, "daysPerMonth");
  return {
    need:
      (c(api, "corruptionNeedWeight") * amountMinor) /
      (amountMinor + month + official.liquidMinor + api.parameter("one")),
    pressure: pressure(api, official),
    tie: c(api, "corruptionTieWeight") * tie,
  };
}

/**
 * What someone who wants a favor weighs in offering an official a bribe for
 * it, besides their temperament (the shared chooser's trait term, at the
 * decision's own weight): how much the favor matters, its worth against a
 * year of their own living costs; their tie to the official; and the bribes
 * they have learned the official took. Read without paying, so the audit's
 * kept calls show the case.
 */
export function offerValues(
  api: CoreAPI,
  offerer: Readonly<PersonState>,
  stakeMinor: number,
  tie: number,
  heardOf: number,
): Record<string, number> {
  return {
    stake: Math.log1p(
      stakeMinor /
        (offerer.livingCostDailyMinor * api.parameter("daysPerMeanYear") +
          api.parameter("one")),
    ),
    tie: c(api, "corruptionTieWeight") * tie,
    reputation: c(api, "corruptionReputationWeight") * Math.log1p(heardOf),
  };
}

/**
 * The least this official would take: the bribe at which what it means to
 * them (its share of itself plus a month of their living costs and the cash
 * they hold), their money pressure, the tie and their temperament just meet
 * the pull of refusing. Null when no amount would (the bribe's own pull tops
 * out below what holds them back). An official who would take anything asks
 * at least a day of their own living costs.
 */
export function officialPrice(
  api: CoreAPI,
  official: Readonly<PersonState>,
  tie: number,
): number | null {
  const month = official.livingCostDailyMinor * c(api, "daysPerMonth");
  const cushion = month + official.liquidMinor + api.parameter("one");
  const weight = c(api, "corruptionNeedWeight");
  const values = takeValues(api, official, api.parameter("zero"), tie);
  const temperament =
    decide(api, official.id, "take", {}, `price:${official.id}`).values
      .temperament ?? api.parameter("zero");
  const short =
    c(api, "corruptionTakeHonestPull") -
    values.pressure! -
    values.tie! -
    temperament;
  if (short >= weight) return null;
  if (short <= api.parameter("zero"))
    return Math.max(api.parameter("one"), official.livingCostDailyMinor);
  return Math.ceil((short * cushion) / (weight - short));
}

/**
 * What the offerer puts on the table, from both sides' own records: the
 * official's price (the bribes the offerer has heard they took, or what their
 * own pressure and temperament ask), raised toward what the favor is worth to
 * the offerer by the bargaining share, never past that worth or the cash the
 * offerer holds. An official with no price is offered the favor's worth.
 */
export function bribeAmount(
  api: CoreAPI,
  offerer: Readonly<PersonState>,
  official: Readonly<PersonState>,
  stakeMinor: number,
  tie: number,
  knownAmounts: readonly number[],
): number {
  const price = knownAmounts.length
    ? knownAmounts.reduce((a, b) => a + b, 0) / knownAmounts.length
    : officialPrice(api, official, tie);
  const ask =
    price === null || price >= stakeMinor
      ? stakeMinor
      : price + (stakeMinor - price) * c(api, "bribeBargainShare");
  return Math.max(
    api.parameter("zero"),
    Math.min(offerer.liquidMinor, Math.round(ask)),
  );
}

/** In words, why this official cannot be bribed for this subject; null when they can (or nothing knows the subject). */
export function bribeRefusal(
  api: CoreAPI,
  ask: Pick<BribeAsk, "officialId" | "subjectId">,
): string | null {
  // Whether the official has a say over what is asked for: each module that
  // knows a kind of subject (the legislature, for a bill) carries a `bribeScope`
  // that answers with the reason the official has none, or null.
  for (const scope of fieldsOf(api.state as CoreState, "bribeScope")) {
    const reason = scope(api, ask.subjectId, ask.officialId);
    if (reason) return reason;
  }
  return null;
}

/** Someone who wants a favor may offer a bribe; the official may take it. */
export function considerBribe(api: CoreAPI, ask: BribeAsk): CrimeRecord | null {
  const offerer = api.state.people.get(ask.offererId);
  const official = api.state.people.get(ask.officialId);
  if (!offerer?.alive || !official?.alive) return null;
  // Traits decide only for people the player isn't, as with the answer to an offer below: no bribe
  // is offered in the player's name unless the offer itself was picked (`pick.offer`).
  if (isPlayerSeat(api, ask.offererId) && ask.pick?.offer === undefined)
    return null;
  // An official with no say over the subject cannot sell it: no offer, no record, no money.
  if (bribeRefusal(api, ask)) return null;
  const tie = closeness(api, ask.offererId, ask.officialId);
  // What the offerer has learned of this official: bribes they are known to
  // have taken, from the offerer's own knowledge records.
  const known = crimesKnownTo(api, ask.offererId).filter(
    (row) => row.taken && row.officialId === ask.officialId,
  );
  const heardOf = known.map((row) => row.id).sort();
  const amount = bribeAmount(
    api,
    offerer,
    official,
    ask.stakeMinor,
    tie,
    known.map((row) => row.amountMinor),
  );
  if (amount <= api.parameter("zero")) return null;
  const offer = decide(
    api,
    ask.offererId,
    "offer",
    offerValues(api, offerer, ask.stakeMinor, tie, heardOf.length),
    ask.subjectId,
    ask.pick?.offer,
  );
  // The player's seat: the offer is put to the player, who answers it in the scene.
  const toPlayer = offer.yes && isPlayerSeat(api, ask.officialId);
  const take =
    offer.yes && !toPlayer
      ? decide(
          api,
          ask.officialId,
          "take",
          takeValues(api, official, amount, tie),
          ask.subjectId,
          ask.pick?.take,
        )
      : undefined;
  const id = `bribe:${api.state.date}:${ask.offererId}:${ask.officialId}:${ask.subjectId}`;
  const record: CrimeRecord = {
    id,
    kind: "bribe",
    date: api.state.date,
    offererId: ask.offererId,
    officialId: ask.officialId,
    amountMinor: amount,
    subjectId: ask.subjectId,
    offered: offer.yes,
    taken: !!take?.yes,
    ...(toPlayer ? { pending: true as const } : {}),
    ...(heardOf.length ? { heardOf } : {}),
    reasons: { offer: offer.values, ...(take ? { take: take.values } : {}) },
  };
  if (!offer.yes) return record;
  // A taken bribe is on the record once the money has moved.
  if (record.taken) pay(api, record);
  table(api, "crimes").put(record as unknown as { id: string });
  if (toPlayer) {
    announceOffer(api, record, ask);
    return record;
  }
  if (record.taken) {
    partiesOf(api).add(record.offererId).add(record.officialId);
    // Passing the money is time spent together, as large as the falling-out
    // it can cost (settleBribe): a payer with no tie to the official has none
    // to lose when the favor does not come.
    api.relationship(
      ask.offererId,
      ask.officialId,
      "contact",
      c(api, "bribeBreachHoursPerDayOfCost") *
        (amount / Math.max(offerer.livingCostDailyMinor, 1)),
      undefined,
      { cause: "bribe-taken", sourceId: id },
    );
  }
  if (!record.taken) afterRefusal(api, record, tie, heardOf.length);
  // Both parties hold the act; no one else does.
  for (const personId of [ask.offererId, ask.officialId])
    api.observe(personId, {
      key: `crime:${id}`,
      value: record.taken ? "bribe-taken" : "bribe-refused",
      learnedAt: api.state.date,
      sourceId: id,
      access: "self",
    });
  return record;
}

/** Whether the person is the player, or the person the player controls. */
function isPlayerSeat(api: CoreAPI, personId: PersonId): boolean {
  return (
    personId === api.state.playerId ||
    isExplicitlyControlledPersonV1(api.state, personId)
  );
}

/** What the favor is, as the scene says it: a contract's award or a vote on a bill. */
function favorOf(subjectId: string): string {
  return subjectId.startsWith("contract:") ? "contract" : "vote";
}

/**
 * What the offer wants, on every bribe record a scene reads (offered,
 * refused, pressed): the favor's kind, and the thing itself, the bill for a
 * vote or the award for a contract with the spending line it pays from
 * (contracts.ts subject `contract:<government>:<line>:<date>`).
 */
export function wantedFacts(subjectId: string): Record<string, string> {
  if (favorOf(subjectId) === "vote")
    return { favor: "vote", billId: subjectId };
  const parts = subjectId.split(":");
  const line = parts.length >= 4 ? parts[parts.length - 2]! : "";
  return {
    favor: "contract",
    contractId: subjectId,
    ...(line ? { contractLine: line } : {}),
  };
}

/**
 * An offer made to the player's seat is a record the director stages as a
 * scene (`bribe-offer`): who offers, what it asks, and the bill when it is a
 * vote. Both hold the offer; the money moves only if the player takes it.
 */
function announceOffer(api: CoreAPI, record: CrimeRecord, ask: BribeAsk): void {
  const official = api.state.people.get(record.officialId)!;
  for (const personId of [record.offererId, record.officialId])
    api.observe(personId, {
      key: `crime:${record.id}`,
      value: "bribe-offered",
      learnedAt: api.state.date,
      sourceId: record.id,
      access: "self",
    });
  api.emit({
    id: offerEventId(record.id),
    date: api.state.date,
    kind: BRIBE_OFFERED,
    personIds: [record.offererId],
    witnessIds: [record.officialId],
    placeId: official.placeId,
    facts: {
      bribeId: record.id,
      ...wantedFacts(ask.subjectId),
    },
    source: {
      tag: "SOURCED",
      asOf: api.state.date,
      citation: `A bribe offered to the player's seat (${record.id}); the player answers it.`,
    },
  });
}

/** The player took it: the money moves and both hold the crime. */
function takePendingBribe(api: CoreAPI, crimeId: string): void {
  const record = crimeRecord(api, crimeId);
  if (!record?.pending) return;
  const offerer = api.state.people.get(record.offererId);
  const taken: CrimeRecord = {
    ...record,
    // The offerer's own money may have gone since the offer was made.
    amountMinor: Math.min(record.amountMinor, offerer?.liquidMinor ?? 0),
    taken: true,
  };
  delete (taken as { pending?: true }).pending;
  if (taken.amountMinor <= api.parameter("zero")) return;
  // Why the player took it, kept as an official's take is: what the engine
  // weighs in this official taking this sum from this person (their money
  // pressure, the tie, their temperament) beside the player's own choice
  // (picked 1) and what the engine would have said. What it was for is the
  // record's subject.
  const official = api.state.people.get(record.officialId);
  if (official) {
    const take = decide(
      api,
      record.officialId,
      "take",
      takeValues(
        api,
        official,
        taken.amountMinor,
        closeness(api, record.offererId, record.officialId),
      ),
      record.subjectId,
      true,
    );
    Object.assign(taken, { reasons: { ...record.reasons, take: take.values } });
  }
  pay(api, taken);
  table(api, "crimes").put(taken as unknown as { id: string });
  partiesOf(api).add(taken.offererId).add(taken.officialId);
  for (const personId of [taken.offererId, taken.officialId])
    api.observe(personId, {
      key: `crime:${taken.id}`,
      value: "bribe-taken",
      learnedAt: api.state.date,
      sourceId: taken.id,
      access: "self",
    });
}

/**
 * A bribe turned down is a record (BRIBE_REFUSED), and the person who offered
 * it weighs pressing the official again (BRIBE_PRESSED) with the same chooser
 * and the same temperament that made the offer: what the favor is worth to
 * them against a year of their living costs, and how little they have to
 * lose with this official (one minus their tie). No roll decides it. Whoever
 * reads the second record (the director's scene, the official's journal)
 * learns of the pressure from it.
 */
function afterRefusal(
  api: CoreAPI,
  crime: CrimeRecord,
  tie: number,
  heardOf: number,
): void {
  const offerer = api.state.people.get(crime.offererId);
  const official = api.state.people.get(crime.officialId);
  if (!offerer?.alive || !official?.alive) return;
  const facts = {
    bribeId: crime.id,
    ...wantedFacts(crime.subjectId),
  };
  api.emit({
    id: `${BRIBE_REFUSED}:${crime.id}`,
    date: api.state.date,
    kind: BRIBE_REFUSED,
    personIds: [crime.offererId],
    witnessIds: [crime.officialId],
    placeId: official.placeId,
    facts,
    source: {
      tag: "SOURCED",
      asOf: api.state.date,
      citation: `A bribe turned down (${crime.id}).`,
    },
  });
  const values = {
    ...offerValues(api, offerer, crime.amountMinor, tie, heardOf),
    leverage:
      c(api, "corruptionLeanLeverageWeight") * (api.parameter("one") - tie),
  };
  const press = decide(
    api,
    crime.offererId,
    "offer",
    values,
    `${crime.id}:press`,
  );
  if (!press.yes) return;
  api.emit({
    id: `${BRIBE_PRESSED}:${crime.id}`,
    date: api.state.date,
    kind: BRIBE_PRESSED,
    personIds: [crime.offererId],
    witnessIds: [crime.officialId],
    placeId: official.placeId,
    facts,
    source: {
      tag: "SOURCED",
      asOf: api.state.date,
      citation: `The person who offered a bribe pressed the official after the refusal (${crime.id}); their reasons: ${JSON.stringify(press.values)}.`,
    },
  });
}

/**
 * The player, pressed again after turning a bribe down, said they would
 * report it (the scene's ending `said-you-would-report`): the press learns of
 * the offer from the person it was made to, and runs it as the exposure of
 * the person who made it, through the same scandal record the engine uses for
 * a taken bribe. Said once for the offer, however the scene is replayed.
 */
function reportPressedOffer(
  api: CoreAPI,
  facts: Readonly<Record<string, string>>,
): void {
  if (facts.ending !== "said-you-would-report") return;
  const crimeId = (facts.causeId ?? "").slice(`${BRIBE_PRESSED}:`.length);
  const crime = crimeRecord(api, crimeId);
  const offerer = crime && api.state.people.get(crime.offererId);
  if (!crime || !offerer?.alive) return;
  const reporterId = crime.officialId;
  api.emit({
    id: `${crime.id}:offer-reported:${reporterId}`,
    date: api.state.date,
    kind: SCANDAL_REPORTED,
    personIds: [crime.offererId],
    witnessIds: [reporterId],
    placeId: offerer.placeId,
    publicRecord: true,
    news: true,
    facts: { crimeId: crime.id, offererId: crime.offererId, attempt: "yes" },
    source: {
      tag: "SOURCED",
      citation:
        "An official told the press of a bribe they turned down and the person who pressed them after it.",
      asOf: api.state.date,
    },
  });
}

/** The player turned it down (handed it back, said they would report it): the offer is over. */
function refusePendingBribe(api: CoreAPI, crimeId: string): void {
  const record = crimeRecord(api, crimeId);
  if (!record?.pending) return;
  const refused: CrimeRecord = { ...record };
  delete (refused as { pending?: true }).pending;
  table(api, "crimes").put(refused as unknown as { id: string });
  afterRefusal(
    api,
    refused,
    closeness(api, refused.offererId, refused.officialId),
    refused.heardOf?.length ?? api.parameter("zero"),
  );
  for (const personId of [refused.offererId, refused.officialId])
    api.observe(personId, {
      key: `crime:${refused.id}`,
      value: "bribe-refused",
      learnedAt: api.state.date,
      sourceId: refused.id,
      access: "self",
    });
}

/** The offerer's own money to the official's own money, on the books. */
function pay(api: CoreAPI, record: CrimeRecord): void {
  const state = api.state as CoreState;
  const journal = state.cashJournal;
  const from = journal.residualAccountByOwner.get(record.offererId);
  const to = journal.residualAccountByOwner.get(record.officialId);
  if (!from || !to)
    throw new Error("A bribe requires both people's cash accounts.");
  const postings: CashJournalPosting[] = [
    {
      id: `${record.id}:from`,
      accountId: from,
      deltaMinor: -record.amountMinor,
    },
    { id: `${record.id}:to`, accountId: to, deltaMinor: record.amountMinor },
  ];
  let held = journalRecords.get(api.state);
  if (!held) journalRecords.set(api.state, (held = new Map()));
  held.set(record.id, {
    resolved: {
      kind: SOURCE_KIND,
      id: record.id,
      date: api.state.date,
      source: {
        tag: "ESTIMATED",
        citation: "A bribe offered and taken through the shared chooser.",
        asOf: api.state.date,
        estimatedFrom: "SG-P15-corruption-weights",
      },
      expectedPostings: postings,
      requiredRelatedRefs: [],
      relatedRecords: [],
    },
    marker: {},
  });
  api.postJournal({
    id: `journal:${api.state.date}:${journal.nextSequence}`,
    date: api.state.date,
    expectedSequence: journal.nextSequence,
    sourceRef: { kind: SOURCE_KIND, id: record.id },
    postings,
  });
}

/** One crime record by id. */
export function crimeRecord(api: CoreAPI, id: string): CrimeRecord | undefined {
  return table(api, "crimes").get(id) as unknown as CrimeRecord | undefined;
}

export function crimesKnownTo(api: CoreAPI, personId: PersonId): CrimeRecord[] {
  const known = api.state.knowledgeByPerson.get(personId);
  return [...(known?.values() ?? [])]
    .filter((fact) => fact.key.startsWith("crime:"))
    .map((fact) => table(api, "crimes").get(fact.key.slice("crime:".length)))
    .filter(Boolean) as unknown as CrimeRecord[];
}

export const corruptionModule: CoreModule = {
  id: CORRUPTION_MODULE_ID,
  state: {
    schemaVersion: 1,
    tables: {
      crimes: {
        indexes: {
          byOfferer: { fields: ["offererId"] },
          byOfficial: { fields: ["officialId"] },
        },
      },
      surfaced: { indexes: { byCrime: { fields: ["crimeId"] } } },
      reported: { indexes: { byOfficial: { fields: ["officialId"] } } },
      settled: { indexes: { byCrime: { fields: ["crimeId"] } } },
    },
  },
  journalSourceProviders: {
    [SOURCE_KIND]: (api, reference) =>
      journalRecords.get(api.state)?.get(reference.id) as never,
  },
  reasonProviders: {
    "corruption-circumstances": (api, actor, _offer, binding) => {
      const held = pending.get(api.state);
      if (!held) return undefined;
      return {
        value:
          binding.arguments?.yes === "true"
            ? Object.values(held.values).reduce(
                (a, b) => a + b,
                api.parameter("zero"),
              )
            : held.role === "tell"
              ? c(api, "corruptionQuietPull")
              : held.role === "take"
                ? c(api, "corruptionTakeHonestPull")
                : c(api, "corruptionHonestPull"),
        sourceIds: [actor.id],
      };
    },
  },
  // The player's answer in the bribe-offer scene settles the offer.
  eventKinds: ["scene.reply"],
  onEvent(api, event) {
    const facts = event.facts ?? {};
    if (facts.typeKey === "bribe-pressed" && facts.ending) {
      reportPressedOffer(api, facts);
      return;
    }
    if (facts.typeKey !== "bribe-offer" || !facts.ending) return;
    const crimeId = (facts.causeId ?? "").slice(`${BRIBE_OFFERED}:`.length);
    if (facts.ending === "took-it") takePendingBribe(api, crimeId);
    else if (facts.ending !== "left-there") refusePendingBribe(api, crimeId);
  },
  relationshipKinds: ["*"],
  // stopgapId: SG-P15-bribe-falling-out-rare
  onRelationshipChange(api, notice) {
    // Most ties have no crime behind them: skip them without a table read.
    const parties = partiesOf(api);
    if (!parties.has(notice.actorId) || !parties.has(notice.otherId)) return;
    // A party to a taken bribe whose tie to the other sours may tell someone.
    const level = notice.changes.find((row) => row.measure === "level");
    if (!level || level.measure !== "level" || level.after >= level.before)
      return;
    for (const [tellerId, otherId] of [
      [notice.actorId, notice.otherId],
      [notice.otherId, notice.actorId],
    ] as const) {
      const shared = (
        table(api, "crimes").query("byOfferer", [
          tellerId,
        ]) as unknown as CrimeRecord[]
      )
        .concat(
          table(api, "crimes").query("byOfficial", [
            tellerId,
          ]) as unknown as CrimeRecord[],
        )
        .filter(
          (row) =>
            row.taken &&
            (row.offererId === otherId || row.officialId === otherId) &&
            !(table(api, "surfaced").query("byCrime", [row.id]) as unknown[])
              .length,
        );
      for (const crime of shared) {
        const teller = api.state.people.get(tellerId);
        if (!teller?.alive) continue;
        const told = decide(
          api,
          tellerId,
          "tell",
          {
            soured:
              c(api, "corruptionTellWeight") * (level.before - level.after),
          },
          crime.id,
        );
        if (!told.yes) continue;
        // To the person they are closest to, other than the one they fell out with.
        let listener: PersonId | undefined;
        let best = -Infinity;
        for (const id of api.state.relationshipsByPerson.get(tellerId) ?? []) {
          const row = api.state.relationships.get(id)!;
          const other = row.actorId === tellerId ? row.otherId : row.actorId;
          if (other === otherId || !api.state.people.get(other)?.alive)
            continue;
          const level = currentCloseness(api.state, row);
          if (level > best) {
            best = level;
            listener = other;
          }
        }
        if (!listener) continue;
        const eventId = `${crime.id}:told:${tellerId}:${api.state.date}`;
        api.emit({
          id: eventId,
          date: api.state.date,
          kind: "crime.told",
          personIds: [listener],
          witnessIds: [tellerId],
          placeId: teller.placeId,
          facts: { [`crime:${crime.id}`]: "bribe-taken" },
          source: {
            tag: "SOURCED",
            citation:
              "A party to a recorded bribe told someone after falling out with the other.",
            asOf: api.state.date,
          },
        });
        table(api, "surfaced").put({
          id: eventId,
          crimeId: crime.id,
          tellerId,
          listenerId: listener,
          date: api.state.date,
          reasons: told.values,
        });
        reportToPress(api, crime, listener);
      }
    }
  },
};

/**
 * Whoever learns of a bribe decides whether to take it to the press: the
 * farther they are from the official, the less they hold back, and their
 * temperament leans one way or the other (the chooser's trait term). A report is public record, so the
 * local outlet carries it and readers and word of mouth spread it; nobody
 * holds the scandal against the official until it reaches them.
 */
function reportToPress(
  api: CoreAPI,
  crime: CrimeRecord,
  listenerId: PersonId,
): void {
  const listener = api.state.people.get(listenerId);
  const official = api.state.people.get(crime.officialId);
  if (!listener?.alive || !official) return;
  const reported = decide(
    api,
    listenerId,
    "tell",
    {
      distance:
        c(api, "corruptionReportWeight") *
        (api.parameter("one") -
          closenessBetween(
            api.state as CoreState,
            listenerId,
            crime.officialId,
          )),
    },
    `${crime.id}:report`,
  );
  if (!reported.yes) return;
  const id = `${crime.id}:reported:${listenerId}:${api.state.date}`;
  api.emit({
    id,
    date: api.state.date,
    kind: SCANDAL_REPORTED,
    personIds: [crime.officialId],
    witnessIds: [listenerId],
    placeId: official.placeId,
    publicRecord: true,
    news: true,
    facts: { crimeId: crime.id, officialId: crime.officialId },
    source: {
      tag: "SOURCED",
      citation: "Someone who learned of a recorded bribe took it to the press.",
      asOf: api.state.date,
    },
  });
  table(api, "reported").put({
    id,
    crimeId: crime.id,
    officialId: crime.officialId,
    reporterId: listenerId,
    date: api.state.date,
    reasons: reported.values,
  });
}

/**
 * What the bribes an official took on one decision pull them toward: each
 * taken bribe's amount against a month of the official's living costs,
 * sliding toward the offerer's side and never past the weight. Zero where
 * none was taken. (The offerers are those who lose money on it, so the pull
 * is against the subject.)
 */
export function bribePull(
  api: CoreAPI,
  officialId: PersonId,
  subjectId: string,
): number {
  if (!api.state.modules.has(CORRUPTION_MODULE_ID)) return 0;
  const official = api.state.people.get(officialId);
  if (!official) return 0;
  const taken = (
    table(api, "crimes").query("byOfficial", [
      officialId,
    ]) as unknown as CrimeRecord[]
  )
    .filter((row) => row.taken && row.subjectId === subjectId)
    .reduce((sum, row) => sum + row.amountMinor, 0);
  if (!taken) return 0;
  const month = official.livingCostDailyMinor * c(api, "daysPerMonth");
  return -c(api, "bribeVoteWeight") * (taken / (taken + month));
}

/**
 * A bribe taken on a bill is settled when the bill is voted. The payers are
 * those who lose money on it, so the favor is a "no"; an official who took
 * the money and voted "yes" cheated the payer, who loses closeness to them in
 * proportion to what the bribe was worth against the payer's own living costs.
 * That souring is the real route by which a taken bribe surfaces (the tie
 * handler below decides whether the payer tells someone). A bribe delivered
 * keeps the tie as it was. Each bribe is settled once.
 */
export function settleBribes(
  api: CoreAPI,
  billId: string,
  voteOf: (officialId: PersonId) => "yes" | "no" | "abstain" | undefined,
): void {
  if (!api.state.modules.has(CORRUPTION_MODULE_ID)) return;
  const taken = (
    table(api, "crimes").rows() as unknown as CrimeRecord[]
  ).filter((row) => row.taken && row.subjectId === billId);
  for (const crime of taken) {
    const vote = voteOf(crime.officialId);
    if (vote === undefined) continue;
    settleBribe(api, crime, billId, vote !== "yes", vote);
  }
}

/**
 * One taken bribe is settled once the official has acted on what it bought:
 * delivered, the tie stands; not delivered, the payer loses closeness to the
 * official (settleBribes above, and the contract awards, whose payer's firm
 * either won the member's vote or did not).
 */
export function settleBribe(
  api: CoreAPI,
  crime: CrimeRecord,
  subjectId: string,
  delivered: boolean,
  vote: string,
): void {
  const id = `settled:${crime.id}`;
  if (table(api, "settled").get(id)) return;
  table(api, "settled").put({
    id,
    crimeId: crime.id,
    billId: subjectId,
    date: api.state.date,
    vote,
    delivered,
  });
  const payer = api.state.people.get(crime.offererId);
  if (delivered || !payer?.alive || !api.state.people.get(crime.officialId))
    return;
  const hours =
    c(api, "bribeBreachHoursPerDayOfCost") *
    (crime.amountMinor / Math.max(payer.livingCostDailyMinor, 1));
  api.relationship(
    crime.offererId,
    crime.officialId,
    "contact",
    -hours,
    undefined,
    {
      cause: "bribe-unrewarded",
      sourceId: crime.id,
      // The vote that broke the deal, read from the record: not a meeting.
      apart: true,
    },
  );
}

/** The scandal stories reported about an official by the date (each a news story id). */
export function scandalsOf(
  api: CoreAPI,
  officialId: PersonId,
  date: string,
): readonly string[] {
  if (!api.state.modules.has(CORRUPTION_MODULE_ID)) return [];
  return (
    table(api, "reported").query("byOfficial", [officialId]) as unknown as {
      id: string;
      date: string;
    }[]
  )
    .filter((row) => row.date <= date)
    .map((row) => row.id);
}
