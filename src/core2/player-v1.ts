/** Process-local controlled clock. Client IDs select saved offers, never amounts or motives. */
import { addDays, makeIsoDate, daysBetweenText } from "./kernel/dates";
import { advanceDate, duePeople } from "./calendar";
import type { DuePerson } from "./calendar";
import { chooseAct } from "./choice";
import { actHours, actLengthParameters } from "./day-hours";
import { compactOriginalAnswer } from "./compact-choice";
import { FinanceReadGuard } from "./budgets-treasury";
import {
  activate,
  availableActs,
  projectWorkNeeds,
  refreshNeeds,
  runDay,
} from "./life";
import { parameter } from "./parameters";
import { assertFactoryCoreV1, coreAPI, resolveOperation } from "./state";
import {
  WORK_MODULE,
  commitWorkChoice,
  notifyWorkChoice,
  prepareWorkChoice,
  recordDiscretionaryActivity,
  runWorkDay,
  verifyWorkChoiceV1,
} from "./modules/work";
import type { PreparedWorkChoice } from "./modules/work";
import {
  registerControlledPersonV1,
  retireControlledPersonV1,
  snapshotExplicitControlV1,
  prepareControlledActTraceV1,
} from "./player-control-state-v1";
import type { ControlTokenV1 } from "./player-control-state-v1";
import { workSpansOnDateV1 } from "./work-spans-v1";
import type { WorkMomentV1, WorkSpanOwnerV1 } from "./work-spans-v1";
import {
  acknowledgeModuleStopsV1,
  bindModuleStopClockV1,
  comparePlayerMomentsV1,
  earliestModuleStopsV1,
  playerClockStartV1,
} from "./player-stops-v1";
import type { ModuleStopV1 } from "./player-stops-v1";
import type { ActOffer, CoreAPI, CoreState, DecisionResult } from "./types";

const version = "core2-part1b-v1" as const;
export type PlayerMomentV1 = WorkMomentV1;
/**
 * What stops the controlled person's clock: a module's stop (a director
 * scene, a held deadline, a meeting). A work shift never does (owner, Oct 26:
 * "Shifts are for the simulation... The player should not be clicking
 * through that."); the character attends on its own choice.
 */
export interface PlayerStopV1 {
  readonly version: typeof version;
  readonly at: PlayerMomentV1;
  readonly modules: readonly ModuleStopV1[];
}
export interface PlayerOfferV1 {
  readonly offerId: string;
  readonly actionId: string;
  readonly targetId: string;
  readonly durationMinutes: number;
  readonly availableHours: number;
  readonly durationEvidence: Readonly<{
    basis: "work-slot" | "action-definition";
    spans?: WorkSpanOwnerV1["spans"];
    effortParameter?: string;
  }>;
  readonly score: NonNullable<DecisionResult["scores"]>[number];
}
export type PlayerPacketV1 = Readonly<
  {
    version: typeof version;
    controlledPersonId: string;
    at: PlayerMomentV1;
    simulatedDays: number;
    decisions: number;
    acts: number;
  } & (
    | { kind: "complete" }
    | { kind: "stop"; pauseId: string; stop: PlayerStopV1 }
    | {
        kind: "choice";
        pauseId: string;
        choiceKind: "committed" | "discretionary";
        offers: readonly PlayerOfferV1[];
        decision: DecisionResult;
      }
  )
