import { municipalGovernments } from "../../../src/core2/gov-rules/municipal-government";
import { localGoverningBodyName } from "../../../src/core2/gov-rules/local-governing-body-rules";
import {
  governmentUnitStates,
  governmentUnitsForState,
} from "../../../src/core2/reference/government-units";
import { searchCorePlaces } from "../../../src/core2/place-lookup";
import bodyNames from "../../../src/core2/data/offices/body-names.json" with { type: "json" };
import townships from "../../../data/research/local-government/township-governing-bodies.json" with { type: "json" };
import { describe, expect, it } from "vitest";
import {
  boardBodyName,
  localOfficesForPlace,
  townAndBody,
} from "../../../src/core2/offices-local";
import { governmentProperName } from "../../../src/core2/government-proper-name";
import { drawPlace } from "../../golden-path/place";

const seed =
  process.env.GOLDEN_PATH_SEED ??
  `names:${Date.now()}:${Math.random().toString(16).slice(2)}`;

/** Each doubled word the listing's own unit names hold, as the places write them ("Walla Walla"). */
const properDoubles = new RegExp(
  `\\b(?:${[
    ...new Set(
      governmentUnitStates().flatMap((state) =>
        governmentUnitsForState(state).flatMap((unit) => {
          const doubled = /\b(\w+) \1\b/i.exec(unit.name);
          return doubled ? [`${doubled[1]} ${doubled[1]}`] : [];
        }),
      ),
    ),
  ]
    .map((phrase) => phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|")})\\b`,
  "gi",
);

