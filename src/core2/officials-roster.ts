/**
 * Who each state and federal official is (OPUS-OFFICIALS, M1-12): their own
 * left-right position, their party wing, the few questions that are their
 * own causes, their traits, how loyal and how ambitious they are, and, for an
 * independent, whom they caucus with and why they're independent.
 *
 * All of it is who the person is, drawn once from the world's seed and the
 * seat (seeded generation of who exists); nothing here decides a vote. Where
 * each party stands and how widely its members spread come from the world's
 * own history: the seats the century's party holds in Congress
 * (`electorate-century-laws.ts` `standOf`). How strongly a member's district
 * pulls them, and how state bodies and executives sit against Congress, are
 * strengths in `data/officials/officials.json`.
 */
import { recordDraw } from "./kernel/draw-recorder";
import officialsData from "./data/officials/officials.json" with { type: "json" };
import { stableHash } from "./kernel/ids";
import { partySide } from "./party-sides";
import { personStance, publicOffset } from "./campaign-views";
import { axisOf, PLATFORM_QUESTIONS } from "./campaign-data";
import type { PartyPositions, PartyStand } from "./modules/elections";
import centuryData from "./data/history/century.json" with { type: "json" };

interface Spread {
  readonly mean: number;
  readonly sd: number;
}
interface Weight {
  readonly value: number;
}

export const OFFICIALS_DATA = officialsData as unknown as {
  ideology: {
    districtPull: Weight;
    stateMeanScale: Weight;
    executiveSpreadScale: Weight;
    leanScale: Weight;
  };
  wings: { cut: number; names: Record<PartyKey, readonly string[]> };
  signatureIssues: { count: Weight; tiltSd: Weight };
  independents: {
    betweenBand: Weight;
  };
  traits: { keys: Record<string, Spread>; levelSd: Weight };
  weights: Record<
    | "views"
    | "district"
    | "stateStake"
    | "statePartyLoyalty"
    | "party"
    | "caucus"
    | "wing"
    | "ambition"
    | "press"
    | "independentReason"
    | "executiveParty",
    Weight
  >;
  loyalty: {
    perDutyBound: number;
    perGenerous: number;
    perConflict: number;
    perRisk: number;
    leadership: number;
    floor: number;
  };
  ambitionTraits: { perEnterprising: number; perRisk: number };
  visibility: Record<string, number>;
  leadership: { roles: readonly string[] };
  colleagues: { hoursPerSharedYear: Weight; maxYears: Weight };
  tier: string;
  candidacy: {
    ladder: Record<string, readonly BodyKind[]>;
    fit: Weight;
    noRecord: Weight;
  };
};

export type PartyKey = "democratic" | "republican" | "other";

/** Which body's spread a seat draws from. */
export type BodyKind = "us-house" | "us-senate" | "executive" | "legislature";

export function partyKey(party: string | null | undefined): PartyKey {
  const side = partySide(party);
  return side < 0 ? "democratic" : side > 0 ? "republican" : "other";
}

/** A uniform value in (0, 1) for a key. */
export function uniform(key: string): number {
  recordDraw("officials hash");
  const draw = Number.parseInt(stableHash(key).slice(0, 12), 16);
  return (draw + 0.5) / 16 ** 12;
}

/** A standard normal value for a key (Box and Muller 1958). */
export function seededNormal(key: string): number {
  return (
    Math.sqrt(-2 * Math.log(uniform(`${key}:a`))) *
    Math.cos(2 * Math.PI * uniform(`${key}:b`))
  );
}

/**
 * Where a party's members in a kind of body sit and how widely: around where the party stands in
 * Congress (its `stand`, from the seats it holds), a state legislature's party scaled toward the
 * center (`stateMeanScale`) and an executive spread like Congress's (`executiveSpreadScale`).
 */
export function partySpread(body: BodyKind, stand: PartyStand): Spread {
  const ideology = OFFICIALS_DATA.ideology;
  if (body === "executive")
    return {
      mean: stand.position,
      sd: stand.spread * ideology.executiveSpreadScale.value,
    };
  return { mean: partyMeanAt(body, stand.position), sd: stand.spread };
}

const PARTY_LEAN_SCALE = (
  centuryData as unknown as {
    parameters: Record<string, { value: number }>;
  }
).parameters["centuryPartyLeanScale"]!.value;

/**
 * Where an independent sits: where their seat leans, put on the members' scale the way a party's
 * seats are (`centuryPartyLeanScale`), spread as widely as the two parties' members spread.
 */
function independentSpread(
  body: BodyKind,
  districtLean: number,
  stands: PartyPositions,
): Spread {
  const sides = [stands[-1], stands[1]].filter(
    (s): s is PartyStand => s !== undefined,
  );
  const spread = sides.length
    ? sides.reduce((a, s) => a + s.spread, 0) / sides.length
    : 0;
  return partySpread(body, {
    position: Math.max(-1, Math.min(1, districtLean * PARTY_LEAN_SCALE)),
    spread,
  });
}