>;
type Choice = {
  kind: "choice";
  packet: Extract<PlayerPacketV1, { kind: "choice" }>;
  offers: readonly ActOffer[];
  decision: DecisionResult;
  verify: () => void;
  work?: PreparedWorkChoice;
  owner?: WorkSpanOwnerV1;
};
type Stop = { kind: "stop"; packet: Extract<PlayerPacketV1, { kind: "stop" }> };
type WorkIntent = {
  prepared: PreparedWorkChoice;
  owner: WorkSpanOwnerV1;
  decision: DecisionResult;
  end: PlayerMomentV1;
  evidence: ReturnType<typeof prepareControlledActTraceV1>;
};
type ActIntent = {
  offer: ActOffer;
  decision: DecisionResult;
  end: PlayerMomentV1;
  verify: () => void;
  evidence: ReturnType<typeof prepareControlledActTraceV1>;
};
type Day = {
  date: string;
  due: readonly DuePerson[];
  owners: readonly WorkSpanOwnerV1[];
  preparedIds: Set<string>;
  work: WorkIntent[];
  discretionaryOffered: boolean;
  action?: ActIntent;
};
type Session = {
  personId: string;
  token: ControlTokenV1;
  api: CoreAPI;
  clock: ReturnType<typeof bindModuleStopClockV1>;
  at: PlayerMomentV1;
  target: PlayerMomentV1;
  /** The player is out on an act of their own until here: their character starts nothing else. */
  busyThrough?: PlayerMomentV1;
  serial: number;
  simulatedDays: number;
  decisions: number;
  acts: number;
  day?: Day;
  pending?: Choice | Stop;
  busy: boolean;
  fault?: unknown;
};
const sessions = new WeakMap<CoreState, Session>();
const compare = comparePlayerMomentsV1;
function frozen<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) frozen(child);
    Object.freeze(value);
  }
  return value;
}
function detached<T>(value: T): T {
  return frozen(structuredClone(value));
}
function moment(core: CoreState, raw: PlayerMomentV1): PlayerMomentV1 {
  const r = new FinanceReadGuard(),
    date = makeIsoDate(r.field(raw, "date")),
    minuteOfDay = r.field(raw, "minuteOfDay");
  const limit = dayMinutes(core);
  if (!Number.isFinite(minuteOfDay) || minuteOfDay < 0 || minuteOfDay >= limit)
    throw new Error("Invalid exact player minute.");
  r.verify();
  return Object.freeze({ date, minuteOfDay });
}
function dayMinutes(core: CoreState): number {
  const result =
    parameter("hoursPerDay", core.data.parameters) *
    parameter("minutesPerHour", core.data.parameters);
  if (!(result > 0) || !Number.isFinite(result))
    throw new Error("Invalid civil day units.");
  return result;
}
function nextDay(date: string): string {
  return addDays(makeIsoDate(date), 1);
}
function endOf(
  core: CoreState,
  date: string,
  minuteOfDay: number,
): PlayerMomentV1 {
  return Object.freeze(
    minuteOfDay === dayMinutes(core)
      ? { date: nextDay(date), minuteOfDay: 0 }
      : { date, minuteOfDay },
  );
}
function base(s: Session) {
  return {
    version,
    controlledPersonId: s.personId,
    at: s.at,
    simulatedDays: s.simulatedDays,
    decisions: s.decisions,
    acts: s.acts,
  };
}
function assertSession(core: CoreState, s: Session): void {
  if (s.fault !== undefined)
    throw new Error(
      "Player clock faulted after a committed step; automatic replay is prohibited.",
    );
  if (snapshotExplicitControlV1(core).personId !== s.personId)
    throw new Error("Player control changed outside its clock.");
  if (s.day && core.date !== s.day.date)
    throw new Error("Player core date changed outside its clock.");
  if (!core.people.get(s.personId)?.alive)
    throw new Error(
      "Controlled person is no longer alive; unresolved intentions remain unposted.",
    );
}
function locked<T>(core: CoreState, s: Session, operation: () => T): T {
  if (s.busy) throw new Error("Player clock cannot reenter.");
  assertSession(core, s);
  s.busy = true;
  try {
    return operation();
  } finally {
    s.busy = false;
  }
}
function earliest(
  core: CoreState,
  personId: string,
  from: PlayerMomentV1,
  through: PlayerMomentV1,
): PlayerStopV1 | null {
  const modules = earliestModuleStopsV1(core, {
    controlledPersonId: personId,
    from,
    through,
  });
  const at = modules[0]?.at;
  if (!at) return null;
  return Object.freeze({
    version,
    at,
    modules: Object.freeze(modules.filter((row) => compare(row.at, at) === 0)),
  });
}
/** Pure query; cold clocks begin at the next unprocessed civil day, midnight. */
function earliestPlayerStopV1Impl(
  core: CoreState,
  input: Readonly<{ controlledPersonId: string; through: PlayerMomentV1 }>,
): PlayerStopV1 | null {
  assertFactoryCoreV1(core);
  const r = new FinanceReadGuard(),
    personId = r.field(input, "controlledPersonId"),
    through = moment(core, r.field(input, "through")),
    s = sessions.get(core);
  if (
    typeof personId !== "string" ||
    !core.people.get(personId)?.alive ||
    (s && s.personId !== personId)
  )
    throw new Error("Invalid controlled person.");
  const from = s?.at ?? playerClockStartV1(core);
  if (compare(through, from) < 0)
    throw new Error("Player query cannot move backward.");
  if (s) {
    if (s.busy) throw new Error("Player clock cannot reenter.");
    assertSession(core, s);
  }
  const identity = snapshotExplicitControlV1(core),
    result = earliest(core, personId, from, through);
  r.verify();
  identity.verify();
  if (sessions.get(core) !== s)
    throw new Error("Player session changed during query.");
  return result;
}
function openDay(core: CoreState, s: Session): Day {
  const date = s.at.date,
    due = duePeople(core, date).filter((row) => row.personId !== s.personId);
  advanceDate(core, date);
  const owners = core.data.work
    ? workSpansOnDateV1(s.api, { controlledPersonId: s.personId, date }).owners
    : [];
  const day: Day = {
    date,
    due,
    owners,
    preparedIds: new Set(),
    work: [],
    discretionaryOffered: false,
  };
  s.day = day;
  return day;
}
function publishChoice(
  core: CoreState,
  s: Session,
  offers: readonly ActOffer[],
  original: DecisionResult,
  verify: () => void,
  work?: PreparedWorkChoice,
  owner?: WorkSpanOwnerV1,
): PlayerPacketV1 {
  if (
    !offers.length ||
    !original.scores ||
    original.scores.length !== offers.length
  )
    throw new Error("Controlled choice requires its original full score pass.");
  const reads = new FinanceReadGuard();
  const durationKeys = offers.map((offer) => {
    const definition = reads.field(offer, "definition");
    const key = reads.field(definition, "effortParameter");
    if (
      !work &&
      reads.field(offer, "effortHours") !==
        actHours(
          s.api,
          core.people.get(s.personId),
          definition,
          reads.field(offer, "targetId"),
        )
    )
      throw new Error(
        "Controlled duration no longer matches the person's own act length.",
      );
    return key;
  });
  reads.verify();
  const pauseId = `player:${s.personId}:${++s.serial}`,
    m = parameter("minutesPerHour", core.data.parameters);
  const packet = detached({
    ...base(s),
    kind: "choice" as const,
    pauseId,
    choiceKind: work ? ("committed" as const) : ("discretionary" as const),
    decision: original,
    offers: offers.map((offer, index) => ({
      offerId: `${pauseId}:${index}`,
      actionId: offer.definition.id,
      targetId: offer.targetId,
      durationMinutes: offer.effortHours! * m,
      availableHours: offer.availableHours,
      durationEvidence:
        work &&
        offer.definition.effect === core.data.work!.attendanceAction.effect
          ? { basis: "work-slot" as const, spans: owner!.spans }
          : {
              basis: "action-definition" as const,
              effortParameter: durationKeys[index]!,
            },
      score: original.scores![index]!,
    })),
  });
  // Capture only this controlled choice's original graph, never a world/history scan.
  const capture = (value: unknown, seen = new Set<object>()): void => {
    if (!value || typeof value !== "object") return;
    if (seen.has(value)) return;
    seen.add(value);
    for (const key of reads.keys(value))
      capture(reads.field(value as Record<PropertyKey, unknown>, key), seen);
  };
  capture(offers);
  capture(original);
  const parameters = reads.field(reads.field(core, "data"), "parameters");
  for (const key of new Set([
    "hoursPerDay",
    "minutesPerHour",
    ...durationKeys.flatMap((key) => actLengthParameters(key)),
  ]))
    reads.field(reads.field(parameters, key), "value");
  const control = snapshotExplicitControlV1(core);
  const preflight = () => {
    reads.verify();
    control.verify();
    verify();
  };
  preflight();
  s.pending = {
    kind: "choice",
    packet,
    offers,
    decision: original,
    verify: preflight,
    work,
    owner,
  };
  return packet;
}
/**
 * The minute of the day a character first does something of their own: a visit, an interview or a
 * stop at someone's office needs the other person up and at it, so nothing is done overnight.
 */
