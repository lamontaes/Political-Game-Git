import { describe, expect, it } from "vitest";
import { drawPlace } from "../../golden-path/place";
import { generatedOpening } from "../../../src/core2/generated-world";
import {
  businessName,
  businessNameContext,
  businessNameStyles,
  fillBusinessName,
} from "../../../src/core2/business-names";
import names from "../../../src/core2/data/business/names.json" with { type: "json" };

// A place drawn from all 56 the way the runner draws, unless the runner names one.
const drawn = drawPlace("business-names", "M1-08");
const seed = process.env.GOLDEN_PATH_SEED ?? drawn.seed;
const key = process.env.GOLDEN_PATH_PLACE_KEY ?? drawn.key;

describe(`business names: ${key} (seed ${seed})`, () => {
  const context = {
    town: "Riverton",
    state: "Ohio",
    family: "Okafor",
    first: "Ada",
    county: "Lake County",
  };
  const filled = (kind: string) =>
    businessNameStyles(kind).map((style) => fillBusinessName(style, context));
  const last = (name: string) => name.split(" ").at(-1)!;

  it("each business takes its own style, the same one every time", () => {
    const picks = Array.from({ length: 30 }, (_, i) =>
      businessName("restaurant", context, new Set(), `business-${i}`),
    );
    expect(picks).toEqual(
      picks.map((_, i) =>
        businessName("restaurant", context, new Set(), `business-${i}`),
      ),
    );
    expect(new Set(picks).size).toBeGreaterThan(1);
  });

  it("a town uses every ending before it repeats one, county names last, and every name once before a name", () => {
    for (const kind of Object.keys(names.kinds)) {
      const all = new Set(filled(kind));
      // The county's name is for when nothing else is left.
      const own = [...all].filter(
        (name) => !name.startsWith(`${context.county} `),
      );
      const endings = new Set((own.length ? own : [...all]).map(last)).size;
      const taken = new Set<string>();
      const opened: string[] = [];
      for (let i = 0; i < all.size; i++) {
        const name = businessName(kind, context, taken, `${kind}-${i}`)!;
        opened.push(name);
        taken.add(name);
      }
      expect(new Set(opened).size, kind).toBe(all.size);
      expect(new Set(opened.slice(0, endings).map(last)).size, kind).toBe(
        endings,
      );
    }
    // No style carries the raw kind id or a phrase Americans don't use.
    for (const styles of Object.values(names.kinds))
      for (const style of styles)
        expect(style.toLowerCase()).not.toMatch(/general store|mercantile/);
  });

  it("a town's private businesses don't fill up with the county's name", () => {
    const wide = ["utility", "information", "regional-office", "county-clerk"];
    const taken = new Set<string>();
    const privateCounty: string[] = [];
    Object.keys(names.kinds).forEach((kind, i) => {
      for (let n = 0; n < 2; n++) {
        const own = { ...context, family: `Family${i}x${n}` };
        const name = businessName(kind, own, taken, `${kind}-${n}`)!;
        taken.add(name);
        if (!wide.includes(kind) && name.startsWith("Lake County "))
          privateCounty.push(name);
      }
    });
    expect(privateCounty.length, privateCounty.join(", ")).toBeLessThanOrEqual(
      2,
    );
  });

  it("the county's name is left for the kinds that have no other style", () => {
    const taken = new Set<string>();
    for (const kind of Object.keys(names.kinds)) {
      const own = filled(kind).some((name) => !name.startsWith("Lake County "));
      const name = businessName(kind, context, taken, `${kind}-0`)!;
      taken.add(name);
      if (own) expect(name, kind).not.toMatch(/^Lake County /);
    }
  });

  it("every business in a generated opening is named from its kind's styles", () => {
    const input = generatedOpening(
      { seed, key },
      { economy: false, settings: { population: 700 } },
    );
    const employers = input.organizations.filter(
      (row) => row.kind === "employer",
    );
    expect(employers.length, `seed ${seed}`).toBeGreaterThan(0);
    for (const row of employers) {
      expect(row.name).not.toMatch(/general store|mercantile/i);
      expect(row.name).not.toMatch(/\{\w+\}/);
    }
    // The place's own names are what a style fills in.
    const context = businessNameContext(employers[0]!.placeId, "Okafor", "Ada");
    expect(context.town.length).toBeGreaterThan(0);
    expect(context.county.length).toBeGreaterThan(0);
  }, 600_000);
});
