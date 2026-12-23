/**
 * The counted tier of one model, two tiers (owner, Oct 14, 2026; see
 * docs/design/one-model-two-tiers.md). Everyone a place holds who is not a
 * full person is in a counted group: one record per place, district,
 * household kind, income band, tenure and head's age band and work, with
 * its households and its members' identities kept as packed columns. A
 * member is an id, a name, a birth date, a sex, traits (small whole numbers)
 * and a household; nothing else about them exists until they are filled in
 * (no past, no ties outside the household, no sources of their own).
 *
 * Engines that still read counted people one by one get a record built from
 * these columns on demand (`personInput`, `householdView`): the stopgap
 * SG-CORE-counted-person-views, retired engine by engine as each reads groups.
 */
import { ageInYears } from "./kernel/dates";
import { stopgap } from "./stopgaps";
import type { FinanceContractInput } from "./finance-types";
import {
  DAYS_PER_YEAR,
  awardYearMinor,
  jobYearMinor,
} from "./household-income";
import type { ResidentHouseholdRecord } from "./residents";
import type {
  GroupQuartersType,
  HouseholdInput,
  IsoDate,
  JobInput,
  PersonId,
  PersonInput,
  PlaceId,
  Source,
  WorkCommitmentInput,
} from "./types";

export const COUNTED_VIEWS_STOPGAP = "SG-CORE-counted-person-views";

/**
 * A full person returned to the counts (demoted) keeps their record, on the
 * inactive tier, at their place's counted tier: `counted:<place id>`.
 */
export const COUNTED_PLACE_PREFIX = "counted:";
export const countedPlaceOf = (placeId: string) =>
  `${COUNTED_PLACE_PREFIX}${placeId}`;
export function isDemoted(person: { readonly placeId: string }): boolean {
  return person.placeId.startsWith(COUNTED_PLACE_PREFIX);
}
/**
 * The real place a place id names. A demoted person and a counted household
 * stand at `counted:<place>` (the rule for who counts as in town); a reader
 * that needs the place itself asks here and gets `<place>`, and a real place
 * id comes back as it is.
 */
export function realPlaceOf(placeId: string): string {
  return placeId.startsWith(COUNTED_PLACE_PREFIX)
    ? placeId.slice(COUNTED_PLACE_PREFIX.length)
    : placeId;
}

/** A member's place in the counts. */
export const enum MemberState {
  Counted = 0,
  Filled = 1,
  Dead = 2,
  Moved = 3,
}

/** The `looks` keys that carry a person's roles (opening-roles.ts), kept for counted members as for named people. */
export const ROLE_KEYS = ["partyActivity", "ownedEmployerId"] as const;

export type HouseholdKind = "one-adult" | "adults" | "with-children";
/**
 * How a counted household holds its home; "none" is a household an eviction
 * or a foreclosure removed, without a home until it rents again (the housing
 * engine's status row says where it stays); "group" is a group-quarters room
 * (outside the rental market).
 */
export type Tenure = "rent" | "mortgage" | "other" | "none" | "group";
export type HeadWork = "working" | "retired" | "not-working";

export interface GroupKey {
  readonly placeId: PlaceId;
  readonly district: string;
  readonly kind: HouseholdKind;
  /** 0 to 4: the national household-income fifth. */
  readonly incomeBand: number;
  readonly tenure: Tenure;
  /** The head's age band (`AGE_BANDS`). */
  readonly ageBand: string;
  readonly work: HeadWork;
  /** Group-quarters rooms group by their type; absent for households. */
  readonly quarters?: GroupQuartersType;
}

export interface CountedGroup extends GroupKey {
  readonly index: number;
  readonly id: string;
  /** Household indices still counted in this group. */
  readonly households: Set<number>;
}

/** What engines read about someone still counted, from the group's columns. */
export interface CountedFacts {
  readonly id: PersonId;
  readonly familyName: string;
  readonly placeId: string;
  readonly birthDate: IsoDate;
  readonly householdId: string;
  readonly jobId?: string;
  readonly liquidMinor: number;
  readonly livingCostDailyMinor: number;
  /** Read in place from the group's columns. */
  readonly traits: Readonly<Record<string, number>>;
}

