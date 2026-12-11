/**
 * The century's law in force (owner, Nov 17, 2026, CTO line 6935086070 on #9747: "History is pure
 * simulation from 1925 ... That includes Presidents, Congress, governors, legislatures, party
 * control and laws"; History's family 4 plan). After each November the bodies the century elected
 * sit a session, and on each policy question each chamber votes by the one stance rule every
 * played legislator votes by (officials-roster.ts `memberSupportAt`). A law changes only when every
 * chamber passes the change and the executive signs it, or the chambers override the veto. What a
 * member supports comes from where they stand: their party's typical position in the body, moved
 * by how far their own seat stands from their party's other seats (`expectedIdeal`), never a roll.
 *
 * Sessions are the only process (stopgap SG-HIST-century-law-sessions): every question comes up
 * each session, with no drafting, committee or leadership, until the century runs the bill engine
 * for the played town's state.
 */
import { campaignParameter } from "./campaign-data";
import {
  expectedIdeal,
  memberSupportAt,
  stanceLean,
} from "./modules/officials";
import { POLICY_QUESTIONS } from "./modules/laws";
import amountTable from "./data/laws/century-amounts.json" with { type: "json" };
import centuryData from "./data/history/century.json" with { type: "json" };

/** A law the century's bodies enacted or repealed: the last change on one question at one place. */
export interface CenturyLaw {
  /** `century:law:<place>:<question>:<year>`. */
  readonly id: string;
  /** `US` for the nation, `US-XX` for a state. */
  readonly place: string;
  readonly question: string;
  /** The year the session sat (the one after its November). */
  readonly year: number;
  /** 1: in force; 0: repealed. */
  readonly value: 0 | 1;
  /** Each chamber's votes for the change, and against it. */
  readonly chambers: readonly {
    readonly chamber: string;
    readonly yes: number;
    readonly no: number;
  }[];
  /** The executive's side: the governor's, or for the nation the President's. */
  readonly signerSide: number;
  /** The executive vetoed it, and the chambers overrode the veto. */
  readonly overridden: boolean;
}

/** One chamber at a session: its members' sides and where their seats stand (-1 left to 1 right). */
export interface SessionChamber {
  readonly chamber: string;
  readonly body: "us-house" | "us-senate" | "legislature";
  readonly members: readonly { readonly side: number; readonly lean: number }[];
}

const FEDERAL_PREFIX = "us-federal-positions:";

let questionLists: { federal: string[]; state: string[] } | undefined;
/** The policy questions a body of each level decides: the nation's federal ones, a state's the rest. */
export function sessionQuestions(federal: boolean): readonly string[] {
  questionLists ??= (() => {
    const all = Object.keys(POLICY_QUESTIONS).sort();
    return {
      federal: all.filter((q) => q.startsWith(FEDERAL_PREFIX)),
      state: all.filter((q) => !q.startsWith(FEDERAL_PREFIX)),
    };
  })();
  return federal ? questionLists.federal : questionLists.state;
}

/**
 * Where a party stands on the members' left-right scale and how widely its members spread around
 * it, both read from the seats it holds (`standOf`).
 */
export interface PartyStand {
  readonly position: number;
  readonly spread: number;
}

/** Where each side's party stands in Congress at a session, by side (the century's parties). */
export type PartyPositions = Readonly<Record<number, PartyStand>>;

const CENTURY_PARAMS = (
  centuryData as unknown as {
    parameters: Record<string, { value: number }>;
  }
).parameters;

/**
 * Where a party stands from the seats its members hold (their seats' signed leans, -1 left to 1
 * right): the mean of those leans put on the members' scale by `centuryPartyLeanScale`, and their
 * spread put on it by `centuryMemberSpreadScale`. A party holding seats of every kind spreads
 * widely; one left with only its safest seats sits tight. Never a target.
 */
export function standOf(leans: readonly number[]): PartyStand {
  if (!leans.length) return { position: 0, spread: 0 };
  const mean = leans.reduce((a, b) => a + b, 0) / leans.length;
  const sd = Math.sqrt(
    leans.reduce((a, b) => a + (b - mean) ** 2, 0) / leans.length,
  );
  return {
    position: Math.max(
      -1,
      Math.min(1, mean * CENTURY_PARAMS["centuryPartyLeanScale"]!.value),
    ),
    spread: sd * CENTURY_PARAMS["centuryMemberSpreadScale"]!.value,
  };
}

