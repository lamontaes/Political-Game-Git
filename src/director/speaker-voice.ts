/**
 * The way a person talks, out of the twelve on the writers' page V001. It
 * comes from their own traits (src/director/data/voices.json) the first time they say one
 * of the writers' lines, and it's kept for life. Two people in one home or at
 * one workplace don't share a way while there's another to take.
 */
import { ageOnDate } from "../core2/kernel/dates";
import { P } from "../core2/parameters";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId, PersonState } from "../core2/types";
import table from "./data/voices.json" with { type: "json" };
import { TALKS_MODULE_ID } from "./talks";

const { zero, one, two } = P;
const TRAIT = "people-mind-v1:";
interface Way {
  readonly voice: number;
  readonly leans: Readonly<Partial<Record<string, number>>>;
  readonly upToAge?: number;
}
const WAYS = table.ways as readonly Way[];

interface VoiceRow {
  readonly id: PersonId;
  readonly voice: number;
}
const kept = (core: Readonly<CoreState>) =>
  coreAPI(core as CoreState)
    .moduleState(TALKS_MODULE_ID)
    .table("voices");

const employerOf = (core: Readonly<CoreState>, person: PersonState) =>
  person.jobId ? core.jobs.get(person.jobId)?.organizationId : undefined;

/** How far a person's traits are from a way of talking; none is a perfect fit. */
function distance(person: PersonState, way: Way): number {
  const leans = Object.entries(way.leans);
  const apart = leans.reduce((sum, [trait, lean]) => {
    // A trait runs from -2 to 2 on a person's record, and a lean from -1 to 1.
    const own = (person.traits[TRAIT + trait] ?? zero) / two;
    return sum + (own - lean!) ** two;
  }, zero);
  return apart / leans.length;
}

/** The way somebody talks: the one kept for them, or the one they'd take now. */
export function speakerVoice(core: Readonly<CoreState>, id: PersonId): number {
  const person = core.people.get(id);
  if (!person) throw new Error("Nobody is there to talk.");
  const rows = kept(core);
  const own = rows.get(id) as unknown as VoiceRow | undefined;
  if (own) return own.voice;
  const work = employerOf(core, person);
  const near = new Map<number, number>();
  for (const row of rows.rows() as unknown as VoiceRow[]) {
    const other = core.people.get(row.id);
    if (
      other?.alive &&
      (other.householdId === person.householdId ||
        (work && employerOf(core, other) === work))
    )
      near.set(row.voice, (near.get(row.voice) ?? zero) + one);
  }
  const age = ageOnDate(person.birthDate, core.date);
  // Fewest beside them who talk that way first, and then the closest fit.
  return WAYS.filter((way) => way.upToAge === undefined || age <= way.upToAge)
    .map((way) => ({
      voice: way.voice,
      shared: near.get(way.voice) ?? zero,
      apart: distance(person, way),
    }))
    .reduce((best, way) =>
      way.shared < best.shared ||
      (way.shared === best.shared && way.apart < best.apart)
        ? way
        : best,
    ).voice;
}

/** Keeps the way somebody talks, once they've said something. */
export function keepVoice(core: CoreState, id: PersonId): void {
  if (!kept(core).get(id))
    kept(core).put({ id, voice: speakerVoice(core, id) });
}