export interface CountedHousehold {
  readonly index: number;
  readonly id: string;
  placeId: PlaceId;
  group: number;
  /** Member indices, counted or not (fill-in takes the whole household). */
  members: number[];
  /** Pairs of member indices who are family to each other, flattened. */
  kin: number[];
  /** Pairs of member indices who are partners, flattened. */
  partners: number[];
  jobs: JobInput[];
  workCommitments: WorkCommitmentInput[];
  /** Retirement awards paid to a member (the rest of its spending is in the flows). */
  incomeContracts: FinanceContractInput[];
  source: Source;
  /** Yearly pay from recorded counted jobs, and retirement awards. */
  wagesMinorYear: number;
  retirementMinorYear: number;
  /**
   * Working-age members working outside a recorded job (the opening's
   * employment target, and regional work found since), per household of the
   * record: a reader multiplies by the record's weight, as for its members.
   */
  unplacedWorkers: number;
  tenure: Tenure;
  /** A group-quarters room's type (its tenure is `group`); absent for a household. */
  quarters?: GroupQuartersType;
  /**
   * How many real households this record stands for (a town opened at its
   * Census count carries a sample of its households; absent means one).
   * Every reader of a count multiplies by it (`CountedStore.weightOf`).
   */
  weight?: number;
  /**
   * How many of those it took on from records filled in as named people, less
   * any it handed over itself when it was filled in: what `stoodFor` takes
   * back out, so that who has been met changes nothing about who the town's
   * records speak for.
   */
  tookOn?: number;
  /**
   * How much of its group's account is this household's, per person, against
   * the group's average of one (`savingWeight` in counted-money.ts): drawn once
   * from the world's seed and its id, so households alike in income, age and
   * tenure still differ in what they have saved.
   */
  saving?: number;
  /** The day it moved into its place. */
  since?: IsoDate;
  /** The shape the town drew it in (see HouseholdInput.shape). */
  shape?: HouseholdInput["shape"];
  /** Its sampled county workers' employers (see HouseholdInput.employment). */
  employment?: HouseholdInput["employment"];
  /** The district it lives in, where its place has districts. */
  district?: string;
  /** Bumped when its members or their records change (readers' cached views go stale). */
  rev?: number;
  gone?: true;
}

/** Head-of-household age bands used for keys; the first that fits from the top. */
export const AGE_BANDS = [
  [65, "65-plus"],
  [45, "45-64"],
  [30, "30-44"],
  [18, "18-29"],
  [0, "under-18"],
] as const;

export function ageBandOf(age: number): string {
  return AGE_BANDS.find(([min]) => age >= min)![1];
}

export function ageOn(birthDate: string, date: string): number {
  return ageInYears(birthDate, date);
}

export function groupId(key: GroupKey): string {
  return [
    "group",
    key.placeId,
    key.district,
    key.kind,
    `income-${key.incomeBand}`,
    key.tenure,
    key.ageBand,
    key.work,
    ...(key.quarters ? [key.quarters] : []),
  ].join(":");
}

/** Grows a typed array by doubling. */
function grown<T extends Int8Array | Uint8Array>(
  array: T,
  need: number,
  make: (size: number) => T,
): T {
  if (need <= array.length) return array;
  let size = Math.max(16, array.length);
  while (size < need) size *= 2;
  const next = make(size);
  next.set(array);
  return next;
}

/** Where a packed trait reader keeps its member (a symbol: not a trait key to for...in). */
const MEMBER = Symbol("member");

/**
 * A trait record read straight from the packed columns: `traits[key]` reads
 * the member's value, with no object per trait. Built once per store.
 */
export interface PackedTraits {
  readonly [key: string]: number;
}

// Read-cache revisions live outside saved population state. Each writer marks
// only the groups whose members or fields changed.
const groupReadRevisions = new WeakMap<
  object,
  { version: number; groups: Map<number, number> }
>();

export class CountedStore {
  // Member columns.
  readonly ids: string[] = [];
  readonly given: string[] = [];
  readonly family: string[] = [];
  readonly born: string[] = [];
  readonly household: number[] = [];
  readonly living: number[] = [];
  /** Cash each counted member holds, in minor units (the store keeps it per member). */
  readonly liquid: number[] = [];
  readonly jobId: (string | undefined)[] = [];
  readonly appearance: (string | undefined)[] = [];
  /** Interned: place, county, gender, pronouns, recipe, tier. */
  readonly placeIx: number[] = [];
  readonly countyIx: number[] = [];
  readonly genderIx: number[] = [];
  readonly pronounsIx: number[] = [];
  readonly recipeIx: number[] = [];
  /** Where each member's family comes from (looks.origin). */
  readonly originIx: number[] = [];
  /** The roles a member holds in the place's life (`looks` keys in `ROLE_KEYS`), interned by key. */
  readonly roleIx: Record<string, number[]> = {
    partyActivity: [],
    ownedEmployerId: [],
  };
  readonly tierIx: number[] = [];
  state = new Uint8Array(0);
  traits = new Int8Array(0);
  /**
   * Exact traits of the members whose traits are not all small whole numbers
   * (full people's traits become fractions in play): member index to one
   * value per trait name. All of such a member's traits live here; the
   * `traits` slots hold the rounded, clamped value only as a fallback nobody
   * reads. Whole-number members (nearly all) have no entry.
   */
  readonly exactTraits = new Map<number, Float64Array>();
  /** Whether any member holds exact traits (one check on the hot read path). */
  hasExact = false;
  readonly traitNames: string[] = [];
  readonly traitIndex = new Map<string, number>();
  readonly strings: string[] = [""];
  readonly stringIndex = new Map<string, number>([["", 0]]);
  readonly memberOf = new Map<PersonId, number>();
  /** One shared trait source per place (who exists is generated). */
  readonly traitSourceByPlace = new Map<PlaceId, Source>();