const leansRead = new WeakMap<
  SessionChamber,
  { readonly positions: PartyPositions; readonly leans: number[] }
>();

/** A chamber's members' leans, read once for a session's laws and its amounts alike. */
function memberLeans(
  chamber: SessionChamber,
  positions: PartyPositions,
): number[] {
  const read = leansRead.get(chamber);
  if (read && read.positions === positions) return read.leans;
  const leans = chamberLeans(chamber, positions);
  leansRead.set(chamber, { positions, leans });
  return leans;
}

/** Each member's lean on the voters' scale, sorted, from their party's position and their seat. */
function chamberLeans(
  chamber: SessionChamber,
  positions: PartyPositions,
): number[] {
  const bySide = new Map<number, number[]>();
  for (const member of chamber.members)
    (
      bySide.get(member.side) ?? bySide.set(member.side, []).get(member.side)!
    ).push(member.lean);
  const stats = new Map<number, { mean: number; sd: number }>();
  for (const [side, leans] of bySide) {
    const mean = leans.reduce((a, b) => a + b, 0) / leans.length;
    const sd = Math.sqrt(
      leans.reduce((a, b) => a + (b - mean) ** 2, 0) / leans.length,
    );
    stats.set(side, { mean, sd });
  }
  return chamber.members
    .map((member) => {
      const { mean, sd } = stats.get(member.side)!;
      const z = sd > 0 ? (member.lean - mean) / sd : 0;
      return stanceLean(
        expectedIdeal(chamber.body, z, positions[member.side] ?? standOf([])),
      );
    })
    .sort((a, b) => a - b);
}

/** How many sorted leans `x` satisfy `g x + h > 0`. */
function countFor(sorted: readonly number[], g: number, h: number): number {
  if (g === 0) return h > 0 ? sorted.length : 0;
  const cut = -h / g;
  // The first index whose lean is above the cut (or, with g < 0, not below it).
  let lo = 0,
    hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (g > 0 ? sorted[mid]! <= cut : sorted[mid]! < cut) lo = mid + 1;
    else hi = mid;
  }
  return g > 0 ? sorted.length - lo : lo;
}

/**
 * One session of a place's bodies after a November (`year`): on each question the chambers vote
 * to change the law in force (enact what is not in force, repeal what is); a change every chamber
 * passes takes force when the executive signs it or every chamber overrides the veto at the
 * body's override share. Each change replaces the place's record for that question.
 */
export function lawSession(
  place: string,
  year: number,
  chambers: readonly SessionChamber[],
  executiveSide: number,
  questions: readonly string[],
  laws: Map<string, CenturyLaw>,
  /** Where each side's party stands and spreads (the century's parties at the session). */
  positions: PartyPositions,
  /**
   * Each question's support line as one pass of sessions has read it (the caller keeps it for
   * that pass, so it reads the support of each question once, not at every session).
   */
  support?: Map<string, { readonly f0: number; readonly slope: number }>,
): void {
  if (!chambers.length || chambers.some((c) => !c.members.length)) return;
  const leans = chambers.map((chamber) => memberLeans(chamber, positions));
  const executive = stanceLean(
    expectedIdeal("executive", 0, positions[executiveSide] ?? standOf([])),
  );
  const override = campaignParameter("vetoOverrideShare");
  for (const question of questions) {
    const key = `${place}|${question}`;
    const current = laws.get(key)?.value ?? 0;
    // Support for "yes" is linear in a member's lean: f0 + slope x.
    let line = support?.get(question);
    if (!line) {
      const at0 = memberSupportAt(0, question);
      line = { f0: at0, slope: memberSupportAt(1, question) - at0 };
      support?.set(question, line);
    }
    const { f0, slope } = line;
    // For the change: enact (support above zero) or repeal (below).
    const direction = current === 1 ? -1 : 1;
    const votes = leans.map((sorted) => {
      const yes = countFor(sorted, direction * slope, direction * f0);
      return { yes, no: sorted.length - yes };
    });
    if (votes.some((v, i) => v.yes * 2 <= leans[i]!.length)) continue;
    const signs = direction * (f0 + slope * executive) > 0;
    const overridden =
      !signs &&
      votes.every((v, i) => v.yes >= Math.ceil(override * leans[i]!.length));
    if (!signs && !overridden) continue;
    const sat = year + 1;
    laws.set(key, {
      id: `century:law:${place}:${question}:${sat}`,
      place,
      question,
      year: sat,
      value: direction > 0 ? 1 : 0,
      chambers: chambers.map((c, i) => ({
        chamber: c.chamber,
        yes: votes[i]!.yes,
        no: votes[i]!.no,
      })),
      signerSide: executiveSide,
      overridden,
    });
  }
}

