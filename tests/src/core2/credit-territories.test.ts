/**
 * The credit engine names no place in logic, and the town bank opens on the world's own money: its
 * deposits are the banked share of the cash the world's households and businesses hold in its
 * place, never a county's published deposits (owner, Dec 7, 2026: "No real figures in my game").
 */
import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CREDIT_PARAMETERS,
  townBankFor,
} from "../../../src/core2/modules/credit";
import { RESIDENTS_KIND } from "../../../src/core2/residents-constants";
import type { CoreInput } from "../../../src/core2/types";

const share = CREDIT_PARAMETERS.creditDepositShareOfCash!.value;
const equity = CREDIT_PARAMETERS.creditBankEquityShareOfDeposits!.value;

/** A place's opening input: full people, a counted households' pooled account and businesses, with drawn cash. */
function opening(placeId: string, cash: () => number) {
  const people = Array.from({ length: 1 + randomInt(20) }, (_, i) => ({
    id: `person:${i}`,
    placeId,
    liquidMinor: cash(),
  }));
  const businesses = Array.from({ length: 1 + randomInt(5) }, (_, i) => ({
    id: `organization:shop:${i}`,
    placeId,
    kind: "business",
    liquidMinor: cash(),
  }));
  const residents = {
    id: `residents:${placeId}`,
    placeId,
    kind: RESIDENTS_KIND,
    liquidMinor: cash(),
  };
  // A body that is not a household or a business keeps its cash out of the bank's count.
  const council = {
    id: "organization:council",
    placeId,
    kind: "government",
    liquidMinor: cash(),
  };
  const input = {
    people,
    organizations: [...businesses, residents, council],
    finance: {
      businesses: businesses.map((row) => ({ organizationId: row.id })),
    },
  } as unknown as CoreInput;
  const held =
    people.reduce((sum, row) => sum + row.liquidMinor, 0) +
    businesses.reduce((sum, row) => sum + row.liquidMinor, 0) +
    residents.liquidMinor;
  return { input, held };
}

describe("the town bank opens on the world's own money", () => {
  it("credit.ts holds no place code and reads no deposit table", () => {
    const source = readFileSync("src/core2/modules/credit.ts", "utf8");
    expect(source).not.toMatch(/["']US-[A-Z]{2}["']/);
    expect(source).not.toMatch(/deposits\.json|territories\.json/);
  });

  it("holds the banked share of the cash its place's households and businesses hold", () => {
    const placeId = `place:drawn-${randomInt(1_000_000)}`;
    const { input, held } = opening(placeId, () => randomInt(1, 5_000_000));
    const bank = townBankFor(input);
    expect(bank, placeId).toBeDefined();
    expect(bank!.placeId).toBe(placeId);
    expect(bank!.depositsMinor, placeId).toBe(Math.round(held * share));
    expect(bank!.openingEquityMinor, placeId).toBe(
      Math.round(bank!.depositsMinor * equity),
    );
  });

  it("follows the world's money: twice the cash, twice the deposits", () => {
    const placeId = `place:drawn-${randomInt(1_000_000)}`;
    const { input } = opening(placeId, () => randomInt(1, 5_000_000));
    const doubled = <T extends { liquidMinor: number }>(row: T) => ({
      ...row,
      liquidMinor: 2 * row.liquidMinor,
    });
    const twice = {
      ...input,
      people: input.people.map(doubled),
      organizations: input.organizations.map(doubled),
    } as CoreInput;
    const a = townBankFor(input)!,
      b = townBankFor(twice)!;
    expect(b.depositsMinor / a.depositsMinor, placeId).toBeCloseTo(2, 4);
  });

  it("opens no bank where nobody holds any cash", () => {
    const { input } = opening(`place:drawn-${randomInt(1_000_000)}`, () => 0);
    expect(townBankFor(input)).toBeUndefined();
  });
});
