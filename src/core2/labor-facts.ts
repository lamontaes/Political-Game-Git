/**
 * The groups the jobs engine and the outcome web both read off a person's
 * records (mothers of young children, married women, people near
 * retirement), and the share of each group at work in a place. It imports
 * nothing that imports the web or the jobs engine back, so both can read it
 * without closing an import ring.
 */
import { ageOn, MemberState, type CountedStore } from "./counted-groups";
import type { HouseholdKind } from "./counted-groups";
import { parameter } from "./parameters";
import { residentsRuntime } from "./residents-reads";
import { stopgap } from "./stopgaps";
import type { CoreAPI, CoreState } from "./types";

export const JOBS_MODULE_ID = "jobs";
export const MOTHERS = "labor.mothers-participation";
export const MARRIED_WOMEN = "labor.married-women-participation";
export const OLDER_WORK = "labor.older-employment";
export const LOW_WAGE_JOBS = "labor.low-wage-jobs";

export interface LaborFacts {
  readonly age: number;
  readonly sex?: "female" | "male";
  readonly householdKind?: HouseholdKind;
  readonly incomeFifth?: number;
  readonly mother: boolean;
  readonly partnered: boolean;
  /** The person's id, for what is seeded on who they are (work authorization). */
  readonly id?: string;
}

interface Relative {
  readonly age: number;
  readonly partner?: boolean;
  readonly child?: boolean;
}

/** The groups a person's records put them in, from their relatives' ages and links. */
export function factsOf(
  age: number,
  sex: "female" | "male" | undefined,
  relatives: readonly Relative[],
  p: (key: string) => number,
  householdKind?: HouseholdKind,
  incomeFifth?: number,
): LaborFacts {
  const gap = parameter("minimumParentAgeAtBirth");
  const mother =
    sex === "female" &&
    relatives.some(
      (r) =>
        r.age < p("jobsMotherYoungChildYears") &&
        (r.child ?? age - r.age >= gap),
    );
  const partnered =
    sex === "female" &&
    age >= p("jobsAdultAge") &&
    relatives.some(
      (r) =>
        r.partner ??
        (r.age >= p("jobsAdultAge") && Math.abs(age - r.age) < gap),
    );
  return { age, sex, householdKind, incomeFifth, mother, partnered };
}

/** Full people's partner and child links, indexed once per link count. */
const LINKS = new WeakMap<
  CoreState,
  {
    size: number;
    partners: Map<string, string[]>;
    children: Map<string, string[]>;
  }
>();
function linksOf(c: CoreState) {
  let index = LINKS.get(c);
  if (!index || index.size !== c.familyLinks.size) {
    index = {
      size: c.familyLinks.size,
      partners: new Map(),
      children: new Map(),
    };
    const add = (map: Map<string, string[]>, id: string, other: string) =>
      map.set(id, [...(map.get(id) ?? []), other]);
    for (const link of c.familyLinks.values()) {
      const [a, b] = link.personIds;
      if (link.kind === "partner") {
        add(index.partners, a, b);
        add(index.partners, b, a);
      } else add(index.children, a, b);
    }
    LINKS.set(c, index);
  }
  return index;
}

/** A full person's groups, from the family links and the household they live in. */
export function fullFacts(
  api: CoreAPI,
  personId: string,
  p: (key: string) => number,
): LaborFacts | undefined {
  const c = api.state as CoreState;
  const person = c.people.get(personId);
  if (!person) return undefined;
  const age = ageOn(person.birthDate, c.date);
  const links = linksOf(c);
  const relatives: Relative[] = [];
  for (const id of links.children.get(personId) ?? []) {
    const child = c.people.get(id);
    if (child?.alive)
      relatives.push({
        age: ageOn(child.birthDate, c.date),
        child: true,
        partner: false,
      });
  }
  for (const id of links.partners.get(personId) ?? [])
    if (c.people.get(id)?.alive)
      relatives.push({ age: 99, child: false, partner: true });
  const members = c.households.get(person.householdId)?.memberIds ?? [];
  let adults = 0,
    kids = 0;
  for (const id of members) {
    const member = c.people.get(id);
    if (!member?.alive) continue;
    if (ageOn(member.birthDate, c.date) < p("jobsAdultAge")) kids++;
    else adults++;
  }
  const kind: HouseholdKind = kids
    ? "with-children"
    : adults > 1
      ? "adults"
      : "one-adult";
  const gender = person.looks?.gender;
  return {
    ...factsOf(
      age,
      gender === "female" || gender === "male" ? gender : undefined,
      relatives,
      p,
      kind,
    ),
    id: personId,
  };
}

/**
 * A counted member's groups. The counts keep family pairs without their kind
 * and no marital status, so a partner is an adult relative close in age and a
 * child a relative at least the youngest parent age younger.
 */
