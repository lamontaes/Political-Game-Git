import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { depositsHeld } from "../../../src/core2/accounts";
import { gameStartDate } from "../../../src/core2/game-start";
import { ageOnDate, makeIsoDate } from "../../../src/core2/kernel/dates";
import { lawChain } from "../../../src/core2/modules/laws";
import { coreAPI } from "../../../src/core2/state";

// Every adult who opens with no cash and no account is either a resident
// within the survey's band or belongs to a named group whose own engine or
// pool item says why (pool item people-adults-opening-cash-husks). A zero that
// fits no group fails with the person's id.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const place = drawPlace(seed, "opening-adults-cash");
const where = `${place.name}, seed ${seed}`;

/**
 * Calibration only: the lowest share of families holding a transaction
 * account in any income group of the Survey of Consumer Finances 2022 (the
 * lowest fifth of incomes, 0.9551; Federal Reserve, SCF 2022 historical
 * tables, Table 6). The world makes every balance; this checks the share.
 */
const SURVEY_LOWEST_HOLDING_SHARE = 0.9551;

/** Why an adult with nothing is not a resident left without a wallet, or null for a resident. */
function explained(id: string, tier: string, inTown: boolean): string | null {
  if (tier === "husk" && !inTown)
    return "kin outside the household (the kin generator's husk-tier relatives, not residents)";
  if (id.startsWith("person:press:"))
    return "press staff, made by the press engine (people-press-staff-opening-cash)";
  if (id.startsWith("person:central-bank:"))
    return "central bank board, made by the world economy (named officials with no household)";
  if (id.startsWith("person:election-chief:"))
    return "an election chief, a public post paid through its budget line (gov-unpaid-posts-officials-no-income)";
  if (id.startsWith("official:") || tier === "calendar")
    return "an official in a post with no salary row (gov-unpaid-posts-officials-no-income)";
  return null;
}

it(`every adult with no cash is a survey-sized share of residents or an explained group, in ${place.name}, seed ${seed}`, () => {
  setBookkeeping(false);
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  const accounts = api.accounts();
  const town = lawChain(api).townPlaceId;
  const groups = new Map<string, string[]>();
  let residents = 0;
  let residentsWithNothing = 0;
  for (const person of core.people.values()) {
    // Adults on the opening day: someone born late in 2007 is still 17 and
    // holds nothing of their own in their parents' home (Malaeimi, American
    // Samoa, seed b46fc844a2e79fa2: 17 of its 34 adults with nothing by birth
    // year alone).
    if (
      !person.alive ||
      ageOnDate(makeIsoDate(person.birthDate), makeIsoDate(core.date)) < 18
    )
      continue;
    const holds =
      person.liquidMinor > 0 ||
      accounts.balance(accounts.main(person.id)) > 0 ||
      depositsHeld(core, person.id) > 0;
    const why = explained(person.id, person.tier, person.placeId === town);
    if (why === null) residents += 1;
    if (holds) continue;
    if (why) {
      const ids = groups.get(why) ?? [];
      ids.push(person.id);
      groups.set(why, ids);
    } else residentsWithNothing += 1;
  }
  expect(residents, `${where}: resident adults`).toBeGreaterThan(0);
  // The survey's lowest share of families holding a transaction account, less
  // the spread for young adults living with their parents (0.15) and two
  // standard errors of a sample of this many adults (as in
  // opening-resident-cash.test.ts, which holds the household view).
  const floor = SURVEY_LOWEST_HOLDING_SHARE;
  const sampling = 2 * Math.sqrt((floor * (1 - floor)) / residents);
  expect(
    residentsWithNothing / residents,
    `${where}: ${residentsWithNothing} of ${residents} resident adults hold nothing; other groups: ${JSON.stringify(
      [...groups].map(([why, ids]) => [why, ids.length]),
    )}`,
  ).toBeLessThanOrEqual(1 - (floor - 0.15 - sampling));
}, 600_000);
