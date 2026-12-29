// The People map: everyone you know around you, each with what they are to
// you, the group that colors their line, and who else on the map is their
// family. It only reads records.
import type { CoreState, PersonId } from "../core2/types";
import { currentCloseness, familyFactsOf } from "../core2/closeness";
import { personWorkOf } from "../core2/person-work";
import {
  corePlaceByJurisdictionId,
  coreStateKeyOfJurisdictionId,
  coreStateName,
} from "../core2/place-lookup";
import { stateInSentence } from "../director/words";
import { fullName } from "../english/said-as";
import { faceOf } from "./scene";
import { facePlace } from "./government";
import { relationWord } from "./words";
import controls from "./data/controls.json";

export type MapGroup = "home" | "family" | "work" | "town";
/** The order the groups stand in around the player. */
const AROUND: readonly MapGroup[] = ["family", "town", "work", "home"];

/** A place by name: a town with its state, or a state on its own. */
export function jurisdictionName(
  jurisdiction: string | undefined,
): string | null {
  if (!jurisdiction || jurisdiction === "US") return null;
  const place = corePlaceByJurisdictionId(jurisdiction as never);
  if (place) return place.displayName;
  const state = coreStateKeyOfJurisdictionId(jurisdiction);
  const name = coreStateName((state ?? jurisdiction).replace(/^US-/, ""));
  return name ? stateInSentence(name) : null;
}

/** The town's name without its state, as drawn. */
function townOf(jurisdiction: string): string {
  const name = jurisdictionName(jurisdiction);
  if (!name) throw new Error(`No name for the place ${jurisdiction}.`);
  return name.split(",")[0]!.trim();
}

/** A House or a Senate is sat in; a council, a board or a commission is sat on. */
const SAT_ON = /\b(council|board|commission|committee|court)\b/i;

/**
 * What one living person is to the player, in the words under their name,
 * and the group that colors their line. Every page that says it reads this.
 */
export function whatTheyAreTo(
  core: CoreState,
  playerId: string,
  otherId: string,
): { readonly group: MapGroup; readonly label: string } {
  const player = core.people.get(playerId as PersonId)!;
  const person = core.people.get(otherId as PersonId)!;
  const labels = controls.peopleMap;
  const kind = [...(core.relationshipsByPerson.get(player.id) ?? [])]
    .map((id) => core.relationships.get(id))
    .find(
      (row) => row && (row.actorId === otherId || row.otherId === otherId),
    )?.kind;
  const home = core.households
    .get(player.householdId)
    ?.memberIds.includes(person.id);
  const relation = relationWord(
    core,
    otherId,
    familyFactsOf(player).get(person.id)?.relation,
  );
  const mine = personWorkOf(core, playerId).job?.organizationId;
  const work = personWorkOf(core, otherId);
  const worksHere = mine !== undefined && work.job?.organizationId === mine;
  const group: MapGroup = home
    ? "home"
    : relation || kind === "family"
      ? "family"
      : worksHere || kind === "coworker"
        ? "work"
        : "town";
  const office = work.offices[0];
  const label = relation
    ? labels.myRelation.replace("{relation}", relation)
    : home
      ? labels.livesWithMe
      : office
        ? office.bodyName
          ? (SAT_ON.test(office.bodyName)
              ? labels.onBody
              : labels.inBody
            ).replace("{body}", office.bodyName)
          : office.title
        : group === "work"
          ? worksHere
            ? labels.worksWithMe
            : labels.workedWithMe
          : labels.livesIn.replace("{place}", townOf(person.placeId));
  return { group, label };
}

export function peopleMap(core: CoreState, playerId: string) {
  const player = core.people.get(playerId as PersonId);
  if (!player) throw new Error("No such person.");
  // faceOf gives a child none: the name only.
  const faceFor = (id: string) => faceOf(core, id, facePlace(core, playerId));
  const ties = new Map(
    [...(core.relationshipsByPerson.get(playerId as PersonId) ?? [])]
      .map((id) => core.relationships.get(id))
      .filter((row) => row !== undefined)
      .map((row) => [
        row.actorId === playerId ? row.otherId : row.actorId,
        row,
      ]),
  );
  const home = new Set(
    core.households.get(player.householdId)?.memberIds ?? [],
  );
  const ids = [...new Set<string>([...home, ...ties.keys()])].filter(
    (id) => id !== playerId && core.people.get(id as PersonId)?.alive,
  );
  const shown = new Set(ids);
  const people = ids.map((id) => {
    const person = core.people.get(id as PersonId)!;
    const tie = ties.get(id as PersonId);
    const { group, label } = whatTheyAreTo(core, playerId, id);
    const theirs = familyFactsOf(person);
    return {
      personId: id,
      name: fullName(person),
      label,
      group,
      face: faceFor(id),
      kin: [...theirs.keys()].filter((other) => shown.has(other)),
      closeness: tie ? currentCloseness(core, tie) : 0,
    };
  });
  // Home and family first where there is not room for everyone, then closest.
  const near = (group: MapGroup) =>
    group === "home" ? 2 : group === "family" ? 1 : 0;
  people.sort(
    (a, b) => near(b.group) - near(a.group) || b.closeness - a.closeness,
  );
  return {
    me: { personId: playerId, name: fullName(player), face: faceFor(playerId) },
    around: AROUND,
    people,
  };
}
