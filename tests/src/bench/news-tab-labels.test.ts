import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { corePlaceByKey } from "../../../src/core2/place-lookup";
import { outletName } from "../../../src/core2/press-staff";
import { tabLabels } from "../../../src/bench/ui/tab-labels.mjs";

// A town's papers are all "{town} {masthead word}", and News cuts a tab to fit
// its row, so every tab read "Coral Ba…" and the player could not tell the
// papers apart (CTO, Dec 11, from #10534's pictures at Coral Bay, U.S. Virgin
// Islands and Ironton, Wisconsin). Each tab names its paper by the words that
// differ; the masthead and the hover keep the full name.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

it(`each News tab names its paper by the words that tell it apart, in three drawn places (seed ${seed})`, () => {
  for (let draw = 0; draw < 3; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "news-tab-labels");
    const where = `${place.name} (${place.key}), seed ${seed}:${draw}`;
    const town = corePlaceByKey(place.key)!;
    const taken = new Set<string>();
    // The kinds the press engine opens in a town, papers first, by its own
    // namer: several papers share the town's name.
    const kinds = [
      "newspaper",
      "newspaper",
      "newspaper",
      "television",
      "radio",
    ] as const;
    const names = kinds.map((kind, index) => {
      const name = outletName({
        seed: place.seed,
        outletId: `outlet:${kind}:${index}:${town.context.jurisdiction.id}`,
        kind,
        townPlaceId: town.context.jurisdiction.id,
        stateKey: place.state,
        taken,
      });
      taken.add(name);
      return name;
    });
    const labels = tabLabels(names);
    process.stdout.write(
      `${where}: ${names.join(" | ")} -> ${labels.join(" | ")}\n`,
    );
    // Every tab is told apart from every other.
    expect(new Set(labels).size, `${where}: ${labels.join(" | ")}`).toBe(
      names.length,
    );
    const townName = town.displayName.split(",")[0]!;
    names.forEach((name, index) => {
      const label = labels[index]!;
      // A label is the end of its paper's own name, never empty.
      expect(label.length, `${where}: ${name}`).toBeGreaterThan(0);
      expect(name.endsWith(label), `${where}: ${name} -> ${label}`).toBe(true);
      // A paper's tab leads with its own word, not the town all three share.
      if (kinds[index] === "newspaper")
        expect(
          label.startsWith(townName),
          `${where}: ${name} -> ${label}`,
        ).toBe(false);
    });
  }
});

it("a name no other tab shares any opening word with keeps its full name", () => {
  const names = ["Plain Gazette", "WQVW", "Hill Times"];
  expect(tabLabels(names)).toEqual(names);
});

it("two labels that would match keep their full names", () => {
  // "Ash Bay News" and "Pine Bay News" would both read "Bay News".
  const names = [
    "Ash Bay News",
    "Ash Glen Times",
    "Pine Bay News",
    "Pine Ledger",
  ];
  expect(tabLabels(names)).toEqual([
    "Ash Bay News",
    "Glen Times",
    "Pine Bay News",
    "Ledger",
  ]);
});
