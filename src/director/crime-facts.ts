/**
 * What a bribe's record holds, as facts a scene can say: the accusation (the
 * complaint's crime) and a visit to someone held or serving for one (the
 * case's crimes). Only what the corruption engine wrote: the sum, the day it
 * was offered, who offered it and to whom, whether the money changed hands,
 * and the vote or contract it was for. How the offer was made is not kept
 * anywhere, so no fact says it (the CTO, Dec 11, 12:21 a.m.: "make nothing
 * up").
 */
import { CORRUPTION_MODULE_ID, wantedFacts } from "../core2/modules/corruption";
import { JUSTICE_MODULE_ID, crimeRecord } from "../core2/modules/justice";
import { LEGISLATURE_MODULE_ID, billOf } from "../core2/modules/legislature";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import { spokenDesignation } from "../english/bill-names";
import { contractSaid } from "../english/contract-words";
import { moneySaid } from "../english/count-words";
import { spokenDate } from "./words";

export interface CrimeFact {
  text: string;
  sourceRecordIds: string[];
}

/** The crimes a justice record is about: an accusation's, or a held or serving person's case's. */
export function crimeIdsOf(
  core: Readonly<CoreState>,
  record:
    { kind: string; facts?: Readonly<Record<string, string>> } | undefined,
): string[] {
  const said = record?.facts ?? {};
  if (said.crimeId) return [said.crimeId];
  if (!core.modules.has(JUSTICE_MODULE_ID)) return [];
  const justice = coreAPI(core as CoreState).moduleState(JUSTICE_MODULE_ID);
  const sentence = said.sentenceId
    ? (justice.table("sentences").get(said.sentenceId) as unknown as
        { caseId: string } | undefined)
    : undefined;
  const caseId = said.caseId ?? sentence?.caseId;
  const row = caseId
    ? (justice.table("cases").get(caseId) as unknown as
        { crimeIds: readonly string[] } | undefined)
    : undefined;
  return [...(row?.crimeIds ?? [])];
}

/**
 * The facts of the first bribe a justice record is about, for a scene between
 * `askerId` and `askedId` (the player): `charge-bribery`; `bribe-amount` (the
 * sum as people say it); `bribe-day` (the day it was offered, without the year
 * when it was this year); `bribe-offerer` and `bribe-official` (their names, as
 * `sayPerson` says them); `bribe-taken` when the money changed hands;
 * `you-offered`, `you-took`, `asker-offered`, `asker-took` for the two in the
 * scene; and `favor-vote` or `favor-contract` with `wanted` (the bill or the
 * work the contract pays for). Empty for any other record.
 */
export function bribeCrimeFacts(
  core: Readonly<CoreState>,
  record:
    | {
        id: string;
        kind: string;
        facts?: Readonly<Record<string, string>>;
      }
    | undefined,
  askerId: PersonId,
  askedId: PersonId,
  sayPerson: (person: { id: string }) => string,
): Record<string, CrimeFact> {
  const facts: Record<string, CrimeFact> = {};
  if (!record || !core.modules.has(CORRUPTION_MODULE_ID)) return facts;
  const api = coreAPI(core as CoreState);
  const crime = crimeIdsOf(core, record)
    .map((id) => crimeRecord(api, id))
    .find((row) => row?.kind === "bribe" && row.offered);
  if (!crime) return facts;
  const cited = [record.id, crime.id];
  const yes = { text: "yes", sourceRecordIds: cited };
  facts["charge-bribery"] = yes;
  facts["bribe-amount"] = {
    text: moneySaid(crime.amountMinor),
    sourceRecordIds: cited,
  };
  facts["bribe-day"] = {
    text: spokenDate(crime.date, core.date),
    sourceRecordIds: cited,
  };
  for (const [key, personId] of [
    ["bribe-offerer", crime.offererId],
    ["bribe-official", crime.officialId],
  ] as const) {
    const person = core.people.get(personId);
    if (person)
      facts[key] = {
        text: sayPerson(person),
        sourceRecordIds: [...cited, person.id],
      };
  }
  if (crime.taken) facts["bribe-taken"] = yes;
  if (crime.offererId === askedId) facts["you-offered"] = yes;
  if (crime.taken && crime.officialId === askedId) facts["you-took"] = yes;
  if (crime.offererId === askerId) facts["asker-offered"] = yes;
  if (crime.taken && crime.officialId === askerId) facts["asker-took"] = yes;
  const wanted = wantedFacts(crime.subjectId);
  facts[`favor-${wanted.favor}`] = {
    text: wanted.favor!,
    sourceRecordIds: cited,
  };
  if (wanted.favor === "contract" && wanted.contractLine)
    facts.wanted = {
      text: contractSaid(wanted.contractLine),
      sourceRecordIds: [...cited, crime.subjectId],
    };
  const bill =
    wanted.billId && core.modules.has(LEGISLATURE_MODULE_ID)
      ? billOf(api, wanted.billId)
      : undefined;
  if (bill)
    facts.wanted = {
      text: spokenDesignation(bill.number, bill.form.kind),
      sourceRecordIds: [...cited, bill.id],
    };
  return facts;
}