describe("a local body is named the way people write it", () => {
  it("does not say the kind of government twice", () => {
    expect(boardBodyName("COUNTY OF EXAMPLE", "County Commission")).toBe(
      "Example County Commission",
    );
    expect(boardBodyName("PARISH OF ST EXAMPLE", "Parish Council")).toBe(
      "St. Example Parish Council",
    );
    expect(boardBodyName("CITY AND COUNTY OF EXAMPLE", "County Council")).toBe(
      "Example City Council",
    );
    expect(
      boardBodyName("CITY AND COUNTY OF EXAMPLE", "Board of Supervisors"),
    ).toBe("Example Board of Supervisors");
    expect(boardBodyName("PARISH OF EXAMPLE", "Police Jury")).toBe(
      "Example Parish Police Jury",
    );
    expect(boardBodyName("COUNTY OF EXAMPLE", "Board of Supervisors")).toBe(
      "Example County Board of Supervisors",
    );
    expect(
      boardBodyName("COUNTY OF EXAMPLE", "Board of County Commissioners"),
    ).toBe("Example County Board of Commissioners");
    expect(
      boardBodyName("TOWNSHIP OF EXAMPLE", "Board of Township Trustees"),
    ).toBe("Example Township Board of Trustees");
  });

  it("says a town's, township's or municipio's board the way people say it", () => {
    // The class word goes where the body's own name follows the place
    // (Words lead, Nov 14): the paper and the meeting panel read this name.
    expect(boardBodyName("TOWN OF EXAMPLE", "Board of Selectmen")).toBe(
      "Example Board of Selectmen",
    );
    expect(boardBodyName("TOWNSHIP OF EXAMPLE", "Township Committee")).toBe(
      "Example Township Committee",
    );
    expect(boardBodyName("EXAMPLE MUNICIPIO", "Municipal Legislature")).toBe(
      "Example Municipal Legislature",
    );
    // A charter township is a township (Paris, Michigan, Nov 14): the
    // listing's "Charter" is its legal form, never part of the name said.
    expect(boardBodyName("CHARTER TOWNSHIP OF GREEN", "Township Board")).toBe(
      "Green Township Board",
    );
    expect(
      boardBodyName("CHARTER TOWNSHIP OF GREEN", "Board of Trustees"),
    ).toBe("Green Township Board of Trustees");
    expect(boardBodyName("CIVIL TOWNSHIP OF EXAMPLE", "Township Board")).toBe(
      "Example Township Board",
    );
  });

  it("says the place's kind once in a played place's board name", () => {
    // Pinned places that exercise the rule (Words lead, Nov 14): a township
    // board whose own name holds "Township", a county board whose own name
    // holds "County", and a township committee whose name begins with it.
    const boards = (key: string) =>
      localOfficesForPlace(key, seed)
        .filter((office) => office.kind.endsWith("-board"))
        .map((office) => office.bodyName);
    // Westminster, Ohio: Auglaize Township and Allen County.
    expect(boards("3983930")).toEqual(
      expect.arrayContaining([
        "Auglaize Township Board of Trustees",
        "Allen County Board of Commissioners",
      ]),
    );
    // Vale, Oregon: Malheur County.
    expect(boards("4176600")).toContain(
      "Malheur County Board of Commissioners",
    );
    // Ocean Acres, New Jersey: Stafford Township.
    expect(boards("3454315")).toContain("Stafford Township Committee");
  });

  it(`names every body of places drawn from all 56 from its own record (seed ${seed})`, () => {
    let checked = 0;
    for (let i = 0; i < 24; i += 1) {
      const place = drawPlace(`${seed}:${i}`, "body-names");
      for (const office of localOfficesForPlace(place.key, place.seed)) {
        if (!office.bodyName) continue;
        checked += 1;
        const where = `${place.name}: ${office.bodyName}`;
        // No listing in capitals, no kind of government said twice.
        expect(office.bodyName, where).not.toMatch(/[A-Z]{3,}/);
        // A repeat that is a unit's own proper name (Walla Walla County) is the
        // place's name, not a kind of government said twice.
        expect(office.bodyName.replace(properDoubles, ""), where).not.toMatch(
          /\b(\w+) \1\b/i,
        );
      }
    }
    expect(checked).toBeGreaterThan(0);
  }, 300_000);

  it("names a council as its charter names it where the town's government is compiled", () => {
    const named = municipalGovernments().filter(
      (government) => government.reading.bodyName && government.placeGeoid,
    );
    expect(named.length).toBeGreaterThan(0);
    let checked = 0;
    for (const government of named) {
      let council;
      try {
        council = localOfficesForPlace(government.placeGeoid!, seed).find(
          (office) => office.kind === "council",
        );
      } catch {
        // A compiled government whose place the game's place list lacks.
        continue;
      }
      if (!council) continue;
      // The charter's own name, said with whose it is: "Board of
      // Commissioners" at Bowling Green is "Bowling Green Board of
      // Commissioners", so a calendar holding a city's body and its
      // county's tells them apart.
      const charter = government.reading.bodyName!;
      const rest = charter.split(" ").slice(1).join(" ") || charter;
      expect(council.bodyName.endsWith(rest), government.key).toBe(true);
      expect(
        council.bodyName.length,
        `${government.key}: ${council.bodyName}`,
      ).toBeGreaterThanOrEqual(charter.length);
      checked += 1;
    }
    expect(checked, "compiled councils checked").toBeGreaterThan(20);
  }, 300_000);
  it("names a council with no compiled charter by the usual body of its kind of town in its state", () => {
    const byKind = bodyNames.municipalByKind as Record<
      string,
      { value: string }
    >;
    const byState = bodyNames.municipalByState as Record<
      string,
      Record<string, { value: string }>
    >;
    const seen = new Set<string>();
    let checked = 0;
    for (const state of governmentUnitStates())
      for (const unit of governmentUnitsForState(state)) {
        const words = unit.name.trim().split(" ");
        const kind = words[1] === "OF" ? words[0]!.toLowerCase() : "";
        const key = `${state}:${kind}`;
        if (
          unit.unitType !== "municipality" ||
          !byKind[kind] ||
          seen.has(key) ||
          !unit.placeGeoid ||
          localGoverningBodyName(unit)
        )
          continue;
        let council;
        try {
          council = localOfficesForPlace(unit.placeGeoid, seed).find(
            (office) =>
              office.kind === "council" && office.jurisdiction === unit.id,
          );
        } catch {
          continue;
        }
        if (!council) continue;
        seen.add(key);
        const usual = byState[state]?.[kind] ?? byKind[kind]!;
        expect(council.bodyName, `${unit.name} (${state})`).toBe(
          // The town by its place record's name (government-proper-name.test.ts).
          townAndBody(
            governmentProperName(unit.name, unit.id)
              .split(" ")
              .slice(2)
              .join(" "),
            usual.value,
          ),
        );
        checked += 1;
      }
    // One town of each kind in each state the listing has it in.
    expect(checked, [...seen].join(", ")).toBeGreaterThan(80);
  }, 300_000);

  it("names a New England town's board a select board where its state's reading says so", () => {
    const readings = townships.states as Record<string, { bodyName: string }>;
    const select = Object.entries(readings).filter(([, r]) =>
      /^select ?board$/i.test(r.bodyName),
    );
    expect(select.length).toBeGreaterThan(0);
    for (const [state, reading] of select) {
      let board;
      for (const place of searchCorePlaces("", Number.MAX_SAFE_INTEGER, {
        stateJurisdictionKey: `US-${state}`,
        scope: "locality",
      })) {
        try {
          board = localOfficesForPlace(place.key, seed).find(
            (office) => office.kind === "township-board",
          );
        } catch {
          continue;
        }
        if (board) break;
      }
      expect(board, `a town board in ${state}`).toBeDefined();
      expect(board!.bodyName, state).toMatch(
        new RegExp(` ${reading.bodyName}$`),
      );
    }
  }, 300_000);

  it("calls a member of a town's body what the body's own name does", () => {
    // Trustees sit on a Board of Trustees; only a council has council members.
    const said: Record<string, RegExp> = {
      trustees: /^Trustee$/,
      aldermen: /^Alderman$/,
      board: /^(?:Trustee|Board member)$/,
      council: /^(?:Council member|Alderperson)$/,
    };
    const seen = new Map<string, string>();
    for (let i = 0; i < 600 && seen.size < 4; i += 1) {
      const place = drawPlace(`${seed}:members:${i}`, "body-members");
      const office = localOfficesForPlace(place.key, place.seed).find(
        (row) => row.kind === "council",
      );
      const last = office?.bodyName?.split(" ").at(-1)?.toLowerCase() ?? "";
      if (!said[last]) continue;
      expect(office!.title, `${place.name}: ${office!.bodyName}`).toMatch(
        said[last],
      );
      seen.set(last, `${place.name}: ${office!.bodyName}, ${office!.title}`);
    }
    process.stdout.write(`members: ${[...seen.values()].join("; ")}\n`);
    for (const last of ["trustees", "aldermen", "council"])
      expect([...seen.keys()], `no ${last} in 600 towns`).toContain(last);
  }, 300_000);
});
