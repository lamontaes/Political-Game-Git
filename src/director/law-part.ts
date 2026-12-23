/**
 * What a person did about a law or a bill, read from the records themselves:
 * the bill behind a law, and whether someone wrote it, signed on to it, voted
 * on it, signed or vetoed it, or holds a governing seat of their own. The
 * street stops read it to choose who may stop the player as a resident who
 * only heard the news (circumstance.ts), and the scene reads it to find the
 * vote it speaks of (purpose-scene.ts, vote-stand-facts.ts).
 */
import { LAWS_MODULE_ID } from "../core2/modules/laws";
import { lawRowById } from "../core2/modules/laws-reads";
import { billById } from "../core2/modules/bodies-reads";
import {
  bodyRow,
  LEGISLATURE_MODULE_ID,
  votesOn,
  type BillRow,
} from "../core2/modules/legislature";
import { executiveRow } from "../core2/offices-executives";
import { officeById, termsOfPerson } from "../core2/modules/offices";
import { historyOf } from "../core2/past";
import { PAST_LAW_ENACTED } from "../core2/past-reads";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";

/** The facts of a record that name a bill or a law. */
type Named = Readonly<Record<string, string>>;

/** A history record names a law it keeps with this before the row's id (past-module). */
const PAST_LAW = /^law-history:/;

/**
 * The law row a record's `lawId` names, or undefined where it names none. Every
 * law a record tells of has its row, another state's and one from before the
 * opening included, so a law with none is an error.
 */
function lawNamed(core: Readonly<CoreState>, facts: Named) {
  if (!facts.lawId || !core.modules.has(LAWS_MODULE_ID)) return undefined;
  const law = lawRowById(
    coreAPI(core as CoreState),
    facts.lawId.replace(PAST_LAW, ""),
  );
  if (!law) throw new Error(`Law ${facts.lawId} is not on record`);
  return law;
}

/**
 * The bill a record is about: the one it names, or the one that made the law
 * it names, by the bill's id on the law row (`enactedByBill`). The row's
 * `enactedBy` is the bill's printed number, which repeats across bodies and
 * sessions and finds nothing. Undefined for a law no bill made; a bill
 * that is not on record is an error.
 */
export function billBehind(
  core: Readonly<CoreState>,
  facts: Named,
): BillRow | undefined {
  if (!core.modules.has(LEGISLATURE_MODULE_ID)) return undefined;
  const api = coreAPI(core as CoreState);
  const billId = facts.billId ?? lawNamed(core, facts)?.terms?.enactedByBill;
  if (typeof billId !== "string") return undefined;
  const bill = billById(api, billId);
  if (!bill) throw new Error(`Bill ${billId} is not on record`);
  return bill;
}

/**
 * Whether a person had a part in the bill or law a record names, or in
 * governing at all: they wrote it, signed on, voted on it (whichever way, or
 * missed the vote), signed or vetoed it, ordered it, or hold a seat today on a
 * body that makes laws or in an executive's office. Such a person never comes
 * to the player as a resident who read about it ("Nobody asked people like
 * me").
 */
export function hadPartIn(
  core: Readonly<CoreState>,
  facts: Named,
  personId: PersonId,
): boolean {
  const api = coreAPI(core as CoreState);
  const terms = termsOfPerson(api, personId);
  if (
    terms.some((term) => {
      const kind = officeById(api, term.officeId)?.kind ?? "";
      return (
        term.status === "serving" && (!!bodyRow(kind) || !!executiveRow(kind))
      );
    })
  )
    return true;
  const law = lawNamed(core, facts);
  if (law) {
    // A law an executive ordered has its issuer, and no bill.
    if (law.terms?.issuedBy === personId) return true;
    // One from before the opening keeps who wrote and signed it in its history.
    if (
      historyOf(
        core as CoreState,
        { person: personId },
        { kinds: [PAST_LAW_ENACTED], about: law.id, from: "past" },
      ).length
    )
      return true;
  }
  const bill = billBehind(core, facts);
  if (!bill) return false;
  // A roll taken before a named official was opened as a person keeps them by
  // their term.
  const keys = new Set<string>([
    personId,
    ...terms.map((term) => `official:${term.id}`),
  ]);
  // The bill's votes hold the executive's own row too ("sign" or "veto").
  return (
    keys.has(bill.sponsorId) ||
    !!bill.cosponsors?.some((id) => keys.has(id)) ||
    votesOn(api, bill.id).some((row) => keys.has(row.memberId))
  );
}