export interface SignatureIssue {
  readonly question: string;
  /** How far their view on it departs from their overall position (+ right). */
  readonly tilt: number;
}

export interface IndependentRecord {
  /** The party they caucus with, or null for a truly independent member. */
  readonly caucus: string | null;
  /** Why they're independent, read from their views. */
  readonly reason:
    | "between the parties"
    | "further out than their side's party"
    | "breaks with their side's party on their own issues";
  /** The questions behind that reason (their own issues that break with the party). */
  readonly reasonQuestions: readonly string[];
}

export interface OfficialDraw {
  /** Their own left-right position, on the first-dimension scale. */
  readonly ideal: number;
  readonly wing: string;
  readonly signature: readonly SignatureIssue[];
  readonly traits: Readonly<Record<string, number>>;
  /** How strongly party pressure moves them (1 typical). */
  readonly loyalty: number;
  /** How much they want a higher office or to keep this one (0 none). */
  readonly ambition: number;
  readonly independent: IndependentRecord | null;
}

/**
 * An official's traits: the residents' temperament model's level on every
 * trait (the same -2..2 levels and norms by age and sex a resident has), with
 * the roster's selection shift on the facets that set officials apart
 * (`traits.keys`: each one's mean in the roster's own spread, carried into
 * residents' levels by `traits.levelSd`). So an official is read by the same
 * trait table as a resident. `roster` gives those facets back on the roster's
 * own scale, for the loyalty and ambition the roster's weights were set on.
 */
export function officialTraits(temperament: Readonly<Record<string, number>>): {
  traits: Record<string, number>;
  roster: Record<string, number>;
} {
  const data = OFFICIALS_DATA;
  const levelSd = data.traits.levelSd.value;
  const traits: Record<string, number> = { ...temperament };
  const roster: Record<string, number> = {};
  for (const [key, row] of Object.entries(data.traits.keys)) {
    const level = Math.max(
      -2,
      Math.min(2, (temperament[key] ?? 0) + (row.mean / row.sd) * levelSd),
    );
    traits[key] = level;
    roster[key] = Math.max(-1, Math.min(1, (level * row.sd) / levelSd));
  }
  return { traits, roster };
}

/**
 * Draw who an official is. `districtZ` is how far their district leans
 * their party's way against the party's other seats, in standard deviations
 * (0 where it isn't read).
 */
export function drawOfficial(input: {
  readonly seed: string;
  readonly key: string;
  readonly body: BodyKind;
  readonly party: string | null;
  readonly districtZ: number;
  readonly districtLean: number;
  readonly leader: boolean;
  /** Their level on every trait from the residents' temperament model (opening-personality.ts). */
  readonly temperament: Readonly<Record<string, number>>;
  /** Where each side's party stands, by side: the century's parties on the day. */
  readonly partyPositions: PartyPositions;
}): OfficialDraw {
  const data = OFFICIALS_DATA;
  const at = (what: string) => `${input.seed}:official:${input.key}:${what}`;
  const party = partyKey(input.party);
  const pull = data.ideology.districtPull.value;
  const z =
    pull * Math.max(-3, Math.min(3, input.districtZ)) +
    Math.sqrt(1 - pull * pull) * seededNormal(at("ideal"));
  // An independent sits where their seat leans; a party's member around their party.
  const side = party === "democratic" ? -1 : party === "republican" ? 1 : 0;
  const stand = side ? input.partyPositions[side] : undefined;
  const spread = stand
    ? partySpread(input.body, stand)
    : independentSpread(input.body, input.districtLean, input.partyPositions);
  const ideal = Math.max(-1, Math.min(1, spread.mean + spread.sd * z));
  const within = spread.sd > 0 ? (ideal - spread.mean) / spread.sd : 0;
  const names = data.wings.names[party];
  const wing =
    within < -data.wings.cut
      ? names[0]!
      : within > data.wings.cut
        ? names[2]!
        : names[1]!;
  // Their own causes: the questions their seed ranks first.
  const signature = [...PLATFORM_QUESTIONS]
    .map((question) => ({ question, rank: uniform(at(`issue:${question}`)) }))
    .sort((a, b) => a.rank - b.rank || a.question.localeCompare(b.question))
    .slice(0, data.signatureIssues.count.value)
    .map(({ question }) => ({
      question,
      tilt:
        data.signatureIssues.tiltSd.value *
        seededNormal(at(`tilt:${question}`)),
    }));
  const { traits, roster } = officialTraits(input.temperament);
  const l = data.loyalty;
  const loyalty = Math.max(
    l.floor,
    1 +
      l.perDutyBound * roster["personality-v1:facet-duty-bound"]! +
      l.perGenerous * roster["personality-v1:facet-generous"]! +
      l.perConflict * roster["people-mind-v1:conflict"]! +
      l.perRisk * roster["people-mind-v1:risk"]! +
      (input.leader ? l.leadership : 0),
  );
  const a = data.ambitionTraits;
  const ambition = Math.max(
    0,
    a.perEnterprising * roster["personality-v1:facet-enterprising"]! +
      a.perRisk * roster["people-mind-v1:risk"]!,
  );
  return {
    ideal,
    wing,
    signature,
    traits,
    loyalty,
    ambition,
    independent:
      party === "other"
        ? independentRecord(input.body, ideal, signature, input.partyPositions)
        : null,
  };
}

