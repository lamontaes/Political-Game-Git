/**
 * Dev mode forces the legislature's scenes through the legislature's own writers (pool item
 * dev-force-every-scene-through-its-writer; owner, Nov 15: "a part of the dev mode should be able to
 * trace and force every scene to play"). Each recipe writes the cause record the way the engine
 * writes it in play, then runs the next day, and the director stages the scene from that record id
 * through its own scheduling:
 *  - `carry`: someone the player knows asks them to carry a bill (`askToCarry`, carry-asked);
 *  - `held`: the player's own bill, which its committee's chair holds unheard (`draftBill`,
 *    `castChairHearing`, the committee stage: bill-held-in-committee);
 *  - `presented`: a colleague's bill passes and reaches the player's desk as the executive
 *    (`draftBill`, the members' votes, `holdEveryChamber`: bill-presented);
 *  - `introduced`: the player introduces a bill (`draftBill`: office.introduced);
 *  - `count`: a colleague's bill goes to the floor one vote short, and the sponsor's count the
 *    evening before asks the player (`scheduleVote`, the members' votes, `askBeforeTheRoll`:
 *    vote-ahead);
 *  - `sought`: the player's own bill goes to the floor one vote short, and the player's count the
 *    evening before asks a colleague whose vote it needs (`scheduleVote`, the members' votes,
 *    `askBeforeTheRoll`: vote-ahead, the player asking), who answers with their no at the roll.
 *    Where the player asked a colleague before on a question and they voted no
 *    (`voteAskedBefore`), the same colleague is asked again on that question, after a bill of
 *    their own reaches its roll with the player's yes (`decideAt`): the second ask, which says it
 *    was asked before and may cite the player's yes.
 * A scene of the seat needs a seat: a player who holds none takes the town's seat in the state's
 * lower chamber (or the governorship, for the desk) through the offices engine's dev start
 * (`seatPlayerInStateOffice`), as a winner takes office. Every write is marked by the caller as
 * `scene-forced` and never counts as played.
 */
import { addDays, makeIsoDate } from "../core2/kernel/dates";
import { allBills } from "../core2/modules/bodies-reads";
import {
  absenceCarries,
  askPrice,
  askToCarry,
  authorityFor,
  type BillRow,
  bodyRow,
  castChairHearing,
  castMemberVote,
  chambersOf,
  committeeMemberKeys,
  draftBill,
  executiveOf,
  members,
  memberKey,
  memberPosition,
  scheduleVote,
  voteAskedBefore,
  type Provision,
} from "../core2/modules/legislature";
import { officeById, servingTermsOf } from "../core2/modules/offices";
import {
  seatCoveringTown,
  seatPlayerInStateOffice,
} from "../core2/modules/office-day";
import { coreAPI } from "../core2/state";
import type { CoreAPI, PersonId } from "../core2/types";
import type { DevMode } from "./dev-mode";
import { seatView } from "./legislature";

/** The legislature's situation types dev mode can force, by recipe. */
export const LEGISLATURE_SCENES: Readonly<
  Record<
    string,
    "carry" | "held" | "presented" | "introduced" | "count" | "sought" | "sworn"
  >
> = {
  // The counts wait for the chamber's next sitting, so they go first in a run of every recipe.
  "vote-asked": "count",
  "vote-sought": "sought",
  "bill-carry": "carry",
  "hold-chair-sought": "held",
  "press-interview": "introduced",
  // The desk seats a player who is no executive as governor, so it goes last.
  "desk-visit": "presented",
  // Taking the seat is the cause: the offices engine's own took-office record.
  "swearing-in": "sworn",
};

/**
 * The legislature's types no recipe can force, each with why (a reason key of the scene view's
 * labels): a chair the leadership or seniority seats, a move only a member's own position makes, or
 * a word at the seat that reaches only a player living the day.
 */
export const LEGISLATURE_REASONS: Readonly<Record<string, string>> = {
  "bill-held-chair": "chair",
  "section-bargain": "members-decide",
  "vote-confirmed": "members-decide",
  "floor-debate": "lived",
  "hearing-witness": "lived",
  "lobby-remembers": "lived",
};

/** Why a recipe could not run in this world, a reason key of the scene view's labels. */
export type LegislatureRefusal =
  | "no-seat"
  | "no-colleague"
  | "no-question"
  | "no-committee"
  | "no-sitting"
  | "no-ask"
  | "no-player";