  readonly households: CountedHousehold[] = [];
  readonly householdOf = new Map<string, number>();
  readonly groups: CountedGroup[] = [];
  readonly groupOf = new Map<string, number>();
  private traitView?: new (member: number) => PackedTraits;
  /** One in-place trait reader per member, made on first read and kept (readers cache by record). */
  private readonly traitViews: (PackedTraits | undefined)[] = [];
  /** Members packed from the opening (later ones were born or moved in during play). */
  openingMembers = 0;
  /** Each household's people as records, kept until the household changes (`touch`). */
  private readonly peopleViews = new Map<
    number,
    { rev: number; people: readonly PersonInput[] }
  >();
  /** Each household's counted members' facts, kept until the household changes (`touch`). */
  private readonly factsViews = new Map<
    number,
    { rev: number; facts: readonly CountedFacts[] }
  >();
  /**
   * How many real jobs a counted job stands for where that is not its
   * worker's household weight: kept when the household's weight grows by
   * another record's release, or when an employer sheds part of it, so an
   * employer's heads move only with its own staffing (`headsOfJob`).
   */
  readonly jobHeads = new Map<string, number>();
  /** Bumped by every change to who is counted or how they are grouped. */
  version = 0;
  /** Bumped only when someone joins or leaves the counts (not on a regroup). */
  membersVersion = 0;
  /** Bumped when a household record's weight changes (not on a regroup). */
  weightsVersion = 0;
  /** Told by every move of a record's weight (the households it stands for), with the change: whatever is kept per household reads it (the unplaced workers' pool pay). */
  weightHook?: (h: CountedHousehold, delta: number) => void;

  get groupsVersion(): number {
    return groupReadRevisions.get(this)?.version ?? 0;
  }

  groupReadRevision(index: number): number {
    return groupReadRevisions.get(this)?.groups.get(index) ?? 0;
  }

  private changedGroup(index: number): void {
    if (index < 0) return;
    let held = groupReadRevisions.get(this);
    if (!held) {
      held = { version: 0, groups: new Map() };
      groupReadRevisions.set(this, held);
    }
    held.version++;
    held.groups.set(index, (held.groups.get(index) ?? 0) + 1);
  }

  constructor(traitNames: readonly string[] = []) {
    for (const name of traitNames) this.traitSlot(name);
  }

  get memberCount(): number {
    return this.ids.length;
  }

  intern(value: string | undefined): number {
    if (value === undefined) return 0;
    let ix = this.stringIndex.get(value);
    if (ix === undefined) {
      ix = this.strings.length;
      this.strings.push(value);
      this.stringIndex.set(value, ix);
    }
    return ix;
  }

  text(ix: number): string | undefined {
    return ix ? this.strings[ix] : undefined;
  }

  private traitSlot(name: string): number {
    let ix = this.traitIndex.get(name);
    if (ix !== undefined) return ix;
    if (this.ids.length)
      throw new Error(`A trait was added after members were packed: ${name}`);
    ix = this.traitNames.length;
    this.traitNames.push(name);
    this.traitIndex.set(name, ix);
    return ix;
  }

  /** Make room for every trait a batch of people carries, before packing any. */
  addTraitNames(people: Iterable<PersonInput>): void {
    for (const person of people)
      for (const name of Object.keys(person.traits))
        if (!this.traitIndex.has(name)) this.traitSlot(name);
  }

  /** Pack one person as a counted member of household `household`. */
  addMember(person: PersonInput, household: number): number {
    this.version++;
    this.membersVersion++;
    const m = this.ids.length;
    const width = this.traitNames.length;
    this.ids.push(person.id);
    this.given.push(person.givenName);
    this.family.push(person.familyName);
    this.born.push(person.birthDate);
    this.household.push(household);
    this.living.push(person.livingCostDailyMinor);
    this.liquid.push(person.liquidMinor);
    this.jobId.push(person.jobId);
    this.appearance.push(person.looks?.appearanceSeed);
    this.placeIx.push(this.intern(person.placeId));
    this.countyIx.push(this.intern(person.countyId));
    this.genderIx.push(this.intern(person.looks?.gender));
    this.pronounsIx.push(this.intern(person.looks?.pronouns));
    this.recipeIx.push(this.intern(person.looks?.recipeVersion));
    this.originIx.push(this.intern(person.looks?.origin));
    for (const key of ROLE_KEYS)
      (this.roleIx[key] ??= []).push(this.intern(person.looks?.[key]));
    this.tierIx.push(this.intern(person.tier));
    this.state = grown(this.state, m + 1, (n) => new Uint8Array(n));
    this.state[m] = MemberState.Counted;
    this.traits = grown(this.traits, (m + 1) * width, (n) => new Int8Array(n));
    let whole = true;
    for (const [name, value] of Object.entries(person.traits)) {
      if (!this.traitIndex.has(name))
        throw new Error(`Unknown trait for a counted member: ${name}`);
      if (typeof value !== "number" || !Number.isFinite(value))
        throw new Error(`A counted trait is not a finite number: ${name}`);
      if (!Number.isInteger(value) || value < -127 || value > 127)
        whole = false;
    }
    if (whole) {
      for (const [name, value] of Object.entries(person.traits))
        this.traits[m * width + this.traitIndex.get(name)!] = value;
    } else {
      const exact = new Float64Array(width);
      for (const [name, value] of Object.entries(person.traits)) {
        const ix = this.traitIndex.get(name)!;
        exact[ix] = value;
        this.traits[m * width + ix] = Math.max(
          -127,
          Math.min(127, Math.round(value)),
        );
      }
      this.exactTraits.set(m, exact);
      this.hasExact = true;
    }
    if (
      person.sharedTraitSource &&
      !this.traitSourceByPlace.has(person.placeId)
    )
      this.traitSourceByPlace.set(person.placeId, person.sharedTraitSource);
    this.memberOf.set(person.id, m);
    const h = this.households[household];
    if (h) this.touch(h);
    return m;
  }

