// The People map: everyone you know around you, each with what they are to
// you, the group that colors their line, and who else on the map is their
// family. It only reads records.
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import { currentCloseness, familyFactsOf } from "../core2/closeness";
import { ageOn } from "../core2/counted-groups";
import { personWorkOf } from "../core2/person-work";
import { corePlaceByJurisdictionId } from "../core2/place-lookup";
import { fullName } from "../english/said-as";
import { faceOf } from "./scene";
import { facePlace } from "./government";
import { relationWord } from "./words";
import controls from "./data/controls.json";

export type MapGroup = "home" | "family" | "work" | "town";
/** The order the groups stand in around the player. */
const AROUND: readonly MapGroup[] = ["family", "town", "work", "home"];

export function peopleMap(core: CoreState, playerId: string) {
  const player = core.people.get(playerId as PersonId);
  if (!player) throw new Error("No such person.");
  const labels = controls.peopleMap;
  const adult = coreAPI(core).parameter("votingAge");
  // A child has no face: the name only.
  const faceFor = (id: string) =>
    ageOn(core.people.get(id as PersonId)!.birthDate, core.date) < adult
      ? null
      : faceOf(core, id, facePlace(core, playerId));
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
  const kin = familyFactsOf(player);
  const employerOf = (id: string) => {
    const jobId = core.people.get(id as PersonId)?.jobId;
    const job = jobId ? core.jobs.get(jobId) : undefined;
    return job && !job.endsAt ? job.organizationId : undefined;
  };
  const mine = employerOf(playerId);
  const ids = [...new Set<string>([...home, ...ties.keys()])].filter(
    (id) => id !== playerId && core.people.get(id as PersonId)?.alive,
  );
  const shown = new Set(ids);
  // The town's name without its state, as drawn.
  const townOf = (placeId: string) => {
    const name = corePlaceByJurisdictionId(placeId as never)?.displayName;
    if (!name) throw new Error(`No name for the place ${placeId}.`);
    return name.split(",")[0]!.trim();
  };
  const people = ids.map((id) => {
    const person = core.people.get(id as PersonId)!;
    const tie = ties.get(id as PersonId);
    const relation = relationWord(core, id, kin.get(id as PersonId)?.relation);
    const worksHere = mine !== undefined && employerOf(id) === mine;
    const group: MapGroup = home.has(id as PersonId)
      ? "home"
      : relation || tie?.kind === "family"
        ? "family"
        : worksHere || tie?.kind === "coworker"
          ? "work"
          : "town";
    const office = personWorkOf(core, id).offices[0];
    const label = relation
      ? labels.myRelation.replace("{relation}", relation)
      : group === "home"
        ? labels.livesWithMe
        : office
          ? office.bodyName
            ? labels.onBody.replace("{body}", office.bodyName)
            : office.title
          : group === "work"
            ? worksHere
              ? labels.worksWithMe
              : labels.workedWithMe
            : labels.livesIn.replace("{place}", townOf(person.placeId));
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
