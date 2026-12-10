/**
 * Veterans' benefits paid in town from the federal veterans line (pool item
 * laws-veterans-line-pays-the-towns-veterans). The past's service pass
 * (`serviceOf`, src/core2/past-work.ts) already says which full residents
 * served; a counted member served when the same generation made them one
 * (`servedAtGeneration`), so the town's veterans are the world's own. The treasury's monthly close pays each veteran the average
 * benefit times the share of veterans who draw one, times the veterans line
 * in force over its base, as SSI is paid. The money counts against the line,
 * so the close pays only the rest to veterans elsewhere, and a bill that
 * changed the line has the change written on its own record.
 */
import type { CoreAPI, CoreState } from "../types";
import { lawChain } from "../modules/laws-reads";
import { residentsRuntime } from "../residents-reads";
import { servedAtGeneration, serviceOf } from "../past-work";
import { reachParameter, townFacts } from "./group-b-people";
import { getRow, putRow, REACH_B_MODULE_ID } from "./group-b-store";
import {
  VETERANS_INCOME_ROW,
  VETERANS_KEY,
  VETERANS_LINE,
} from "./group-b-store-constants";
import { coreAPI } from "../state";
import {
  federalBenefitLine,
  governmentAt,
  reconcileObligations,
  recordLineShare,
} from "./group-b-money";

/**
 * What the veterans line pays each household a year, in minor units, named
 * households and counted records alike: the poverty measure reads it as
 * income, as the Census counts veterans' payments.
 */
export function veteransIncomeByHousehold(
  core: CoreState,
): ReadonlyMap<string, number> {
  if (!core.modules.has(REACH_B_MODULE_ID)) return new Map();
  const row = getRow<{ monthlyByHousehold: Record<string, number> }>(
    coreAPI(core),
    "taken",
    VETERANS_INCOME_ROW,
  );
  const out = new Map<string, number>();
  for (const [id, monthly] of Object.entries(row?.monthlyByHousehold ?? {}))
    out.set(id, monthly * reachParameter("monthsPerYear"));
  return out;
}

/** Whether a counted member served, read once per world from the same generation as a named person's. */
const countedCache = new WeakMap<CoreState, Map<string, boolean>>();
function countedServed(core: CoreState, personId: string): boolean {
  let byPerson = countedCache.get(core);
  if (!byPerson) countedCache.set(core, (byPerson = new Map()));
  const hit = byPerson.get(personId);
  if (hit !== undefined) return hit;
  const store = residentsRuntime(core)?.store;
  const m = store?.countedMember(personId as never);
  const gender =
    store && m !== undefined ? store.strings[store.genderIx[m]!] : undefined;
  const yes =
    store !== undefined &&
    m !== undefined &&
    servedAtGeneration(core, {
      id: personId,
      birthDate: store.born[m]!,
      placeId: store.strings[store.placeIx[m]!]!,
      ...(gender ? { looks: { gender } } : {}),
    });
  byPerson.set(personId, yes);
  return yes;
}

/** Whether a full resident served, read once per world from the past's service pass. */
const servedCache = new WeakMap<CoreState, Map<string, boolean>>();
function served(core: CoreState, personId: string): boolean {
  let byPerson = servedCache.get(core);
  if (!byPerson) servedCache.set(core, (byPerson = new Map()));
  const hit = byPerson.get(personId);
  if (hit !== undefined) return hit;
  const person = core.people.get(personId);
  const yes = person ? serviceOf(core, person) !== undefined : false;
  byPerson.set(personId, yes);
  return yes;
}

/**
 * Pay the town's veterans their month's benefit from the federal treasury.
 * Returns the full veterans paid and the counted veterans paid for.
 */
export function payVeterans(api: CoreAPI): {
  readonly named: number;
  readonly counted: number;
} {
  const core = api.state as CoreState;
  const payer = governmentAt(api, "federal");
  if (!payer) return { named: 0, counted: 0 };
  const town = lawChain(api).townPlaceId;
  const facts = townFacts(api, town);
  const line = federalBenefitLine(api, VETERANS_LINE);
  const cents = reachParameter("centsPerDollar");
  // Each veteran's expected benefit: the average paid to one who draws,
  // times the share who draw. Nobody is picked; each is paid the share.
  const base = Math.round(
    reachParameter("veteransMonthlyBenefitDollars") *
      reachParameter("veteransDrawShare") *
      cents,
  );
  const monthly = Math.round(base * line.level);
  const want = new Map<string, number>();
  // Each household's month of veterans' benefits, named and counted alike, as
  // the Census counts "veterans' payments" in the income poverty is measured
  // against: a named veteran's household their benefit, a counted household
  // its members' veteran share of it (one model, two tiers).
  const monthlyByHousehold: Record<string, number> = {};
  const add = (householdId: string, minor: number) => {
    if (minor > 0)
      monthlyByHousehold[householdId] =
        (monthlyByHousehold[householdId] ?? 0) + minor;
  };
  let named = 0;
  let countedVeterans = 0;
  if (monthly > 0) {
    for (const r of facts.residents) {
      if (r.named) {
        if (!served(core, r.id)) continue;
        named += 1;
        want.set(`${payer.id}|${r.id}`, monthly);
        add(r.householdId, monthly);
        recordLineShare(api, line, {
          key: VETERANS_KEY,
          targetId: r.id,
          target: "person",
          what: "veterans-benefit-changed-by-line",
          baseMinor: base,
          paidMinor: monthly,
        });
        continue;
      }
      // A counted member is a veteran when the past generated them one, as
      // a named person is: the world's own veterans, never a published share.
      if (!countedServed(core, r.id)) continue;
      countedVeterans += r.scale ?? 1;
      add(r.householdId, monthly);
    }
  }
  putRow(api, "taken", {
    id: VETERANS_INCOME_ROW,
    key: "veterans",
    monthlyByHousehold,
  });
  const residentsOrg = residentsRuntime(core)?.input.accounts.find(
    (a) => a.placeId === town,
  )?.accountId;
  const counted = Math.round(countedVeterans);
  if (residentsOrg && counted > 0) {
    want.set(
      `${payer.id}|${residentsOrg}`,
      Math.floor(monthly * countedVeterans),
    );
    recordLineShare(api, line, {
      key: VETERANS_KEY,
      targetId: `${town}:veterans`,
      target: "group",
      what: "veterans-benefit-changed-by-line",
      count: counted,
      baseMinor: Math.floor(base * countedVeterans),
      paidMinor: Math.floor(monthly * countedVeterans),
    });
  }
  reconcileObligations(api, {
    rowKind: "benefit",
    key: VETERANS_KEY,
    want,
    line: VETERANS_LINE,
    reasonKey: "law-reach:veterans-benefit",
    citation:
      "Veterans' benefits (38 U.S.C. chapters 11 and 15): the federal Treasury pays compensation and pensions to veterans from the veterans line",
  });
  return { named, counted };
}