/** An amount the century's bodies set in law: a share of a scale the world makes. */
export interface CenturyAmount {
  /** `century:amount:<place>:<series>`. */
  readonly id: string;
  readonly place: string;
  readonly series: string;
  /** The amount as a share of its scale after the last session that sat. */
  readonly share: number;
  /** The year the last session sat (the one after its November). */
  readonly satYear: number;
  /** The year the last change took force, or null when no session ever changed it. */
  readonly changedYear: number | null;
}

interface AmountParameter {
  readonly value: number;
}

/** One amount series as the century's sessions vote on it (`src/core2/data/laws/century-amounts.json`). */
export interface AmountSeries {
  readonly series: string;
  readonly questions: Readonly<{ federal?: string; state?: string }>;
  readonly raiseIs: number;
  readonly scale: "hourly-earnings" | "none";
  readonly unit: string;
  /** By level: the share a member with no stance on the question would set (none: nothing). */
  readonly neutralShare?: Readonly<{
    federal?: AmountParameter;
    state?: AmountParameter;
  }>;
  /** By level: how much a member's support for a raise falls per share of the scale already set. */
  readonly supportPerShare: Readonly<{
    federal?: AmountParameter;
    state?: AmountParameter;
  }>;
  readonly erosionPerYear: AmountParameter;
  /** A session may lower it by law; one that may not falls only as pay outgrows it. */
  readonly cutByLaw: boolean;
}

const AMOUNTS = amountTable as unknown as {
  stepShare: AmountParameter;
  series: Readonly<Record<string, Omit<AmountSeries, "series">>>;
};

/** The amount series the bodies of a level vote on, in a fixed order. */
export function amountSeries(federal: boolean): readonly AmountSeries[] {
  return Object.keys(AMOUNTS.series)
    .sort()
    .map((series) => ({ series, ...AMOUNTS.series[series]! }))
    .filter((row) => (federal ? row.questions.federal : row.questions.state));
}

/**
 * The amount a member at a lean would set: where their support for raising it, which falls as
 * the amount grows (`supportPerShare`), reaches nothing, counted from what a member with no
 * stance would set (`neutralShare`). Below zero is no amount at all.
 */
function idealShare(
  lean: number,
  row: AmountSeries,
  question: string,
  federal: boolean,
): number {
  const per = federal ? row.supportPerShare.federal : row.supportPerShare.state;
  if (!per) throw new Error(`No support per share for ${row.series}`);
  const neutral = federal ? row.neutralShare?.federal : row.neutralShare?.state;
  return (
    (neutral?.value ?? 0) +
    (row.raiseIs * memberSupportAt(lean, question)) / per.value
  );
}

/**
 * The share the member at a given rank would set, counting from the most willing (`raise`) or the
 * least. A member's support is linear in their lean (`lawSession`), so the share they would set
 * only rises or only falls along the leans, which come sorted (`memberLeans`): the member at the
 * rank is found by their place in the chamber, without working out and sorting every member's.
 */