/**
 * How strongly someone at a lean supports a question's "yes": their lean
 * along the question's left-right axis plus how popular the policy is (the
 * same reading voters deciding a measure use, `publicSupport`), so a policy
 * most people favor draws members of both parties.
 */
export function supportAt(
  lean: number,
  question: string,
  seed: string,
): number {
  return personStance(lean, question) + publicOffset(question, seed);
}

/**
 * How strongly a member at a lean supports a question's "yes": their lean
 * along the question's axis plus how widely legislatures have already made
 * it law (the share of states with it, `issue-axes-2026.json`; for a
 * question only federal law answers, the share of members who voted its yes
 * on the roll call `federal-issue-axes-2026.json` cites), the elite consensus
 * members answer to, where voters answer to the polls
 * (`supportAt`). A budget line has no such record and reads by lean alone.
 */
export function memberSupportAt(lean: number, question: string): number {
  const row = axisOf[question];
  return (
    personStance(lean, question) +
    (row ? Math.abs(row.axis) * (2 * row.yesShare - 1) : 0)
  );
}

/** A body's party mean when the party stands at `position` in Congress: a legislature's is scaled to the states'. */
function partyMeanAt(body: BodyKind, position: number): number {
  return body === "legislature"
    ? position * OFFICIALS_DATA.ideology.stateMeanScale.value
    : position;
}

/**
 * Where a member of a party stands, at the party's typical draw (`drawOfficial` without the
 * member's own normal draw): their party's mean in the body, moved by how far their seat stands
 * from their party's other seats (`districtZ`, scaled by `districtPull`). The century's members,
 * who are results until someone opens them, stand here.
 */
export function expectedIdeal(
  body: BodyKind,
  districtZ: number,
  /** Where the party stands in Congress and how widely its members spread (the century's parties). */
  stand: PartyStand,
): number {
  const spread = partySpread(body, stand);
  const pull = OFFICIALS_DATA.ideology.districtPull.value;
  return Math.max(
    -1,
    Math.min(
      1,
      spread.mean + spread.sd * pull * Math.max(-3, Math.min(3, districtZ)),
    ),
  );
}

/** The lean on the voters' scale an ideal stands at, as `ownStance` reads it with no cause of their own. */
export function stanceLean(ideal: number): number {
  return Math.max(
    -1,
    Math.min(1, ideal * OFFICIALS_DATA.ideology.leanScale.value),
  );
}

/** A member's own stance on a question: their position, and their own tilt if it's one of their causes. */
export function ownStance(
  ideal: number,
  signature: readonly SignatureIssue[],
  question: string,
): number {
  const tilt = signature.find((s) => s.question === question)?.tilt ?? 0;
  // On the voters' scale, no further out than the electorate's own ends.
  const lean = Math.max(
    -1,
    Math.min(1, (ideal + tilt) * OFFICIALS_DATA.ideology.leanScale.value),
  );
  return memberSupportAt(lean, question);
}

/**
 * Whom an independent caucuses with and why they're independent, read from
 * their own views: the party closest to them, unless they sit between the
 * parties.
 */
export function independentRecord(
  body: BodyKind,
  ideal: number,
  signature: readonly SignatureIssue[],
  stands: PartyPositions,
): IndependentRecord {
  const zero = { position: 0, spread: 0 };
  const left = partySpread(body, stands[-1] ?? zero);
  const right = partySpread(body, stands[1] ?? zero);
  const mid = (left.mean + right.mean) / 2;
  const band =
    OFFICIALS_DATA.independents.betweenBand.value * (right.mean - left.mean);
  const between = Math.abs(ideal - mid) <= band;
  const nearest = ideal < mid ? left : right;
  const nearestName = ideal < mid ? "Democratic" : "Republican";
  // Their own issues that pull against the nearest party's direction.
  const breaks = signature
    .filter((s) => Math.sign(s.tilt) === -Math.sign(nearest.mean))
    .map((s) => s.question);
  const reason: IndependentRecord["reason"] = between
    ? "between the parties"
    : Math.abs(ideal) > Math.abs(nearest.mean) + nearest.sd
      ? "further out than their side's party"
      : "breaks with their side's party on their own issues";
  return {
    caucus: between ? null : nearestName,
    reason,
    reasonQuestions:
      reason === "breaks with their side's party on their own issues"
        ? breaks
        : signature.map((s) => s.question),
  };
}