  trait(member: number, name: string): number | undefined {
    const ix = this.traitIndex.get(name);
    if (ix === undefined) return undefined;
    if (this.hasExact) {
      const exact = this.exactTraits.get(member);
      if (exact) return exact[ix];
    }
    return this.traits[member * this.traitNames.length + ix];
  }

  /** A member's traits as a plain record (for a filled-in person or a reader that copies). */
  traitRecord(member: number): Record<string, number> {
    const width = this.traitNames.length,
      base = member * width,
      exact = this.hasExact ? this.exactTraits.get(member) : undefined,
      out: Record<string, number> = {};
    for (let i = 0; i < width; i++)
      out[this.traitNames[i]!] = exact ? exact[i]! : this.traits[base + i]!;
    return out;
  }

  /**
   * Add a member's traits, each times `weight`, to `into` (one slot per trait
   * name): the sum a group's mean is made from, read from the columns in
   * place, as `packedTraits` gives each value, with no view and no key lookup.
   */
  addTraitsTo(into: Float64Array, member: number, weight: number): void {
    const width = this.traitNames.length;
    const exact = this.hasExact ? this.exactTraits.get(member) : undefined;
    if (exact) {
      for (let i = 0; i < width; i++) into[i]! += (exact[i] ?? 0) * weight;
      return;
    }
    const base = member * width;
    for (let i = 0; i < width; i++) into[i]! += this.traits[base + i]! * weight;
  }

