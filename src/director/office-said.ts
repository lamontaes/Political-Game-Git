import { P } from "../core2/parameters";
import { coreAPI } from "../core2/state";
import { OFFICES_MODULE_ID } from "../core2/modules/offices";
import { ELECTIONS_MODULE_ID } from "../core2/modules/elections";
import type { CoreState } from "../core2/types";
import { memberOfBody, seatSaid } from "../english/name-words";

interface OfficeRow {
  readonly title: string;
  readonly seats?: number;
  readonly bodyName?: string | null;
  readonly level?: string;
}

/**
 * What a race's seat is called by whoever holds it where the body is named for
 * its members ("alderman" for a Board of Aldermen, "trustee" for a Board of
 * Trustees), from the contest's office record through the one member table
 * (`memberOfBody`); null where the body is named as a body ("City Council")
 * and the record's own title ("Council member") is the only name there is.
 */
export function raceMemberTitle(
  core: Readonly<CoreState>,
  contestId: string | null | undefined,
): string | null {
  if (
    !contestId ||
    !core.modules.has(ELECTIONS_MODULE_ID) ||
    !core.modules.has(OFFICES_MODULE_ID)
  )
    return null;
  const api = coreAPI(core as CoreState);
  const contest = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .get(contestId) as unknown as { officeId?: string } | undefined;
  const office = api
    .moduleState(OFFICES_MODULE_ID)
    .table("offices")
    .get(contest?.officeId ?? "") as unknown as
    { seats?: number; bodyName?: string | null } | undefined;
  return (office?.seats ?? P.one) > P.one
    ? memberOfBody(office?.bodyName)
    : null;
}

/**
 * The office a record is about, as it's said ("the city council seat"), with the record it
 * comes from: its contest's, else the office's own, else the title the record wrote. Null
 * when the record names none.
 */
export function officeSaid(
  core: Readonly<CoreState>,
  facts: Readonly<Record<string, unknown>>,
): { text: string; ids: string[] } | null {
  const api = coreAPI(core as CoreState);
  const offices = core.modules.has(OFFICES_MODULE_ID)
    ? api.moduleState(OFFICES_MODULE_ID).table("offices")
    : null;
  const contest =
    typeof facts.contestId === "string" && core.modules.has(ELECTIONS_MODULE_ID)
      ? (api
          .moduleState(ELECTIONS_MODULE_ID)
          .table("contests")
          .get(facts.contestId) as unknown as
          | {
              officeId: string;
              title: string;
              district: string | null;
              level?: string;
            }
          | undefined)
      : undefined;
  // A record names its office by the contest, else by the office's id (an
  // oath's record), else by the title the record wrote.
  const officeId =
    contest?.officeId ??
    (typeof facts.officeId === "string" ? facts.officeId : undefined) ??
    (typeof facts.office === "string" && facts.office.includes(":")
      ? facts.office
      : undefined);
  const office = officeId
    ? (offices?.get(officeId) as unknown as OfficeRow | undefined)
    : undefined;
  const title =
    contest?.title ??
    office?.title ??
    (typeof facts.office === "string" && !facts.office.includes(":")
      ? facts.office
      : undefined);
  if (!title) return null;
  const seats = office?.seats ?? P.one;
  return {
    text: seatSaid({
      title,
      seats,
      bodyName: seats > P.one ? (office?.bodyName ?? null) : null,
      district: contest?.district ?? null,
      level: contest?.level ?? office?.level ?? null,
    }),
    ids: [contest ? String(facts.contestId) : (officeId ?? "")].filter(Boolean),
  };
}