// stopgapId: SG-PLAY-own-time-start
const ownTimeStart = (core: CoreState) =>
  parameter("playerOwnTimeStartMinute", core.data.parameters);
function readyChoice(
  core: CoreState,
  s: Session,
  day: Day,
): PlayerPacketV1 | undefined {
  for (const owner of day.owners) {
    if (!owner.spans.length || day.preparedIds.has(owner.commitment.id))
      continue;
    const first = Math.min(...owner.spans.map((span) => span.startMinute));
    if (s.at.date !== day.date || s.at.minuteOfDay < first) continue;
    const actual = core.work.commitments.get(owner.commitment.id);
    if (!actual) throw new Error("Controlled work commitment disappeared.");
    const prepared = prepareWorkChoice(s.api, actual, (actor, ids) => {
      if (ids) return projectWorkNeeds(core, s.api, actor, ids);
      refreshNeeds(core, s.api, actor);
      return undefined;
    });
    if (!prepared)
      throw new Error(
        "Controlled scheduled work no longer has its owning choice.",
      );
    const decision = chooseAct(
      core,
      s.personId,
      prepared.offers,
      prepared.context,
      false,
      false,
    );
    s.decisions++;
    return publishChoice(
      core,
      s,
      prepared.offers,
      decision,
      () => verifyWorkChoiceV1(s.api, prepared),
      prepared,
      owner,
    );
  }
  if (
    day.discretionaryOffered ||
    day.work.length ||
    day.preparedIds.size < day.owners.filter((o) => o.spans.length).length ||
    s.at.date !== day.date ||
    s.at.minuteOfDay < ownTimeStart(core) ||
    (s.busyThrough && compare(s.at, s.busyThrough) < 0)
  )
    return;
  const actor = core.people.get(s.personId)!;
  refreshNeeds(core, s.api, actor);
  const limit = endOf(core, day.date, dayMinutes(core)),
    next = earliest(core, s.personId, s.at, limit);
  const remaining =
    next && next.at.date === day.date
      ? next.at.minuteOfDay - s.at.minuteOfDay
      : dayMinutes(core) - s.at.minuteOfDay;
  const m = parameter("minutesPerHour", core.data.parameters),
    offers = availableActs(core, s.personId).filter(
      (offer) =>
        offer.effortHours !== undefined &&
        offer.effortHours >= 0 &&
        offer.effortHours * m <= remaining,
    );
  if (!offers.length) {
    // A stop still ahead today cut the time short: what didn't fit before it may fit after.
    if (next?.at.date !== day.date) day.discretionaryOffered = true;
    return;
  }
  const decision = chooseAct(core, s.personId, offers, undefined, false, false);
  s.decisions++;
  const actual = core.people.get(s.personId),
    date = core.date;
  const packet = publishChoice(core, s, offers, decision, () => {
    if (core.people.get(s.personId) !== actual || core.date !== date)
      throw new Error("Discretionary actor changed while awaiting its answer.");
  });
  day.discretionaryOffered = true;
  return packet;
}
function finishIntents(core: CoreState, s: Session, day: Day): void {
  for (const intent of [...day.work])
    if (compare(intent.end, s.at) <= 0) {
      verifyWorkChoiceV1(s.api, intent.prepared);
      intent.evidence.verify();
      try {
        commitWorkChoice(s.api, intent.prepared, intent.decision);
        s.acts++;
        notifyWorkChoice(s.api, intent.prepared);
      } catch (error) {
        s.fault = error;
        throw error;
      }
      day.work.splice(day.work.indexOf(intent), 1);
    }
  const intent = day.action;
  if (intent && compare(intent.end, s.at) <= 0) {
    intent.verify();
    intent.evidence.verify();
    const effect = resolveOperation(
      core,
      "effectHandlers",
      intent.offer.definition.effect,
    );
    if (!effect) throw new Error("Controlled effect operation disappeared.");
    try {
      if (intent.offer.definition.stopgapId)
        s.api.stopgap(intent.offer.definition.stopgapId);
      const days = daysBetweenText(
        core.people.get(s.personId)!.lastActDate,
        core.date,
      );
      const result = effect(
        s.api,
        s.personId,
        intent.offer,
        core.date,
        days,
        intent.decision,
      );
      if (!result?.recordedActId)
        s.api.recordAct(s.personId, intent.offer, core.date, intent.decision);
      if (!result?.recordedActivity)
        recordDiscretionaryActivity(s.api, s.personId, intent.offer);
      if (!result?.recordedLastActDate)
        s.api.updatePerson(s.personId, { lastActDate: core.date });
      s.acts++;
      day.action = undefined;
    } catch (error) {
      s.fault = error;
      throw error;
    }
  }
}
/**
 * One day for a world whose controlled person acts only on the player's answers (life.ts runDay): no
 * module may choose for that person, whose needs and shifts belong to the clock's continuation; everyone
 * else's day runs as in any day. The player's clock closes each day through it, and the opening's
 * warm-up (src/core2/player-warm-up.ts) runs the days before the start through it, so the played person
 * does nothing in them.
 */
