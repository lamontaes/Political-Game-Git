// Advanced start: every person who holds an office the world runs (the
// town's, its state's and the federal ones), read from the offices module's
// serving terms, for the "play as" picker.
import { governmentProperName } from "../core2/government-proper-name";
import { coreAPI } from "../core2/state";
import {
  OFFICES_MODULE_ID,
  isOutsideOffice,
  officeById,
  servingTerms,
} from "../core2/modules/offices";
import type { CoreState } from "../core2/types";

/** Nearest first: the town's own government, then the county's, the state's and the nation's. */
const NEAREST: Readonly<Record<string, number>> = {
  city: 0,
  township: 0,
  county: 1,
  state: 2,
  federal: 3,
};
function nearness(level: string): number {
  const rank = NEAREST[level];
  if (rank === undefined) throw new Error(`No place in the list for ${level}`);
  return rank;
}

/** The people holding an office now: who, their office and the body it sits in. */
export function officeholders(core: CoreState) {
  if (!core.modules.has(OFFICES_MODULE_ID)) return [];
  const api = coreAPI(core);
  const seen = new Set<string>();
  return servingTerms(api)
    .filter((term) => term.personId)
    .flatMap((term) => {
      const personId = term.personId!;
      // One row a person: the first office they hold.
      if (seen.has(personId)) return [];
      const office = officeById(api, term.officeId);
      if (!office?.title) return [];
      // Another state's chambers and governor are held as results only: their
      // state's laws and budgets are not run in this world, so stepping in
      // gave an office with nothing in force and nothing to write a bill
      // about. Play as offers the town's, its state's and the federal offices.
      if (isOutsideOffice(api, office)) return [];
      seen.add(personId);
      return [
        {
          personId,
          termId: term.id,
          name: `${term.identity.givenName} ${term.identity.familyName}`,
          party: term.party,
          title: office.title,
          level: office.level,
          // The government by its place record's proper name ("City of McCall").
          government: office.governmentName
            ? governmentProperName(
                office.governmentName,
                office.jurisdiction ?? "",
              )
            : "",
        },
      ];
    })
    .sort(
      (a, b) =>
        nearness(a.level) - nearness(b.level) ||
        a.government.localeCompare(b.government) ||
        a.title.localeCompare(b.title) ||
        a.name.localeCompare(b.name),
    );
}
