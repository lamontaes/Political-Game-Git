/**
 * P15 part 4: grief after a death, and how long each person carries it.
 *
 * Owner's ruling (October 10, 2026): each person carries their own emotional
 * resilience, and grief's pull toward rest and family fades by it. Here a
 * relative's grief starts at their closeness to the person who died and
 * halves every half-life of their own, and the half-life is read from them:
 * longer for one who broods, shorter for one who is calm, and longer the
 * closer they were to the one lost. Nothing is rolled when someone dies, and
 * no published share of mourners is read: Bonanno et al.'s resilient and
 * chronic patterns are a band the strengths are checked against in
 * tests/src/core2/grief.test.ts.
 */
import { daysBetweenText } from "./kernel/dates";
import { pairKey } from "./kernel/ids";
import { currentCloseness } from "./closeness";
import data from "./data/grief.json" with { type: "json" };
import { extendData } from "./data";
import type {
  CoreAPI,
  CoreData,
  CoreEventInput,
  IsoDate,
  PersonState,
  ReasonBinding,
} from "./types";

export const GRIEF = data;

export interface Bereavement {
  eventId: string;
  deceasedId: string;
  date: IsoDate;
  /** Grief at the death: closeness to the person who died, 0 to 1. */
  grief: number;
}

const bereavements = new WeakMap<object, Map<string, Bereavement[]>>();

function byPerson<T>(store: WeakMap<object, Map<string, T>>, key: object) {
  let rows = store.get(key);
  if (!rows) {
    rows = new Map();
    store.set(key, rows);
  }
  return rows;
}

/** A trait read on its two-sided scale, held in -1..1. */
function facet(api: CoreAPI, person: Readonly<PersonState>, key: string) {
  const value =
    (person.traits[key] ?? api.parameter("zero")) / api.parameter("traitScale");
  return Math.min(
    api.parameter("one"),
    Math.max(api.parameter("negativeOne"), value),
  );
}

/**
 * The person's grief half-life in days for a loss they were this close to:
 * the center moved on the log scale by how much they brood, how calm they
 * are and how close they were to the one who died.
 */
export function griefHalfLifeDays(
  api: CoreAPI,
  person: Readonly<PersonState>,
  closeness: number,
): number {
  api.stopgap(GRIEF.stopgapId);
  return (
    api.parameter("griefHalfLifeCenterDays") *
    Math.exp(
      api.parameter("griefLogPerBrooding") *
        facet(api, person, "personality-v1:facet-brooding") -
        api.parameter("griefLogPerCalm") *
          facet(api, person, "personality-v1:facet-calm") +
        api.parameter("griefLogPerCloseness") * closeness,
    )
  );
}

/** A death reaches each relative who learns of it with grief equal to their closeness. */
export function recordDeath(
  api: CoreAPI,
  event: CoreEventInput,
  learnedBy: readonly string[],
): void {
  if (!GRIEF.deathEventKinds.includes(event.kind)) return;
  api.stopgap(GRIEF.stopgapId);
  const store = byPerson(bereavements, api.state);
  for (const deceasedId of event.personIds)
    for (const id of learnedBy) {
      if (id === deceasedId) continue;
      const person = api.state.people.get(id);
      if (!person?.alive || !person.familyIds.has(deceasedId)) continue;
      const tie = api.state.relationships.get(pairKey(id, deceasedId));
      if (!tie) continue;
      const rows = store.get(id) ?? [];
      rows.push({
        eventId: event.id,
        deceasedId,
        date: event.date,
        grief: currentCloseness(api.state, tie),
      });
      store.set(id, rows);
    }
}

/** Today's grief, summed over the person's losses and at most 1. */
export function griefToday(
  api: CoreAPI,
  person: Readonly<PersonState>,
): { grief: number; sourceIds: string[] } {
  const rows = bereavements.get(api.state)?.get(person.id);
  if (!rows?.length) return { grief: api.parameter("zero"), sourceIds: [] };
  let grief = api.parameter("zero");
  for (const row of rows)
    grief +=
      row.grief *
      api.parameter("two") **
        (-daysBetweenText(row.date, api.state.date) /
          griefHalfLifeDays(api, person, row.grief));
  return {
    grief: Math.min(api.parameter("one"), grief),
    sourceIds: rows.map((row) => row.eventId),
  };
}

/**
 * The acts grief bears on carry its reason only when the people module, which
 * provides it, is loaded; createLifeCore adds them, as drives add theirs.
 */
export function withGrief(base: CoreData): CoreData {
  const byAction = new Map<string, ReasonBinding[]>();
  for (const row of GRIEF.bindings)
    byAction.set(row.actionId, [
      ...(byAction.get(row.actionId) ?? []),
      row.binding as ReasonBinding,
    ]);
  return extendData(base, {
    actions: base.actions
      .filter((action) => byAction.has(action.id))
      .map((action) => ({
        ...action,
        reasonBindings: [
          ...(action.reasonBindings ?? []).filter(
            (binding) =>
              !byAction.get(action.id)!.some((row) => row.id === binding.id),
          ),
          ...byAction.get(action.id)!,
        ],
      })),
  });
}