export interface LegislatureForce {
  readonly recipe: "legislature";
  readonly way: string;
  readonly personId: string | null;
  /** The records the recipe wrote through the legislature's writers. */
  readonly written: readonly string[];
  /** The cause record the scene was staged from, where it was. */
  readonly causeRecords: readonly string[];
  readonly staged: boolean;
  /** The director's outcome for the moment and the types it held back, with why. */
  readonly outcome: string | null;
  readonly heldBack: readonly { typeKey: string; reason: string }[];
  /** The term the dev start seated the player in, where it had to. */
  readonly seated: string | null;
  readonly refused?: LegislatureRefusal;
}

const officeKind = (api: CoreAPI, officeId: string) =>
  officeById(api, officeId)?.kind;

/** The bodies that make law where the person holds a serving seat. */
function bodiesHeld(api: CoreAPI, personId: string): string[] {
  return servingTermsOf(api, personId)
    .map((term) => term.officeId)
    .filter(
      (officeId) =>
        !!bodyRow(officeKind(api, officeId) ?? "") &&
        members(api, officeId).some((term) => memberKey(term) === personId),
    )
    .sort();
}

/** A body whose executive the person is: a bill it passes goes to their desk. */
function bodyAtDesk(
  mode: DevMode,
  api: CoreAPI,
  personId: string,
): string | undefined {
  return mode
    .lawmakingBodies()
    .map((body) => body.id)
    .find((id) => {
      const term = executiveOf(api, id).term;
      return !!term && memberKey(term) === personId;
    });
}

/** The living members of a body other than the person, in key order. */
const colleagues = (api: CoreAPI, bodyOfficeId: string, personId: string) =>
  members(api, bodyOfficeId)
    .map(memberKey)
    .filter((id) => id !== personId && api.state.people.get(id)?.alive)
    .sort();

/** A section the body may pass: a question the member's own seat may draft, turned by the bills already drafted. */
function sectionFor(
  mode: DevMode,
  api: CoreAPI,
  memberId: string,
): Provision | undefined {
  const sections = seatView(mode.core, memberId)
    .questions.map((question): Provision => ({
      kind: "policy-question",
      question,
      value: 1,
    }))
    .filter((section) => authorityFor(api, section).allowed);
  if (!sections.length) return undefined;
  const drafted = allBills(api).length;
  return sections[drafted % sections.length];
}

/**
 * A colleague the player asked before for their vote on a question, who voted no on that bill
 * (the legislature's own read, `voteAskedBefore`), with the question: the newest of the player's
 * bills in the body first.
 */
function askedBeforeWithNo(
  api: CoreAPI,
  playerId: string,
  bodyOfficeId: string,
  among: readonly string[],
): { colleague: string; section: Provision } | undefined {
  const theirs = allBills(api)
    .filter(
      (bill) =>
        bill.sponsorId === playerId && bill.bodyOfficeId === bodyOfficeId,
    )
    .reverse();
  for (const bill of theirs) {
    const section = bill.provisions[0];
    if (!section?.question) continue;
    const next = { ...bill, id: "" } as BillRow;
    const colleague = among.find(
      (id) => !!voteAskedBefore(api, playerId, id, next),
    );
    if (colleague) return { colleague, section };
  }
  return undefined;
}

/**
 * The colleague the player's count would ask on the player's bill: one whose position is not for
 * it, and whom the price their record names or their staying out could carry (`askPrice`,
 * `absenceCarries`); else the first not for it, whom a favor may carry. Those off the bill's
 * committee first, so the committee reports it, then in key order.
 */
function colleagueToAsk(
  api: CoreAPI,
  bill: BillRow,
  playerId: string,
  among: readonly string[],
  committee: ReadonlySet<string>,
): string | undefined {
  const notFor = [...among]
    .sort(
      (a, b) =>
        Number(committee.has(a)) - Number(committee.has(b)) ||
        a.localeCompare(b),
    )
    .filter((id) => memberPosition(api, bill.id, id).total <= 0);
  return (
    notFor.find(
      (id) =>
        askPrice(api, bill.id, id, playerId) !== null ||
        absenceCarries(api, bill.id, id, playerId),
    ) ?? notFor[0]
  );
}

/**
 * Forces one of the legislature's situation types for the player through the legislature's own
 * writers, then runs the day the director stages it on.
 */
