/**
 * A bill's and a law's name as a sentence says it, from the legislature's and
 * the laws engine's own records. Moved out of journal.ts, where the cause
 * facts read it, so that file no longer closes an import cycle through the
 * Journal's first evening (the import-cycles guard).
 */
import { coreAPI } from "../core2/state";
import {
  LEGISLATURE_MODULE_ID,
  type BillRow,
} from "../core2/modules/legislature";
import { LAWS_MODULE_ID } from "../core2/modules/laws";
import type { LawRowInput } from "../core2/laws-starting";
import {
  billNumberAndTitle,
  billTitleOf,
  billTitleSaid,
} from "../english/bill-names";
import { amountSubjectAt } from "../english/bill-sections";
import { topicInSentence } from "../english/policy-names";
import type { CoreState } from "../core2/types";

/**
 * A bill's real name, from the legislature's own record of it, as a
 * sentence says it: "the Wage Floor Increase Act". Undefined where the bill
 * is not on record or has no name, and the line that would name it is left
 * out.
 */
export function billName(
  core: Readonly<CoreState>,
  billId: string | undefined,
  /** Said with its number first ("HB 9, the Income Tax Act"), as a scene about it names it. */
  withNumber = false,
): string | undefined {
  if (!billId || !core.modules.has(LEGISLATURE_MODULE_ID)) return undefined;
  const api = coreAPI(core as CoreState);
  const row = api
    .moduleState(LEGISLATURE_MODULE_ID)
    .table("bills")
    .get(billId) as unknown as BillRow | undefined;
  const title = row ? billTitleOf(row)?.title : undefined;
  if (!title) return undefined;
  return withNumber && row?.number
    ? billNumberAndTitle(row.number, row.form.kind, title)
    : billTitleSaid(title);
}

/**
 * A law's name, from the bill that enacted it, as a sentence says it ("the
 * Bottle Deposit Act"), with the records it rests on. Undefined for a law no
 * bill enacted, and the line that would name it is left out.
 */
export function lawName(
  core: Readonly<CoreState>,
  lawId: string | undefined,
): { text: string; recordIds: string[] } | undefined {
  if (!lawId || !core.modules.has(LAWS_MODULE_ID)) return undefined;
  const law = coreAPI(core as CoreState)
    .moduleState(LAWS_MODULE_ID)
    .table("laws")
    .get(lawId) as unknown as LawRowInput | undefined;
  const billId = law?.terms?.enactedByBill;
  const text = typeof billId === "string" ? billName(core, billId) : undefined;
  return text ? { text, recordIds: [lawId, billId as string] } : undefined;
}

/**
 * A law no bill enacted (a starting law), by what it is about ("electricity
 * and the grid"), from its own record: what the line says in place of a name.
 */
export function lawTopic(
  core: Readonly<CoreState>,
  lawId: string | undefined,
): { text: string; recordIds: string[] } | undefined {
  if (!lawId || !core.modules.has(LAWS_MODULE_ID)) return undefined;
  const law = coreAPI(core as CoreState)
    .moduleState(LAWS_MODULE_ID)
    .table("laws")
    .get(lawId) as unknown as (LawRowInput & { level?: string }) | undefined;
  // An amount is said at its own law's level, as the scenes say it: the
  // federal income tax is "the federal income tax rate", never the bank's
  // "the local income tax rate" (Bradford, New Hampshire, seed jy-1751).
  const text = law
    ? ((law.level ? amountSubjectAt(law.series, law.level) : undefined) ??
      topicInSentence(law.series))
    : null;
  return text ? { text, recordIds: [lawId] } : undefined;
}