  /** A member's traits read in place from the columns. */
  packedTraits(member: number): PackedTraits {
    if (!this.traitView) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      const store = this;
      const width = () => this.traitNames.length;
      const View = function (this: { [MEMBER]: number }, m: number) {
        this[MEMBER] = m;
      } as unknown as new (member: number) => PackedTraits;
      this.traitNames.forEach((name, ix) =>
        Object.defineProperty(View.prototype, name, {
          get(this: { [MEMBER]: number }) {
            const member = this[MEMBER];
            if (store.hasExact) {
              const exact = store.exactTraits.get(member);
              if (exact) return exact[ix];
            }
            return store.traits[member * width() + ix];
          },
          enumerable: true,
        }),
      );
      this.traitView = View;
    }
    return (this.traitViews[member] ??= new this.traitView(member));
  }

  isCounted(member: number): boolean {
    return this.state[member] === MemberState.Counted;
  }

  /** The counted member behind a person id, if they are still counted. */
  countedMember(personId: PersonId): number | undefined {
    const m = this.memberOf.get(personId);
    return m !== undefined && this.isCounted(m) ? m : undefined;
  }

  group(key: GroupKey): CountedGroup {
    const id = groupId(key);
    let ix = this.groupOf.get(id);
    if (ix === undefined) {
      ix = this.groups.length;
      this.groups.push({ ...key, index: ix, id, households: new Set() });
      this.groupOf.set(id, ix);
    }
    return this.groups[ix]!;
  }

  /** A household's members or their records changed. */
  touch(h: CountedHousehold): void {
    this.changedGroup(h.group);
    h.rev = (h.rev ?? 0) + 1;
    this.peopleViews.delete(h.index);
    this.factsViews.delete(h.index);
  }

  /** What engines read about a counted member: their columns, with no person record built. */
  factsOf(member: number): CountedFacts {
    const jobId = this.jobId[member];
    return {
      id: this.ids[member]!,
      familyName: this.family[member]!,
      placeId: this.strings[this.placeIx[member]!]!,
      birthDate: this.born[member]! as IsoDate,
      householdId: this.households[this.household[member]!]!.id,
      liquidMinor: this.liquid[member]!,
      livingCostDailyMinor: this.living[member]!,
      ...(jobId ? { jobId } : {}),
      traits: this.packedTraits(member),
    };
  }

  /** A household's counted members' facts, built once per change. */
  factsOfHousehold(h: CountedHousehold): readonly CountedFacts[] {
    const held = this.factsViews.get(h.index);
    if (held && held.rev === (h.rev ?? 0)) return held.facts;
    const facts = this.countedMembers(h).map((m) => this.factsOf(m));
    this.factsViews.set(h.index, { rev: h.rev ?? 0, facts });
    return facts;
  }

  /** A household's counted people as records (in-place traits), built once per change. */
  peopleOf(h: CountedHousehold): readonly PersonInput[] {
    const held = this.peopleViews.get(h.index);
    if (held && held.rev === (h.rev ?? 0)) return held.people;
    const people = this.countedMembers(h).map((m) =>
      this.personInput(m, "packed"),
    );
    this.peopleViews.set(h.index, { rev: h.rev ?? 0, people });
    return people;
  }

  /** A household's partners who are both still counted in it. */
  partnersOf(h: CountedHousehold): (readonly [PersonId, PersonId])[] {
    const out: (readonly [PersonId, PersonId])[] = [];
    for (let i = 0; i < h.partners.length; i += 2) {
      const a = h.partners[i]!,
        b = h.partners[i + 1]!;
      if (this.isCounted(a) && this.isCounted(b))
        out.push([this.ids[a]!, this.ids[b]!]);
    }
    return out;
  }

  /** How many members of a household are still counted, without a list. */
  countedCount(h: CountedHousehold): number {
    let n = 0;
    for (const m of h.members) if (this.state[m] === MemberState.Counted) n++;
    return n;
  }

  /** How many real households a record stands for (one unless the opening gave it a weight). */
  weightOf(h: CountedHousehold): number {
    return h.weight ?? 1;
  }

  /**
   * How many real households a person's record stands for apart from who has
   * been filled in: a named person for those it stood for as counted, and a
   * counted one without those it has taken on from them since. One for a
   * person who never had a counted record.
   */
  stoodFor(personId: PersonId): number {
    const m = this.memberOf.get(personId);
    if (m === undefined) return 1;
    const h = this.households[this.household[m]!]!;
    const now = this.state[m] === MemberState.Filled ? 1 : this.weightOf(h);
    return Math.max(0, now - (h.tookOn ?? 0));
  }

  /** How many real jobs one of a record's counted jobs stands for. */
  headsOfJob(h: CountedHousehold, jobId: string): number {
    return this.jobHeads.get(jobId) ?? this.weightOf(h);
  }

  /**
   * Set the jobs a counted job stands for, as its employer's staffing
   * decided. The household record that holds it earns for those jobs only.
   */
  setJobHeads(job: { id: string; personId: string }, heads: number): void {
    this.version++;
    this.jobHeads.set(job.id, heads);
    const m = this.countedMember(job.personId as PersonId);
    const h = m === undefined ? undefined : this.households[this.household[m]!];
    if (h) h.wagesMinorYear = this.wagesOf(h);
  }

  /**
   * A household record's yearly pay, as one of the households it stands for
   * earns it: each open job's wage, times the share of those households its
   * heads cover (all of them unless staffing changed the job's heads), so
   * the record's pay times its weight is what its employers pay.
   */
  wagesOf(h: CountedHousehold): number {
    const weight = this.weightOf(h);
    let n = 0;
    for (const job of h.jobs)
      if (job.endsAt === undefined)
        n +=
          (job.wageDailyMinor * DAYS_PER_YEAR * this.headsOfJob(h, job.id)) /
          weight;
    return Math.round(n);
  }

  /** The people a household record stands for: its counted members times its weight. */
  weightedCount(h: CountedHousehold): number {
    return this.countedCount(h) * (h.weight ?? 1);
  }

  /**
   * Every counted person in a place, weighted. A fill-in or a move out
   * changes it; a place with no weights gives its plain count.
   */
  weightedPeople(placeId: PlaceId): number {
    let n = 0;
    for (const h of this.liveHouseholds())
      if (h.placeId === placeId) n += this.weightedCount(h);
    return n;
  }

  /**
   * A household record leaves the counts as one real household (filled in):
   * the rest of the households it stood for go to the other households of
   * its group, or of its place when it was alone in the group, so the people
   * counted stay the same. `filled` says the household is met, which
   * `stoodFor` reads through; otherwise (an eviction) only what it had taken
   * on from filled-in records passes on as theirs. Returns the people that
   * had nowhere to go.
   */
  releaseWeight(h: CountedHousehold, filled = true): number {
    const weight = this.weightOf(h);
    const rest = weight - 1;
    const taken = h.tookOn ?? 0;
    if (filled) h.tookOn = taken - rest;
    if (rest <= 0) return 0;
    this.weightHook?.(h, -rest);
    const theirs = filled ? 1 : Math.min(1, Math.max(0, taken) / rest);
    if (!filled) delete h.tookOn;
    return this.spreadPeople(h, rest * this.countedCount(h), theirs);
  }

  /**
   * One member of a household record dies in `share` of the households it
   * stands for, fewer than all (births-counted.ts): the record stands for
   * `share` fewer households, and the people who lived with them in those
   * households go to the other households of its group, as a filled-in
   * record's do (`releaseWeight`), so only the dead leave the counts.
   * Returns the people that had nowhere to go.
   */
  dieInPart(h: CountedHousehold, share: number): number {
    const weight = this.weightOf(h);
    if (!(share > 0) || share >= weight) return 0;
    const survivors = share * (this.countedCount(h) - 1);
    h.weight = weight - share;
    this.weightHook?.(h, -share);
    this.version++;
    this.weightsVersion++;
    this.changedGroup(h.group);
    h.wagesMinorYear = this.wagesOf(h);
    return survivors > 0 ? this.spreadPeople(h, survivors) : 0;
  }

  /**
   * People who leave a record go to the other households of its group, or of
   * its place when it was alone in it; returns those with nowhere to go.
   * `theirs` is the share of them taken on from a filled-in record.
   */
  private spreadPeople(
    h: CountedHousehold,
    people: number,
    theirs = 0,
  ): number {
    if (people <= 0) return 0;
    const near = (pool: Iterable<CountedHousehold>) => {
      const targets: CountedHousehold[] = [];
      let size = 0;
      for (const other of pool) {
        // A household without a home takes in no one's weight: it stands for
        // the one household the housing engine removed.
        if (other === h || other.gone || other.tenure === "none") continue;
        const n = this.countedCount(other);
        if (!n) continue;
        targets.push(other);
        size += n;
      }
      return { targets, size };
    };
    const group = h.group >= 0 ? this.groups[h.group] : undefined;
    let found = near(
      [...(group?.households ?? [])].map((i) => this.households[i]!),
    );
    // Alone in its group: the place's other records of its kind, rooms of
    // its group-quarters type or households, so each type's count holds. A
    // building's last record has one drawn beside it first (`keepBuildingRecord`).
    if (!found.size)
      found = near(
        [...this.liveHouseholds()].filter(
          (x) => x.placeId === h.placeId && x.quarters === h.quarters,
        ),
      );
    if (!found.size) return people;
    const added = people / found.size;
    this.version++;
    // The households it stood for move; the jobs they held stay with their
    // employers: a target's own jobs keep the heads they stood for (the
    // filled record's own jobs are kept by the residents engine, which sees
    // every counted job at an employer). The people a target gains beyond
    // its jobs' heads stand for no job and do not look for one.
    stopgap("SG-WORLD-weight-release-jobless-not-seeking");
    for (const other of found.targets) {
      for (const job of other.jobs)
        if (!this.jobHeads.has(job.id))
          this.jobHeads.set(job.id, this.weightOf(other));
      other.weight = this.weightOf(other) + added;
      if (theirs > 0) other.tookOn = (other.tookOn ?? 0) + added * theirs;
      this.weightHook?.(other, added);
      this.weightsVersion++;
      this.changedGroup(other.group);
      other.wagesMinorYear = this.wagesOf(other);
    }
    return 0;
  }

  /** A household still counted, by id. */
  liveHousehold(id: string): CountedHousehold | undefined {
    const ix = this.householdOf.get(id);
    const h = ix === undefined ? undefined : this.households[ix];
    return h && !h.gone ? h : undefined;
  }

  /** The ids of a household's counted members. */
  memberIdsOf(h: CountedHousehold): PersonId[] {
    return this.countedMembers(h).map((m) => this.ids[m]!);
  }

  /** Counted members of a household (the ones not filled in, dead or moved). */
  countedMembers(h: CountedHousehold): number[] {
    return h.members.filter((m) => this.isCounted(m));
  }

  /** Every household still counted, in record order. */
  *liveHouseholds(): Iterable<CountedHousehold> {
    for (const h of this.households) if (!h.gone) yield h;
  }

  /**
   * A counted member as a person record, built from the columns now. Its
   * traits are read in place (`packed`) for readers that only look values
   * up; a record that becomes a full person takes a plain copy.
   */
  personInput(
    member: number,
    traits: "plain" | "packed" = "plain",
  ): PersonInput {
    stopgap(COUNTED_VIEWS_STOPGAP);
    const h = this.households[this.household[member]!]!;
    const familyIds: PersonId[] = [];
    const kin = h.kin;
    for (let i = 0; i < kin.length; i += 2) {
      if (kin[i] === member) familyIds.push(this.ids[kin[i + 1]!]!);
      else if (kin[i + 1] === member) familyIds.push(this.ids[kin[i]!]!);
    }
    if (familyIds.length > 1) familyIds.sort();
    const placeId = this.strings[this.placeIx[member]!]!;
    const looks: Record<string, string> = {};
    const gender = this.genderIx[member]!,
      pronouns = this.pronounsIx[member]!,
      recipe = this.recipeIx[member]!,
      origin = this.originIx[member],
      appearance = this.appearance[member];
    if (gender) looks.gender = this.strings[gender]!;
    if (pronouns) looks.pronouns = this.strings[pronouns]!;
    if (appearance) looks.appearanceSeed = appearance;
    if (recipe) looks.recipeVersion = this.strings[recipe]!;
    if (origin) looks.origin = this.strings[origin]!;
    for (const key of ROLE_KEYS) {
      const at = this.roleIx[key]?.[member];
      if (at) looks[key] = this.strings[at]!;
    }
    const person: PersonInput = {
      id: this.ids[member]!,
      givenName: this.given[member]!,
      familyName: this.family[member]!,
      birthDate: this.born[member]! as IsoDate,
      placeId,
      householdId: h.id,
      tier: (this.strings[this.tierIx[member]!] ||
        "weekly") as PersonInput["tier"],
      traits:
        traits === "plain"
          ? this.traitRecord(member)
          : this.packedTraits(member),
      liquidMinor: this.liquid[member]!,
      livingCostDailyMinor: this.living[member]!,
      source: h.source,
      familyIds,
      knownIds: [],
      looks,
      pastFacts: [],
    };
    const county = this.countyIx[member]!;
    if (county) person.countyId = this.strings[county]!;
    const traitSource = this.traitSourceByPlace.get(placeId);
    if (traitSource) person.sharedTraitSource = traitSource;
    const jobId = this.jobId[member];
    if (jobId) person.jobId = jobId;
    return person;
  }

  /** A household as the record readers of the old per-person counts expect. */
  householdView(h: CountedHousehold): ResidentHouseholdRecord {
    return new HouseholdView(this, h);
  }

  /**
   * Pack a household record (the opening's, a newcomer's, a returning one's)
   * into the store. A group-quarters room keeps its type and holds its home
   * as `group`, whatever tenure the caller read.
   */
  addHousehold(
    record: ResidentHouseholdRecord,
    facts: {
      tenure: Tenure;
      unplacedWorkers: number;
      /** Real households this record stands for (omit for one). */
      weight?: number;
    },
  ): CountedHousehold {
    const prior = this.householdOf.get(record.household.id);
    // A household filled in and later returned to the counts comes back
    // under its own id, as a new entry.
    if (prior !== undefined && !this.households[prior]!.gone)
      throw new Error(`Duplicate counted household: ${record.household.id}`);
    const index = this.households.length;
    const members = record.people.map((person) =>
      this.addMember(person, index),
    );
    const position = new Map(record.people.map((p, i) => [p.id, members[i]!]));
    const kin: number[] = [];
    for (const person of record.people)
      for (const other of person.familyIds) {
        const a = position.get(person.id)!,
          b = position.get(other);
        if (b !== undefined && a < b) kin.push(a, b);
      }
    const wages = record.jobs
      .filter((job) => job.endsAt === undefined)
      .reduce((n, job) => n + jobYearMinor(job), 0);
    const incomeContracts = record.contracts.filter(
      (row) => row.recipientIncome,
    );
    const retirement = incomeContracts.reduce(
      (n, row) => n + awardYearMinor(row),
      0,
    );
    const h: CountedHousehold = {
      index,
      id: record.household.id,
      placeId: record.household.placeId,
      group: -1,
      members,
      kin,
      partners: record.partners.flatMap((pair) =>
        pair.map((id) => {
          const member = position.get(id);
          if (member === undefined)
            throw new Error(`A partner outside ${record.household.id}: ${id}`);
          return member;
        }),
      ),
      jobs: [...record.jobs],
      workCommitments: [...record.workCommitments],
      incomeContracts,
      source: record.household.source,
      wagesMinorYear: Math.round(wages),
      retirementMinorYear: Math.round(retirement),
      unplacedWorkers: facts.unplacedWorkers,
      tenure: record.household.quarters ? "group" : facts.tenure,
      ...(record.household.quarters
        ? { quarters: record.household.quarters }
        : {}),
      ...(facts.weight !== undefined && facts.weight !== 1
        ? { weight: facts.weight }
        : {}),
      ...(record.household.since ? { since: record.household.since } : {}),
      ...(record.household.shape ? { shape: record.household.shape } : {}),
      ...(record.household.employment
        ? { employment: record.household.employment }
        : {}),
    };
    // One returning to the counts still speaks for those it did before it was met.
    const before = prior === undefined ? undefined : this.households[prior]!;
    if (before?.members.some((m) => this.state[m] === MemberState.Filled))
      if (before.tookOn !== undefined) h.tookOn = before.tookOn;
    this.households.push(h);
    this.householdOf.set(h.id, index);
    return h;
  }

  /** Put a household in the group its facts key it to today. */
  regroup(h: CountedHousehold, key: GroupKey): void {
    this.version++;
    this.changedGroup(h.group);
    if (h.group >= 0) this.groups[h.group]!.households.delete(h.index);
    const group = this.group(key);
    group.households.add(h.index);
    h.group = group.index;
    this.changedGroup(h.group);
  }

  /** Take a household out of the counts (filled in, moved away or emptied). */
  retire(h: CountedHousehold, state: MemberState): void {
    this.version++;
    this.membersVersion++;
    this.touch(h);
    for (const m of h.members)
      if (this.state[m] === MemberState.Counted) this.state[m] = state;
    if (h.group >= 0) this.groups[h.group]!.households.delete(h.index);
    h.gone = true;
  }
}

