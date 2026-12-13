/**
 * The parties a place's people can tie to are the century's, at its last
 * count there, or a territory's chamber roster. Real ballots print count lines
 * beside the candidates (Vermont and Hawaii "Blank Votes", Wyoming and D.C.
 * "Over Votes" and "Under Votes", New York "Void", Wisconsin "Scattering",
 * Nevada "None of These Candidates"); none of those may become a party on the
 * Politics screen (playtest P3, Nov 13: North Hyde Park, Vermont listed
 * "Blank Votes" and "Over Votes" as parties).
 */
import { describe, expect, it } from "vitest";
import {
  choosesPresident,
  congressStateKeys,
} from "../../../../src/core2/electorate-places";
import { stateParties } from "../../../../src/core2/modules/parties";

const COUNT_LINE =
  /\bvotes$|^blanks?$|^void$|scattering|none of these|^(all )?others$|miscellaneous|unenrolled/i;

// Every place that sends members to Congress: the states, the District and the territories.
const places = congressStateKeys().map((stateKey) => stateKey.slice(3));

describe("a state's parties are parties, not ballot count lines", () => {
  it("covers the places whose real ballots print count lines", () => {
    for (const usps of ["VT", "HI", "WY", "DC", "NY", "WI", "NV", "MA"])
      expect(places).toContain(usps);
  });
  it.each(places)("%s", (usps) => {
    const names = stateParties(`US-${usps}`, "p3-ballot-lines").map(
      (party) => party.name,
    );
    expect(names.filter((name) => COUNT_LINE.test(name))).toEqual([]);
    // Where the century counts a presidential vote, both national parties stand.
    if (choosesPresident(`US-${usps}`))
      expect(names).toEqual(
        expect.arrayContaining(["Democratic", "Republican"]),
      );
  });
});