export function forceLegislatureScene(
  mode: DevMode,
  typeKey: string,
): LegislatureForce {
  const way = LEGISLATURE_SCENES[typeKey];
  if (!way) throw new Error("No such situation type.");
  const api = coreAPI(mode.core);
  const playerId = mode.core.playerId as PersonId | undefined;
  const refuse = (
    refused: LegislatureRefusal,
    seated: string | null = null,
    wrote: readonly string[] = [],
  ) =>
    ({
      recipe: "legislature",
      way,
      personId: playerId ?? null,
      written: wrote,
      causeRecords: [],
      staged: false,
      outcome: null,
      heldBack: [],
      seated,
      refused,
    }) as const;
  if (!playerId || !mode.director || !mode.core.people.get(playerId)?.alive)
    return refuse("no-player");
  if (!mode.director.ledger.people.has(playerId))
    mode.director.watch(mode.core, playerId);
  const book = mode.director.ledger.people.get(playerId)!;
  /** What the director staged from the moments that came after `scheduled`, for this type. */
  const stagedFrom = (
    scheduled: number,
    written: readonly string[],
    seated: string | null,
  ): LegislatureForce => {
    const fresh = book.schedule.slice(scheduled);
    const bound = fresh.find((row) =>
      row.bindings.some((binding) => binding.typeKey === typeKey),
    );
    const moment = bound ? book.momentsById.get(bound.momentId) : undefined;
    return {
      recipe: "legislature",
      way,
      personId: playerId,
      written,
      causeRecords: moment ? [moment.causeId] : [],
      staged: !!bound,
      outcome: bound?.outcome ?? null,
      heldBack: fresh.flatMap((row) =>
        (row.heldBack ?? []).filter((held) => held.typeKey === typeKey),
      ),
      seated,
    };
  };

  // The oath is taken the day the player takes a seat: the dev start seats the player in the town's
  // seat through the offices engine's own term writer, which writes the took-office record the
  // director stages the swearing-in from.
  if (way === "sworn") {
    if (!seatCoveringTown(api, "legislator")) return refuse("no-seat");
    const before = book.schedule.length;
    const held = seatPlayerInStateOffice(api, {
      personId: playerId,
      role: "legislator",
    });
    mode.advance(addDays(makeIsoDate(mode.core.date), 1));
    return stagedFrom(before, [], held.termId);
  }

  // The seat the scene needs: the desk of a body for the executive's visit, a member's seat else.
  let seated: string | null = null;
  let body: string | undefined;
  if (way === "presented") {
    body = bodyAtDesk(mode, api, playerId);
    if (!body) {
      if (!seatCoveringTown(api, "governor")) return refuse("no-seat");
      seated = seatPlayerInStateOffice(api, {
        personId: playerId,
        role: "governor",
      }).termId;
      body = bodyAtDesk(mode, api, playerId);
    }
  } else {
    body = bodiesHeld(api, playerId)[0];
    if (!body) {
      if (!seatCoveringTown(api, "legislator")) return refuse("no-seat");
      const held = seatPlayerInStateOffice(api, {
        personId: playerId,
        role: "legislator",
      });
      seated = held.termId;
      body = bodiesHeld(api, playerId)[0];
    }
  }
  if (!body) return refuse("no-seat", seated);
  const colleague = colleagues(api, body, playerId)[0];
  if (!colleague && way !== "introduced" && way !== "held")
    return refuse("no-colleague", seated);
  const drafter =
    way === "presented" || way === "count" ? colleague! : playerId;
  // A colleague asked before on a question, who voted no: asked again on it.
  const again =
    way === "sought"
      ? askedBeforeWithNo(api, playerId, body, colleagues(api, body, playerId))
      : undefined;
  const section = again?.section ?? sectionFor(mode, api, drafter);
  if (!section) return refuse("no-question", seated);

  const scheduled = book.schedule.length;
  const written: string[] = [];
  const day = () => mode.advance(addDays(makeIsoDate(mode.core.date), 1));
  if (way === "carry") {
    const player = mode.core.people.get(playerId)!;
    // Family first, then the people they know, each in id order.
    const alive = (ids: Iterable<string>) =>
      [...ids]
        .filter((id) => id !== playerId && mode.core.people.get(id)?.alive)
        .sort();
    const asker =
      alive(player.familyIds)[0] ?? alive(player.knownIds)[0] ?? colleague!;
    const row = askToCarry(api, {
      askerId: asker,
      memberId: playerId,
      bodyOfficeId: body,
      provisions: [section],
    });
    written.push(`carry-asked:${row.id}`);
    day();
  } else if (way === "introduced") {
    const bill = draftBill(api, {
      bodyOfficeId: body,
      sponsorId: playerId,
      provisions: [section],
    });
    written.push(bill.id);
    day();
  } else if (way === "held") {
    const bill = draftBill(api, {
      bodyOfficeId: body,
      sponsorId: playerId,
      provisions: [section],
    });
    const first = chambersOf(api, bill)[0]!;
    if (!committeeMemberKeys(api, bill.id, first).length)
      return refuse("no-committee", seated, [bill.id]);
    // The chair holds it unheard: the committee stage decides by the chair's cast choice.
    castChairHearing(api, bill.id, first, false);
    mode.decideAt(bill.id, undefined, {});
    written.push(bill.id, `committee:${bill.id}:${first}`);
    day();
  } else if (way === "presented") {
    const bill = draftBill(api, {
      bodyOfficeId: body,
      sponsorId: colleague!,
      provisions: [section],
    });
    // Every member votes for it in every chamber and each committee hears it.
    mode.decideAt(bill.id, members(api, body).length, { chairHears: true });
    written.push(bill.id);
    day();
  } else if (way === "sought") {
    if (again) {
      // A bill of the colleague's own reaches its roll with every member's yes, the player's among
      // them, a day before the player's bill is drafted: the yes a plea may cite.
      const theirs = draftBill(api, {
        bodyOfficeId: body,
        sponsorId: again.colleague,
        provisions: [sectionFor(mode, api, again.colleague) ?? section],
      });
      mode.decideAt(theirs.id, members(api, body).length, { chairHears: true });
      written.push(theirs.id);
      day();
    }
    // The player's count: the chamber stands even without the colleague, so theirs is the vote the
    // bill needs. The committee's members vote for it, the rest split evenly, one stays out where
    // the count is odd, and the player's count asks the colleague the evening before the roll.
    const bill = draftBill(api, {
      bodyOfficeId: body,
      sponsorId: playerId,
      provisions: [section],
    });
    const chamber = chambersOf(api, bill)[0]!;
    for (const each of chambersOf(api, bill))
      castChairHearing(api, bill.id, each, true);
    const committee = new Set(committeeMemberKeys(api, bill.id, chamber));
    const inChamber = colleagues(api, chamber, playerId);
    const target =
      again && inChamber.includes(again.colleague)
        ? again.colleague
        : again
          ? undefined
          : colleagueToAsk(api, bill, playerId, inChamber, committee);
    if (!target) return refuse("no-ask", seated, [...written, bill.id]);
    const others = members(api, chamber)
      .map(memberKey)
      .filter((id) => id !== playerId && id !== target)
      .sort(
        (a, b) =>
          Number(committee.has(b)) - Number(committee.has(a)) ||
          a.localeCompare(b),
      );
    const half = Math.floor(others.length / 2);
    others.forEach((id, index) =>
      castMemberVote(
        api,
        bill.id,
        id,
        index < half ? "yes" : index < 2 * half ? "no" : "abstain",
      ),
    );
    scheduleVote(api, bill.id);
    const ran = mode.runUntil({
      kind: "vote-ahead",
      person: playerId,
      cap: 200,
    });
    written.push(bill.id, ...ran.records);
    if (ran.reason !== "event") return refuse("no-sitting", seated, written);
    const asked = `vote-ahead:${bill.id}:${chamber}:${target}:${playerId}`;
    if (!ran.records.includes(asked)) return refuse("no-ask", seated, written);
    // A first ask is answered with the colleague's no at the roll, which a later ask reads. The
    // director staged the ask the evening it was made, the scene the player meets before the roll.
    if (!again) castMemberVote(api, bill.id, target, "no");
  } else {
    // The sponsor's count: the chamber stands even without the player, so the player's vote is the
    // one it needs. The committee's members vote for it, the rest of the chamber splits evenly, and
    // one stays out where the count is odd; the sponsor asks the player the evening before the roll.
    const bill = draftBill(api, {
      bodyOfficeId: body,
      sponsorId: colleague!,
      provisions: [section],
    });
    const chamber = chambersOf(api, bill)[0]!;
    for (const each of chambersOf(api, bill))
      castChairHearing(api, bill.id, each, true);
    const committee = new Set(committeeMemberKeys(api, bill.id, chamber));
    const others = members(api, chamber)
      .map(memberKey)
      .filter((id) => id !== playerId)
      .sort(
        (a, b) =>
          Number(b === colleague) - Number(a === colleague) ||
          Number(committee.has(b)) - Number(committee.has(a)) ||
          a.localeCompare(b),
      );
    const half = Math.floor(others.length / 2);
    others.forEach((id, index) =>
      castMemberVote(
        api,
        bill.id,
        id,
        index < half ? "yes" : index < 2 * half ? "no" : "abstain",
      ),
    );
    scheduleVote(api, bill.id);
    const ran = mode.runUntil({
      kind: "vote-ahead",
      person: playerId,
      cap: 200,
    });
    written.push(bill.id, ...ran.records);
    if (ran.reason !== "event") return refuse("no-sitting", seated, written);
    day();
  }

  return stagedFrom(scheduled, written, seated);
}