/** A household seen as the old per-person record, its people built on first read. */
class HouseholdView implements ResidentHouseholdRecord {
  constructor(
    private readonly store: CountedStore,
    private readonly h: CountedHousehold,
  ) {}
  get household(): HouseholdInput {
    return {
      id: this.h.id,
      placeId: this.h.placeId,
      memberIds: this.store
        .countedMembers(this.h)
        .map((m) => this.store.ids[m]!),
      source: this.h.source,
      ...(this.h.quarters ? { quarters: this.h.quarters } : {}),
      ...(this.h.since ? { since: this.h.since } : {}),
      ...(this.h.shape ? { shape: this.h.shape } : {}),
      ...(this.h.employment ? { employment: this.h.employment } : {}),
    };
  }
  get people(): readonly PersonInput[] {
    return this.store.peopleOf(this.h);
  }
  get partners(): readonly (readonly [PersonId, PersonId])[] {
    return this.store.partnersOf(this.h);
  }
  get jobs(): readonly JobInput[] {
    return this.h.jobs;
  }
  get workCommitments(): readonly WorkCommitmentInput[] {
    return this.h.workCommitments;
  }
  get contracts(): readonly FinanceContractInput[] {
    return this.h.incomeContracts;
  }
}

/** The counted households as a read-only map by household id (readers of the old records). */
export class CountedHouseholdMap implements ReadonlyMap<
  string,
  ResidentHouseholdRecord
