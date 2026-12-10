/**
 * A named official's household: what living costs them and what they keep in
 * the bank. Officials are filled in as one-person households with no cost
 * and no cash; the engines that read a person's cushion (a bribe, a diverted
 * dollar, a choice of what to give up) then see someone who needs nothing.
 *
 * The cost is the BLS Consumer Expenditure Survey basket for one person in
 * the official's region plus the HUD fair market rent of a studio in their
 * state, as the opening gives every household, or what the Survey says a
 * household at their pay spends when that is more: the basket leaves housing,
 * vehicles and insurance to other writers, and an official has none, so a
 * well-paid one would otherwise save most of their pay (a year of the played
 * world grew the median away-home owner's cash tenfold). The cash is what
 * their pay leaves over that cost for the months a household's flow carries
 * into day one (starting-cash.ts).
 */
import { householdDailyCostMinor } from "./household-cost";
import { hudStateRentRow } from "./hud-rents";
import { medianTransactionBalance } from "./starting-cash";
import { seededNormal } from "./officials-roster";
import { outsideGovernment } from "./outside-governments";
import { outsideAccountOf } from "./budgets-treasury";
import { homePaidDailyMinor } from "./housing-reads";
import type { CoreAPI } from "./types";

export interface OfficialHousehold {
  readonly livingCostDailyMinor: number;
  readonly savingsMinor: number;
}

/** A one-person household at the official's pay, in the state they serve. */
export function officialHousehold(
  api: CoreAPI,
  stateKey: string,
  annualPayMinor: number,
  personId: string,
): OfficialHousehold {
  const p = (key: string) => api.parameter(key);
  const livingCostDailyMinor = householdDailyCostMinor({
    seed: api.state.seed,
    startedAt: api.state.startedAt,
    size: p("one"),
    rent: hudStateRentRow(stateKey, api.state.seed, api.state.startedAt),
    annualPayMinor,
    parameter: p,
  });
  return {
    livingCostDailyMinor,
    savingsMinor: Math.round(
      medianTransactionBalance(
        annualPayMinor / p("minorPerDollar"),
        { seed: api.state.seed, startedAt: api.state.startedAt },
        { dailyCostMinor: livingCostDailyMinor },
      ) *
        p("minorPerDollar") *
        // This official's own savings around the median at their pay
        // (generation of who they are, drawn once from the seed and their id).
        Math.exp(
          p("officialSavingsSpreadSigma") *
            seededNormal(`official-savings:${api.state.seed}:${personId}`),
        ),
    ),
  };
}

/**
 * Gives someone with no household cost of their own a one-person household:
 * the cost above and the savings their pay leaves over it, paid in from
 * the outside government that employs them. False when they already had a cost.
 */
export function giveLivingCost(
  api: CoreAPI,
  input: {
    readonly personId: string;
    readonly stateKey: string;
    readonly annualMinor: number;
    /** The outside government whose account the savings come from. */
    readonly governmentKey: string;
  },
): boolean {
  const person = api.state.people.get(input.personId);
  if (!person || person.livingCostDailyMinor > 0) return false;
  const home = officialHousehold(
    api,
    input.stateKey,
    input.annualMinor,
    input.personId,
  );
  api.updatePerson(input.personId, {
    livingCostDailyMinor: home.livingCostDailyMinor,
  });
  if (home.savingsMinor > 0) {
    const accounts = api.accounts();
    accounts.transfer({
      id: `savings:${input.personId}:${api.state.date}`,
      from: accounts.main(outsideGovernment(api, input.governmentKey)),
      to: accounts.main(input.personId),
      amountMinor: home.savingsMinor,
      reasonKey: "official.savings",
      source: {
        tag: "ESTIMATED",
        asOf: api.state.date,
        citation: `What ${input.annualMinor} a year leaves over the household's living cost, carried into day one (starting-cash.ts).`,
        estimatedFrom: "the official's pay and living cost in this world",
      },
    });
  }
  return true;
}

/**
 * What someone spends on living for a number of days, out of what they hold,
 * to the outside account. A caller paying many people at once finds that
 * account once and passes it. Shelter is paid once (housing-shelter): what a
 * home the housing engine charges for costs them is paid there, so it comes
 * out of what goes outside, never below the everyday basket without a home.
 */
export function spendLivingCost(
  api: CoreAPI,
  personId: string,
  days: number,
  outside: string | undefined = outsideAccountOf(api),
): void {
  const person = api.state.people.get(personId);
  if (!person?.alive || !outside || days <= 0) return;
  const home = homePaidDailyMinor(api, person.householdId);
  const daily = home
    ? Math.max(
        householdDailyCostMinor({
          seed: api.state.seed,
          startedAt: api.state.startedAt,
          size: api.parameter("one"),
          rent: null,
          parameter: (key) => api.parameter(key),
        }),
        person.livingCostDailyMinor - home,
      )
    : person.livingCostDailyMinor;
  const accounts = api.accounts();
  accounts.transfer({
    id: `living:${personId}:${api.state.date}`,
    from: accounts.main(personId),
    to: accounts.main(outside),
    amountMinor: Math.round(daily * days),
    reasonKey: "official.living",
    partial: true,
    source: {
      tag: "ESTIMATED",
      asOf: api.state.date,
      citation: `${days} days of the household's living cost (official-living)${home ? ", less its home, paid where it lives" : ""}.`,
      estimatedFrom: "BLS Consumer Expenditure Survey and HUD fair market rent",
    },
  });
}
