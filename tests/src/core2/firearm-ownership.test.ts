/**
 * Who keeps, carries and buys a gun is each household's own pull
 * (src/core2/firearm-ownership.ts): its place's crowding, its income fifth,
 * its head's risk and the crime it met. The published figures are checks
 * here, never values the game reads: a household in the middle keeps a gun
 * about as often as Gallup's 2023 households report, rural and crowded places
 * land inside the spread of the RAND state estimates (Schell et al., TL-354,
 * 2020: 14.7 to 66.3 percent), the middle adult in a gun home carries about as
 * often as the Crime Prevention Research Center's 2023 permit count gives
 * (about 21 million of 80 million owners), and a young adult buys a handgun
 * about as often as the ATF purchase data give (about 3 percent a year).
 */
import { describe, expect, it } from "vitest";
import {
  carryPull,
  handgunBuyPull,
  keepPull,
} from "../../../src/core2/firearm-ownership";

const share = (pull: number) => 1 - Math.exp(-pull);
const MIDDLE = 2;
/** The middle household's monthly income per adult, in cents: about $75,000 a year for two adults. */
const MIDDLE_INCOME_PER_ADULT = 312_500;
const PERMIT_AND_CLASS = 22_000;

const PUBLISHED = {
  /** Gallup, Guns, 2023: households with a gun at home. */
  households: 0.44,
  /** RAND TL-354 (2020), the lowest and highest state shares. */
  stateLow: 0.147,
  stateHigh: 0.663,
  /** CPRC 2023: permit holders among adult gun owners. */
  carry: 0.25,
  /** ATF and NICS: yearly handgun buys among young adults in gun homes. */
  buyPerYear: 0.03,
};

describe("households keep guns from their own record", () => {
  it("a household in the middle keeps one about as often as Gallup's households report", () => {
    expect(
      Math.abs(share(keepPull(2_000, MIDDLE, 0, 0)) - PUBLISHED.households),
    ).toBeLessThan(0.03);
  });

  it("rural and crowded places land inside the spread of the state estimates", () => {
    const rural = share(keepPull(40, MIDDLE, 0, 0));
    const crowded = share(keepPull(25_000, MIDDLE, 0, 0));
    expect(rural).toBeGreaterThan(0.55);
    expect(rural).toBeLessThan(PUBLISHED.stateHigh + 0.1);
    expect(crowded).toBeGreaterThan(PUBLISHED.stateLow);
    expect(crowded).toBeLessThan(0.36);
  });

  it("more money, a head who takes chances and crime met each raise the pull", () => {
    const base = keepPull(2_000, MIDDLE, 0, 0);
    expect(keepPull(2_000, 4, 0, 0)).toBeGreaterThan(base);
    expect(keepPull(2_000, 0, 0, 0)).toBeLessThan(base);
    expect(keepPull(2_000, MIDDLE, 2, 0)).toBeGreaterThan(base);
    expect(keepPull(2_000, MIDDLE, 0, 1)).toBeGreaterThan(base);
    expect(keepPull(2_000, MIDDLE, 0, 2)).toBeGreaterThan(
      keepPull(2_000, MIDDLE, 0, 1),
    );
  });
});

describe("adults in gun homes carry and young adults buy from their own record", () => {
  it("the middle adult carries about as often as the permit count gives", () => {
    expect(
      Math.abs(
        share(carryPull(0, 0, PERMIT_AND_CLASS, MIDDLE_INCOME_PER_ADULT)) -
          PUBLISHED.carry,
      ),
    ).toBeLessThan(0.02);
  });

  it("a permit that costs more against the household's income is carried less, and none costs nothing", () => {
    const at = (cost: number, income: number) => carryPull(0, 0, cost, income);
    expect(at(PERMIT_AND_CLASS + 10_000, MIDDLE_INCOME_PER_ADULT)).toBeLessThan(
      at(PERMIT_AND_CLASS, MIDDLE_INCOME_PER_ADULT),
    );
    expect(at(PERMIT_AND_CLASS, MIDDLE_INCOME_PER_ADULT / 3)).toBeLessThan(
      at(PERMIT_AND_CLASS, MIDDLE_INCOME_PER_ADULT),
    );
    expect(at(0, MIDDLE_INCOME_PER_ADULT)).toBeGreaterThan(
      at(PERMIT_AND_CLASS, MIDDLE_INCOME_PER_ADULT),
    );
    expect(
      carryPull(0, 1, PERMIT_AND_CLASS, MIDDLE_INCOME_PER_ADULT),
    ).toBeGreaterThan(at(PERMIT_AND_CLASS, MIDDLE_INCOME_PER_ADULT));
  });

  it("a young adult in the middle gun home buys a handgun about as often as the purchase data give", () => {
    const overWindow = share(handgunBuyPull(keepPull(2_000, MIDDLE, 0, 0), 0));
    const perYear = 1 - (1 - overWindow) ** (1 / 3);
    expect(Math.abs(perYear - PUBLISHED.buyPerYear)).toBeLessThan(0.008);
    expect(handgunBuyPull(1, 2)).toBeGreaterThan(handgunBuyPull(1, 0));
  });
});