export function runControlledDay(
  core: CoreState,
  api: CoreAPI,
  personId: string,
  due: readonly DuePerson[],
): { decisions: number; acts: number } {
  const decide = (
    actorId: string,
    offers: readonly ActOffer[],
    context?: Parameters<typeof chooseAct>[3],
  ) => {
    if (actorId === personId)
      throw new Error("A module attempted an autonomous controlled choice.");
    return chooseAct(core, actorId, offers, context, false, false);
  };
  const refresh = (
    actor: Parameters<typeof refreshNeeds>[2],
    ids?: readonly string[],
  ) => {
    // A module may read a projection of the controlled person's needs but
    // never refresh them.
    if (actor.id === personId)
      return ids ? projectWorkNeeds(core, api, actor, ids) : undefined;
    if (ids) return projectWorkNeeds(core, api, actor, ids);
    refreshNeeds(core, api, actor);
    return undefined;
  };
  return runDay(core, api, due, {
    decide,
    refresh,
    activate: (row) => (activate(core, row.personId, row.days) ? 1 : 0),
    // The controlled person's own shifts are the clock's; everyone else's
    // run as in any day.
    ownDay: new Map([
      [WORK_MODULE.id, () => runWorkDay(api, decide, refresh, personId)],
    ]),
  });
}
function closeDay(core: CoreState, s: Session, day: Day): void {
  if (day.work.length || day.action)
    throw new Error("Cannot close a day with unfinished controlled acts.");
  try {
    // The one day loop (life.ts runDay): no module may choose for the
    // controlled person, whose needs belong to the clock's continuation.
    const counted = runControlledDay(core, s.api, s.personId, day.due);
    s.decisions += counted.decisions;
    s.acts += counted.acts;
    s.simulatedDays++;
    s.day = undefined;
  } catch (error) {
    s.fault = error;
    throw error;
  }
}
function drive(core: CoreState, s: Session): PlayerPacketV1 {
  while (true) {
    assertSession(core, s);
    if (s.pending) return s.pending.packet;
    if (!s.day && compare(s.at, s.target) >= 0)
      return Object.freeze({ ...base(s), kind: "complete" });
    const day = s.day ?? openDay(core, s);
    finishIntents(core, s, day);
    const stop = earliest(core, s.personId, s.at, s.target);
    if (stop && compare(stop.at, s.at) === 0) {
      const packet = Object.freeze({
        ...base(s),
        kind: "stop" as const,
        pauseId: `player:${s.personId}:${++s.serial}`,
        stop,
      });
      s.pending = { kind: "stop", packet };
      return packet;
    }
    if (compare(s.at, endOf(core, day.date, dayMinutes(core))) === 0) {
      closeDay(core, s, day);
      // The person died in the day just closed: their life ends there, with that
      // whole day lived, and nobody's clock runs past it.
      if (!core.people.get(s.personId)?.alive)
        return Object.freeze({ ...base(s), kind: "complete" });
      continue;
    }
    if (compare(s.at, s.target) >= 0)
      return Object.freeze({ ...base(s), kind: "complete" });
    const choice = readyChoice(core, s, day);
    if (choice) return choice;
    let next = s.target;
    // A shift's start is a moment the clock reaches, so the character
    // answers its own work choice there, but never a stop (owner, Oct 26).
    const shiftStarts = day.owners
      .filter(
        (owner) =>
          owner.spans.length && !day.preparedIds.has(owner.commitment.id),
      )
      .map((owner) =>
        endOf(
          core,
          day.date,
          Math.min(...owner.spans.map((span) => span.startMinute)),
        ),
      )
      .filter((at) => compare(at, s.at) > 0);
    const starts = endOf(core, day.date, ownTimeStart(core));
    const ownTime =
      !day.discretionaryOffered && compare(starts, s.at) > 0
        ? starts
        : undefined;
    const candidates = [
      endOf(core, day.date, dayMinutes(core)),
      stop?.at,
      ...shiftStarts,
      ownTime,
      ...day.work.map((row) => row.end),
      day.action?.end,
    ].filter((at): at is PlayerMomentV1 => at !== undefined);
    for (const at of candidates) if (compare(at, next) < 0) next = at;
    if (compare(next, s.at) <= 0)
      throw new Error("Player clock has no advancing frontier.");
    for (const work of day.work) {
      verifyWorkChoiceV1(s.api, work.prepared);
      work.evidence.verify();
    }
    if (day.action) {
      day.action.verify();
      day.action.evidence.verify();
    }
    s.clock.setFrontier(next);
    s.at = next;
  }
}
/** Opening date is already processed. The first controlled day starts at next midnight. */
function advancePlayerV1Impl(
  core: CoreState,
  input: Readonly<{
    controlledPersonId: string;
    through: PlayerMomentV1;
    /** The hours up to `through` go to something the player is doing, so nothing else is begun in them. */
    playerBusy?: boolean;
  }>,
): PlayerPacketV1 {
  assertFactoryCoreV1(core);
  const r = new FinanceReadGuard(),
    personId = r.field(input, "controlledPersonId"),
    through = moment(core, r.field(input, "through")),
    playerBusy = r.field(input, "playerBusy") === true;
  let s = sessions.get(core);
  if (s && s.personId !== personId)
    throw new Error("Retire the player clock before changing person.");
  const from = s?.at ?? playerClockStartV1(core);
  if (compare(through, from) < 0)
    throw new Error("Player advance cannot move backward.");
  r.verify();
  if (!s) {
    const clock = bindModuleStopClockV1(core, {
      controlledPersonId: personId,
      at: from,
    });
    let token: ControlTokenV1;
    try {
      token = registerControlledPersonV1(core, personId);
    } catch (error) {
      clock.retire();
      throw error;
    }
    s = {
      personId,
      token,
      clock,
      api: coreAPI(core),
      at: from,
      target: through,
      serial: 0,
      simulatedDays: 0,
      decisions: 0,
      acts: 0,
      busy: false,
    };
    sessions.set(core, s);
  }
  const session = s;
  return locked(core, session, () => {
    if (session.pending) return session.pending.packet;
    session.target = through;
    session.busyThrough = playerBusy ? through : undefined;
    // An errand the character had begun is broken off, with nothing of it done, and what still fits
    // is offered once the player is back. One the player picked is kept.
    const begun = session.day?.action;
    if (
      playerBusy &&
      begun &&
      !begun.decision.controlledChoice &&
      compare(begun.end, session.at) > 0
    ) {
      session.day!.action = undefined;
      session.day!.discretionaryOffered = false;
    }
    return drive(core, session);
  });
}
function resumePlayerV1Impl(
  core: CoreState,
  input: Readonly<
    | { kind: "choice"; pauseId: string; offerId: string }
    /** Let the character make its own choice; the act is saved as theirs, not the player's. */
    | { kind: "own-choice"; pauseId: string }
    | { kind: "stop"; pauseId: string }
  >,
): PlayerPacketV1 {
  assertFactoryCoreV1(core);
  const s = sessions.get(core);
  if (!s) throw new Error("Player clock has no outstanding pause.");
  return locked(core, s, () => {
    const r = new FinanceReadGuard(),
      kind = r.field(input, "kind"),
      pauseId = r.field(input, "pauseId"),
      pending = s.pending;
    const own = kind === "own-choice";
    if (
      !pending ||
      pauseId !== pending.packet.pauseId ||
      (own ? pending.kind !== "choice" : kind !== pending.kind)
    )
      throw new Error("Player answer is foreign, stale or unavailable.");
    if (pending.kind === "stop") {
      r.verify();
      const actual = earliestModuleStopsV1(core, {
        controlledPersonId: s.personId,
        from: s.at,
        through: s.at,
      });
      // Owners can release held stops; clients cannot waive remaining ones. The packet
      // then names only what still holds the clock, never a row already done, and any added since.
      if (actual.some((row) => row.hold)) {
        // Compared by record, not by count: finishing one can add another at this same minute.
        const named = pending.packet.stop.modules;
        if (
          actual.length === named.length &&
          actual.every(
            (row, index) =>
              row.moduleId === named[index]!.moduleId &&
              row.recordId === named[index]!.recordId,
          )
        )
          return pending.packet;
        const packet = Object.freeze({
          ...pending.packet,
          stop: Object.freeze({
            ...pending.packet.stop,
            modules: Object.freeze([...actual]),
          }),
        });
        s.pending = { kind: "stop", packet };
        return packet;
      }
      acknowledgeModuleStopsV1(core, actual);
      s.pending = undefined;
      return drive(core, s);
    }
    const ownIndex = own
        ? pending.offers.findIndex(
            (offer) =>
              offer.definition.id ===
                pending.decision.selected?.definition.id &&
              offer.targetId === pending.decision.selected?.targetId,
          )
        : -1,
      offerId = own
        ? pending.packet.offers[ownIndex]?.offerId
        : r.field(input as { offerId: string }, "offerId"),
      index = pending.packet.offers.findIndex(
        (offer) => offer.offerId === offerId,
      );
    if (index < 0)
      throw new Error(
        own
          ? "The character made no choice of its own here."
          : "Player answer selects an unavailable offer.",
      );
    r.verify();
    pending.verify();
    const offer = pending.offers[index]!,
      score = pending.decision.scores![index]!,
      decision: DecisionResult = own
        ? {
            ...pending.decision,
            selected: offer,
            selectedReasons: score.reasons,
            selectedReasonTerms: score.reasonTerms,
            compactChoice: compactOriginalAnswer(
              pending.decision,
              pending.offers,
              index,
            ),
          }
        : {
            ...pending.decision,
            controlledChoice: { pauseId, offerId: offerId! },
            selected: offer,
            selectedReasons: score.reasons,
            selectedReasonTerms: score.reasonTerms,
            reasonKey: `controlled:${offer.definition.id}:${offer.targetId}`,
            compactChoice: compactOriginalAnswer(
              pending.decision,
              pending.offers,
              index,
            ),
          };
    const evidence = prepareControlledActTraceV1(
        core,
        s.personId,
        offer,
        core.date,
        decision,
      ),
      day = s.day!;
    evidence.verify();
    pending.verify();
    if (pending.work && pending.owner) {
      const end = endOf(
        core,
        day.date,
        Math.max(...pending.owner.spans.map((span) => span.endMinute)),
      );
      day.preparedIds.add(pending.work.commitmentId);
      day.work.push({
        prepared: pending.work,
        owner: pending.owner,
        decision,
        end,
        evidence,
      });
    } else {
      const end = endOf(
        core,
        day.date,
        s.at.minuteOfDay +
          offer.effortHours! *
            parameter("minutesPerHour", core.data.parameters),
      );
      day.action = { offer, decision, end, verify: pending.verify, evidence };
    }
    s.pending = undefined;
    return drive(core, s);
  });
}
/** Retirement is restricted to a completed civil-day boundary, with no pending intention. */
function retirePlayerV1Impl(core: CoreState): void {
  assertFactoryCoreV1(core);
  const s = sessions.get(core);
  if (!s) throw new Error("No player clock to retire.");
  // A controlled person who has died has no day left to finish: their clock is
  // released as it stands (their unresolved intentions stay unposted) so the
  // player can carry on as someone connected to them.
  if (!core.people.get(s.personId)?.alive) {
    if (s.busy) throw new Error("Player clock cannot reenter.");
    s.clock.retire();
    retireControlledPersonV1(core, s.token);
    sessions.delete(core);
    return;
  }
  locked(core, s, () => {
    if (s.pending || s.day || s.at.minuteOfDay !== 0)
      throw new Error("Finish the controlled day before retiring its clock.");
    s.clock.retire();
    retireControlledPersonV1(core, s.token);
    sessions.delete(core);
  });
}