function shareAtRank(
  leans: readonly number[],
  row: AmountSeries,
  question: string,
  rank: number,
  raise: boolean,
  federal: boolean,
): number {
  const last = leans.length - 1;
  const at = Math.min(last, rank);
  const rising =
    idealShare(leans[0]!, row, question, federal) <=
    idealShare(leans[last]!, row, question, federal);
  // The rank counted from the smallest share, then the member who sets it.
  const fromSmallest = raise ? last - at : at;
  return idealShare(
    leans[rising ? fromSmallest : last - fromSmallest]!,
    row,
    question,
    federal,
  );
}

/**
 * One session's vote on each amount (stopgap SG-HIST-century-law-sessions): every chamber, the
 * executive or a veto override has to agree, so the amount can move only as far as the most
 * reluctant of them would take it, and a session goes part of the way there (`stepShare`), never a
 * fixed step. An amount set in dollars first loses the ground pay gained since the last session.
 */
export function amountSession(
  place: string,
  year: number,
  chambers: readonly SessionChamber[],
  executiveSide: number,
  series: readonly AmountSeries[],
  amounts: Map<string, CenturyAmount>,
  /** Where each side's party stands and spreads (the century's parties at the session). */
  positions: PartyPositions,
): void {
  if (!chambers.length || chambers.some((c) => !c.members.length)) return;
  const leans = chambers.map((chamber) => memberLeans(chamber, positions));
  const executive = stanceLean(
    expectedIdeal("executive", 0, positions[executiveSide] ?? standOf([])),
  );
  const override = campaignParameter("vetoOverrideShare");
  const step = AMOUNTS.stepShare.value;
  const sat = year + 1;
  const federal = place === "US";
  for (const row of series) {
    const question = federal ? row.questions.federal : row.questions.state;
    if (!question) continue;
    const key = `${place}|${row.series}`;
    const before = amounts.get(key);
    const share =
      (before?.share ?? 0) *
      (1 - row.erosionPerYear.value) ** (before ? sat - before.satYear : 0);
    let accepted = share;
    for (const raise of row.cutByLaw ? [true, false] : [true]) {
      // Each chamber's majority: the member whose vote makes it.
      const majority = leans.map((sorted) =>
        shareAtRank(
          sorted,
          row,
          question,
          Math.floor(sorted.length / 2),
          raise,
          federal,
        ),
      );
      const agreed = raise ? Math.min(...majority) : Math.max(...majority);
      if (raise ? agreed <= share : agreed >= share) continue;
      const signer = idealShare(executive, row, question, federal);
      if (raise ? signer > share : signer < share)
        accepted = raise ? Math.min(agreed, signer) : Math.max(agreed, signer);
      else {
        // The executive objects: the chambers' override members decide.
        const overrides = leans.map((sorted) =>
          shareAtRank(
            sorted,
            row,
            question,
            Math.ceil(override * sorted.length) - 1,
            raise,
            federal,
          ),
        );
        const carried = raise ? Math.min(...overrides) : Math.max(...overrides);
        if (raise ? carried > share : carried < share) accepted = carried;
      }
      break;
    }
    // The bill the session passes moves the amount part of the way to what
    // its most reluctant needed vote accepted; the next session can go on.
    const passed = (accepted - share) * step;
    const next = Math.max(0, share + passed);
    amounts.set(key, {
      id: `century:amount:${place}:${row.series}`,
      place,
      series: row.series,
      share: next,
      satYear: sat,
      changedYear: next !== share ? sat : (before?.changedYear ?? null),
    });
  }
}

/**
 * A party's key issues: the policy questions where its stance and the other party's differ most
 * (each stance by the one stance rule at the party's position), and which way it stands on each.
 */
export function partyKeyIssues(
  position: number,
  otherPosition: number,
  count: number,
): readonly { readonly question: string; readonly supports: boolean }[] {
  const own = stanceLean(position);
  const other = stanceLean(otherPosition);
  return Object.keys(POLICY_QUESTIONS)
    .map((question) => {
      const mine = memberSupportAt(own, question);
      const theirs = memberSupportAt(other, question);
      return { question, gap: Math.abs(mine - theirs), supports: mine > 0 };
    })
    .sort((a, b) => b.gap - a.gap || a.question.localeCompare(b.question))
    .slice(0, count)
    .map(({ question, supports }) => ({ question, supports }));
}