> {
  constructor(private readonly store: CountedStore) {}
  get size(): number {
    let n = 0;
    for (const h of this.store.liveHouseholds()) n += h.gone ? 0 : 1;
    return n;
  }
  private live(id: string): CountedHousehold | undefined {
    const ix = this.store.householdOf.get(id);
    const h = ix === undefined ? undefined : this.store.households[ix];
    return h && !h.gone ? h : undefined;
  }
  get(id: string): ResidentHouseholdRecord | undefined {
    const h = this.live(id);
    return h ? this.store.householdView(h) : undefined;
  }
  has(id: string): boolean {
    return this.live(id) !== undefined;
  }
  *entries(): MapIterator<[string, ResidentHouseholdRecord]> {
    for (const h of this.store.liveHouseholds())
      yield [h.id, this.store.householdView(h)];
  }
  *keys(): MapIterator<string> {
    for (const h of this.store.liveHouseholds()) yield h.id;
  }
  *values(): MapIterator<ResidentHouseholdRecord> {
    for (const h of this.store.liveHouseholds())
      yield this.store.householdView(h);
  }
  [Symbol.iterator](): MapIterator<[string, ResidentHouseholdRecord]> {
    return this.entries();
  }
  forEach(
    fn: (
      value: ResidentHouseholdRecord,
      key: string,
      map: ReadonlyMap<string, ResidentHouseholdRecord>,
    ) => void,
  ): void {
    for (const [key, value] of this.entries()) fn(value, key, this);
  }
}

