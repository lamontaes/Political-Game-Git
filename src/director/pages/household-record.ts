import { familyFactsOf } from "../../core2/closeness";
import { ageOnDate } from "../../core2/kernel/dates";
import type { PersonId } from "../../core2/types";
import { tieSide } from "../relation-facts";
import { addressPoints } from "../opening-facts";
import { coreAPI } from "../../core2/state";
import { viewOf, viewOn } from "../../core2/modules/views";
import type { PageMoment } from "./page-world";

export function inYears(
  { core, themId, at }: PageMoment,
  min: number,
  max: number,
) {
  const birth = themId && core.people.get(themId)?.birthDate;
  if (!birth || birth > at.date) return;
  const age = ageOnDate(birth, at.date);
  return Number.isFinite(age) ? age >= min && age <= max : undefined;
}
export function sibling({ core, playerId, themId }: PageMoment) {
  const me = core.people.get(playerId),
    p = themId && core.people.get(themId);
  if (!me || !p || p === me) return;
  const kin = familyFactsOf(me).get(p.id) ?? familyFactsOf(p).get(me.id);
  return kin && kin.relation === "sibling";
}
export function siblingOrFriend(m: PageMoment) {
  if (sibling(m)) return true;
  const { core, playerId, themId } = m;
  if (
    themId &&
    core.people.has(themId) &&
    core.people.has(playerId) &&
    tieSide(core, themId, playerId)?.side === "friend"
  )
    return true;
  // Absence of a friend entry doesn't establish a negative.
  return undefined;
}
export function friendName({ core, themId, playerId }: PageMoment) {
  if (!themId || !core.people.has(themId)) return;
  const ids = new Set<PersonId>();
  for (const key of core.relationshipsByPerson.get(themId) ?? []) {
    const r = core.relationships.get(key);
    if (
      r?.actorId === themId &&
      r.otherId !== playerId &&
      core.people.get(r.otherId)?.alive &&
      tieSide(core, themId, r.otherId)?.side === "friend"
    )
      ids.add(r.otherId);
  }
  const [id] = ids;
  return ids.size === 1 && id
    ? core.people.get(id)?.givenName || undefined
    : undefined;
}
export function alone({ core, playerId, at }: PageMoment) {
  const me = core.people.get(playerId);
  if (!me || core.date !== at.date) return;
  const ids = core.households.get(me.householdId)?.memberIds;
  return ids?.includes(playerId) ? ids.length === 1 : undefined;
}
export function motherDead({ core, playerId, at }: PageMoment) {
  const me = core.people.get(playerId);
  if (!me || core.date !== at.date) return;
  const mothers = [...familyFactsOf(me)]
    .filter(([, k]) => k.relation === "parent")
    .map(([id]) => core.people.get(id))
    .filter((p) => p?.looks?.gender === "female");
  const alive = mothers[0]?.alive;
  return mothers.length === 1 && typeof alive === "boolean"
    ? !alive
    : undefined;
}
// A preassigned witness is not evidence of playback. Only a closed, matching
// personal record distinguishes completion from stopping partway through.
export function watched(
  { core, recordId: id, at, opening }: PageMoment,
  person: PersonId,
) {
  if (!id || !core.people.has(person)) return;
  const event = core.durableLog.get(id);
  if (
    event?.kind !== "president.address" ||
    event.date > at.date ||
    !event.facts?.["address:said"] ||
    (opening &&
      (opening.id !== id ||
        opening.date !== event.date ||
        opening.president.id !== event.facts["address:president"]))
  )
    return;
  const memory = core.knowledgeByPerson.get(person);
  const value = (key: string) => {
    const r = memory?.get(key);
    return r?.sourceId === id ? r.value : undefined;
  };
  const prefix = "broadcast:" + id + ":",
    n = value(prefix + "count");
  if (
    !n ||
    !/^[1-9]\d*$/.test(n) ||
    value(prefix + "ended") !== n ||
    !value(prefix + n)
  )
    return;
  const present = event.witnessIds?.includes(person);
  const said = value("address:said");
  if (
    present &&
    said === event.facts["address:said"] &&
    value("event:" + id + ":experienced") === id
  )
    return true;
  if (present === false && !said && !value("event:" + id + ":experienced"))
    return false;
  return undefined;
}
export function noView(m: PageMoment) {
  const { core, themId, opening, playerId } = m;
  if (!opening || !themId || !watched(m, playerId) || !watched(m, themId))
    return;
  const points = addressPoints(opening);
  if (!points.length) return;
  const api = coreAPI(core);
  const lean = viewOf(api, themId)?.lean;
  if (
    points.some(
      (p) =>
        p.kind !== "year" &&
        lean !== undefined &&
        viewOn(api, themId, p.question, lean) !== 0,
    )
  )
    return false;
  if (points.every((p) => p.kind !== "year")) return true;
  return undefined;
}