const entries = new WeakSet<CoreState>();
const entryHas = WeakSet.prototype.has,
  entryAdd = WeakSet.prototype.add,
  entryDelete = WeakSet.prototype.delete;
function entered<T>(core: CoreState, run: () => T): T {
  assertFactoryCoreV1(core);
  if (entryHas.call(entries, core))
    throw new Error("Player clock cannot reenter.");
  entryAdd.call(entries, core);
  try {
    return run();
  } finally {
    entryDelete.call(entries, core);
  }
}
export function earliestPlayerStopV1(
  core: CoreState,
  input: Parameters<typeof earliestPlayerStopV1Impl>[1],
): ReturnType<typeof earliestPlayerStopV1Impl> {
  return entered(core, () => earliestPlayerStopV1Impl(core, input));
}
export function advancePlayerV1(
  core: CoreState,
  input: Parameters<typeof advancePlayerV1Impl>[1],
): PlayerPacketV1 {
  return entered(core, () => advancePlayerV1Impl(core, input));
}
export function resumePlayerV1(
  core: CoreState,
  input: Parameters<typeof resumePlayerV1Impl>[1],
): PlayerPacketV1 {
  return entered(core, () => resumePlayerV1Impl(core, input));
}
export function retirePlayerV1(core: CoreState): void {
  entered(core, () => retirePlayerV1Impl(core));
}

/**
 * No player clock, or one at rest: a whole day done and nothing waiting on
 * the player. A world snapshot is taken only then; the loaded world starts a
 * fresh clock from the same moment on the player's next advance.
 */
export function playerClockAtRestV1(core: CoreState): boolean {
  const s = sessions.get(core);
  return !s || (!s.pending && !s.day && !s.busy && s.at.minuteOfDay === 0);
}