/** Counted person id to household id (readers of the old index). */
export class CountedPersonHouseholdMap implements ReadonlyMap<
  PersonId,
  string
> {
  constructor(private readonly store: CountedStore) {}
  get size(): number {
    let n = 0;
    for (let m = 0; m < this.store.memberCount; m++)
      if (this.store.isCounted(m)) n++;
    return n;
  }
  get(id: PersonId): string | undefined {
    const m = this.store.countedMember(id);
    return m === undefined
      ? undefined
      : this.store.households[this.store.household[m]!]!.id;
  }
  has(id: PersonId): boolean {
    return this.store.countedMember(id) !== undefined;
  }
  *entries(): MapIterator<[PersonId, string]> {
    for (let m = 0; m < this.store.memberCount; m++)
      if (this.store.isCounted(m))
        yield [
          this.store.ids[m]!,
          this.store.households[this.store.household[m]!]!.id,
        ];
  }
  *keys(): MapIterator<PersonId> {
    for (const [key] of this.entries()) yield key;
  }
  *values(): MapIterator<string> {
    for (const [, value] of this.entries()) yield value;
  }
  [Symbol.iterator](): MapIterator<[PersonId, string]> {
    return this.entries();
  }
  forEach(
    fn: (
      value: string,
      key: PersonId,
      map: ReadonlyMap<PersonId, string>,
    ) => void,
  ): void {
    for (const [key, value] of this.entries()) fn(value, key, this);
  }
}

/** The store as plain data for a snapshot, and back. */
export function encodeStore(store: CountedStore): unknown {
  return {
    ...Object.fromEntries(
      Object.entries(store).filter(
        ([key]) =>
          ![
            "state",
            "traits",
            "exactTraits",
            "hasExact",
            "traitView",
            "traitViews",
            "peopleViews",
            "factsViews",
            // An engine's hook, installed again when the engine restores.
            "weightHook",
            // Cache keys, not state: a restored store starts its own count.
            "version",
            "membersVersion",
            "weightsVersion",
          ].includes(key),
      ),
    ),
    state: [...store.state.subarray(0, store.memberCount)],
    traits: [
      ...store.traits.subarray(0, store.memberCount * store.traitNames.length),
    ],
    exactTraits: [...store.exactTraits].map(([member, values]) => [
      member,
      [...values],
    ]),
    households: store.households.map((h) => ({ ...h })),
    groups: store.groups.map((g) => ({ ...g, households: [...g.households] })),
  };
}

export function decodeStore(data: unknown): CountedStore {
  const raw = data as Record<string, unknown> & {
    state: number[];
    traits: number[];
    exactTraits?: [number, number[]][];
    groups: (Omit<CountedGroup, "households"> & { households: number[] })[];
  };
  const store = new CountedStore();
  for (const [key, value] of Object.entries(raw)) {
    if (
      [
        "state",
        "traits",
        "exactTraits",
        "hasExact",
        "groups",
        "traitView",
        "traitViews",
        "version",
        "weightHook",
      ].includes(key)
    )
      continue;
    (store as unknown as Record<string, unknown>)[key] = value;
  }
  store.state = Uint8Array.from(raw.state);
  store.traits = Int8Array.from(raw.traits);
  for (const [member, values] of raw.exactTraits ?? [])
    store.exactTraits.set(member, Float64Array.from(values));
  store.hasExact = store.exactTraits.size > 0;
  (store as unknown as { groups: CountedGroup[] }).groups = raw.groups.map(
    (g) => ({ ...g, households: new Set(g.households) }),
  );
  return store;
}