export function countedFacts(
  api: CoreAPI,
  store: CountedStore,
  member: number,
  p: (key: string) => number,
): LaborFacts {
  stopgap("SG-LABOR-counted-partner-proxy");
  const date = api.state.date;
  const h = store.households[store.household[member]!]!;
  const relatives: Relative[] = [];
  const kin = h.kin;
  for (let i = 0; i < kin.length; i += 2) {
    const other =
      kin[i] === member ? kin[i + 1]! : kin[i + 1] === member ? kin[i]! : -1;
    if (other < 0) continue;
    const state = store.state[other]!;
    if (state === MemberState.Dead || state === MemberState.Moved) continue;
    relatives.push({ age: ageOn(store.born[other]!, date) });
  }
  const gender = store.strings[store.genderIx[member]!];
  const group = store.groups[h.group];
  return {
    ...factsOf(
      ageOn(store.born[member]!, date),
      gender === "female" || gender === "male" ? gender : undefined,
      relatives,
      p,
      group?.kind,
      // A group-quarters room's income is no household's: no fifth.
      group?.quarters ? undefined : group?.incomeBand,
    ),
    id: store.ids[member]!,
  };
}

/** Whether a person's groups put them in the group a participation outcome keeps. */
export function inGroup(
  measure: string,
  facts: LaborFacts,
  p: (key: string) => number,
): boolean {
  if (measure === MOTHERS) return facts.mother;
  if (measure === MARRIED_WOMEN) return facts.partnered;
  return (
    facts.age >= p("jobsEarliestRetirementAge") &&
    facts.age < p("jobsFullRetirementAge")
  );
}
/**
 * The labor outcomes the web keeps, read off the records: the share of each
 * group at work (full people and counted members, a counted household
 * standing for its weight) and the share of jobs under the low-wage line.
 */
export function laborGroupShares(
  api: CoreAPI,
  placeId: string,
): Record<
  | "labor.mothers-participation"
  | "labor.married-women-participation"
  | "labor.older-employment"
  | "labor.low-wage-jobs",
  { readonly of: number; readonly at: number }
> {
  const c = api.state as CoreState,
    p = (key: string) => api.parameter(key);
  const out = {
    "labor.mothers-participation": { of: 0, at: 0 },
    "labor.married-women-participation": { of: 0, at: 0 },
    "labor.older-employment": { of: 0, at: 0 },
    "labor.low-wage-jobs": { of: 0, at: 0 },
  };
  // Participation is being at work or looking for work; older employment is being at work.
  const looking = new Set<string>(
    [
      ...(api
        .moduleState(JOBS_MODULE_ID)
        .table("seekers")
        .rows() as unknown as { personId: string }[]),
      ...(api
        .moduleState(JOBS_MODULE_ID)
        .table("countedSeekers")
        .rows() as unknown as { personId: string }[]),
    ].map((row) => row.personId),
  );
  const tally = (
    facts: LaborFacts,
    id: string,
    working: boolean,
    weight: number,
  ) => {
    for (const key of Object.keys(out).slice(0, 3))
      if (inGroup(key, facts, p)) {
        const row = out[key as keyof typeof out];
        row.of += weight;
        if (working || (key !== "labor.older-employment" && looking.has(id)))
          row.at += weight;
      }
  };
  const worked = new Set<string>();
  for (const job of c.jobs.values()) {
    if (job.endsAt !== undefined) continue;
    const person = c.people.get(job.personId);
    if (!person?.alive || person.placeId !== placeId) continue;
    worked.add(job.personId);
    out["labor.low-wage-jobs"].of += 1;
    if ((job.hourlyMinor ?? 0) < p("jobsLowWageLineHourlyMinor"))
      out["labor.low-wage-jobs"].at += 1;
  }
  for (const person of c.people.values())
    if (person.alive && person.placeId === placeId)
      tally(fullFacts(api, person.id, p)!, person.id, worked.has(person.id), 1);
  const rt = residentsRuntime(c);
  if (rt) {
    const working = new Set<string>();
    for (const [jobId, flow] of rt.wageFlowByJob) {
      const job = rt.jobs.get(jobId);
      if (job && !job.endsAt && !flow.endedAt) {
        working.add(job.personId);
        const place = rt.store.countedMember(job.personId);
        if (
          place !== undefined &&
          rt.store.strings[rt.store.placeIx[place]!] === placeId
        ) {
          // As many jobs as the counted job stands for.
          const w = rt.store.headsOfJob(
            rt.store.households[rt.store.household[place]!]!,
            jobId,
          );
          out["labor.low-wage-jobs"].of += w;
          if ((job.hourlyMinor ?? 0) < p("jobsLowWageLineHourlyMinor"))
            out["labor.low-wage-jobs"].at += w;
        }
      }
    }
    for (const h of rt.store.liveHouseholds()) {
      if (h.placeId !== placeId) continue;
      const w = rt.store.weightOf(h);
      for (const m of rt.store.countedMembers(h))
        tally(
          countedFacts(api, rt.store, m, p),
          rt.store.ids[m]!,
          working.has(rt.store.ids[m]!),
          w,
        );
    }
  }
  return out;
}
