/**
 * What a person did about a law or a bill, read from the records themselves:
 * the bill behind a law, and whether someone wrote it, signed on to it, voted
 * on it, signed or vetoed it, or sits in the government that made it. The
 * street stops read it to choose who may stop the player as a resident who
 * only heard the news (circumstance.ts), and the scene reads it to find the
 * vote it speaks of (purpose-scene.ts, vote-stand-facts.ts).
 */
import { LAWS_MODULE_ID } from "../core2/modules/laws";
import { lawRowById } from "../core2/modules/laws-reads";
import { billById } from "../core2/modules/bodies-reads";
import {
  billJurisdiction,
  bodyJurisdiction,
  bodyRow,
  LEGISLATURE_MODULE_ID,
  votesOn,
  type BillRow,
} from "../core2/modules/legislature";
import { headsExecutive } from "../core2/offices-executives";
import {
  officeById,
  OFFICES_MODULE_ID,
  termsOfPerson,
} from "../core2/modules/offices";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";

/** The facts of a record that name a bill or a law. */
type Named = Readonly<Record<string, string>>;

/** A history record names a law it keeps with this before the row's id (past-module). */
const PAST_LAW = /^law-history:/;

/** The law row a record's `lawId` names, or undefined where it names none. */
export function lawNamed(core: Readonly<CoreState>, facts: Named) {
  if (!facts.lawId || !core.modules.has(LAWS_MODULE_ID)) return undefined;
  return lawRowById(
    coreAPI(core as CoreState),
    facts.lawId.replace(PAST_LAW, ""),
  );
}

/**
 * The bill a record is about: the one it names, or the one that made the law
 * it names, by the bill's id on the law row (`enactedByBill`). The row's
 * `enactedBy` is the bill's printed number, which repeats across bodies and
 * sessions and finds nothing. Undefined for a law no bill made; a law row
 * whose bill is gone is an error.
 */
export function billBehind(
  core: Readonly<CoreState>,
  facts: Named,
): BillRow | undefined {
  if (!core.modules.has(LEGISLATURE_MODULE_ID)) return undefined;
  const api = coreAPI(core as CoreState);
  if (facts.billId) return billById(api, facts.billId);
  const billId = lawNamed(core, facts)?.terms?.enactedByBill;
  if (typeof billId !== "string") return undefined;
  const bill = billById(api, billId);
  if (!bill)
    throw new Error(`Law ${facts.lawId} was made by ${billId}, not on record`);
  return bill;
}

/**
 * Whether a person had a part in the bill or law a record names: they wrote
 * it, signed on, voted on it (whichever way, or missed the vote), signed or
 * vetoed it, or hold a seat today on a body of the government that made it
 * or its executive's office. Such a person never comes to the player as
 * someone who read about it.
 */
export function hadPartIn(
  core: Readonly<CoreState>,
  facts: Named,
  personId: PersonId,
): boolean {
  if (!core.modules.has(OFFICES_MODULE_ID)) return false;
  const api = coreAPI(core as CoreState);
  const bill = billBehind(core, facts);
  const government = bill
    ? billJurisdiction(api, bill)
    : lawNamed(core, facts)?.jurisdiction;
  if (!government) return false;
  const terms = termsOfPerson(api, personId);
  if (bill) {
    // A roll taken before a named official was opened as a person keeps them
    // by their term.
    const keys = new Set<string>([
      personId,
      ...terms.map((term) => `official:${term.id}`),
    ]);
    if (
      keys.has(bill.sponsorId) ||
      bill.cosponsors?.some((id) => keys.has(id)) ||
      votesOn(api, bill.id).some((row) => keys.has(row.memberId))
    )
      return true;
  }
  return terms.some((term) => {
    if (term.status !== "serving") return false;
    const kind = officeById(api, term.officeId)?.kind ?? "";
    return (
      (!!bodyRow(kind) || headsExecutive(kind)) &&
      bodyJurisdiction(api, term.officeId) === government
    );
  });
}
