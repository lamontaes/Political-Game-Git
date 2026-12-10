/** U2 step2: a body makes its own government's law, through the one engine. */
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  inTownChain,
  officeLawJurisdiction,
} from "../../../src/core2/laws-in-force";
import {
  lawChainForPlace,
  type LawRowInput,
} from "../../../src/core2/laws-starting";
import { advanceCore } from "../../../src/core2/life";
import {
  lawChain,
  lawInForce,
  LAWS_MODULE_ID,
} from "../../../src/core2/modules/laws";
import {
  billJurisdiction,
  bodyJurisdiction,
  bodyRow,
  floorCountOf,
  FEDERAL_HOUSE,
  FEDERAL_SENATE,
  LEGISLATURE_MODULE_ID,
  type BillRow,
} from "../../../src/core2/modules/legislature";
import { OFFICES_MODULE_ID } from "../../../src/core2/modules/offices";
import { sessionsOf } from "../../../src/core2/modules/world-legislating";
import {
  localOfficesForPlace,
  type OfficeInput,
} from "../../../src/core2/offices-local";
import { governmentUnit } from "../../../src/core2/reference/government-units";
import { pastSessionPlan } from "../../../src/core2/electorate-century";
import { coreAPI } from "../../../src/core2/state";

const replay = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const drawn = drawPlace(replay, "body-jurisdiction");
const where = `${drawn.name} (${drawn.key}), replay ${replay}`;
const edgeProof: Record<string, unknown>[] = [];
// The towns the played-year check may draw before it finds one whose
// governments enacted a law in the year.
// stopgapId: SG-LEGISLATURE-century-majority-files-little (after a century the
// majority's agenda is already law, so it files almost nothing; each town passed
// over is named, and the check fails if every drawn town enacted nothing)
const YEAR_DRAWS = 4;

it(`real unit identities retain the federal, county, township and city edges: ${where}`, () => {
  const chain = lawChainForPlace(drawn.key);
  for (const office of localOfficesForPlace(drawn.key, drawn.seed))
    expect(inTownChain(chain, officeLawJurisdiction(chain, office))).toBe(true);
  expect(
    officeLawJurisdiction(chain, {
      level: "federal",
      jurisdiction: chain.stateKey,
      coversTown: false,
    }),
  ).toBe("US");

  // Property-selected reference data, not laws inserted into a played world.
  for (const kind of ["township", "city"] as const) {
    const findOffice = (key: string) => {
      return localOfficesForPlace(key, replay).find((office) => {
        return office.level === kind;
      });
    };
    const place = drawPlace(replay, `body-edge:${kind}`, (key) =>
      Boolean(findOffice(key)),
    );
    const own = lawChainForPlace(place.key);
    const office = findOffice(place.key)!;
    const city = own.levels.at(-1)!.jurisdiction;
    const expected = kind === "township" ? office.jurisdiction : city;
    expect(officeLawJurisdiction(own, office), place.name).toBe(expected);
    expect(
      officeLawJurisdiction(own, { ...office, coversTown: undefined }),
    ).toBe(expected);
    const unit = governmentUnit(office.jurisdiction)!;
    const outside = { ...office, coversTown: false };
    const outsideKey =
      office.level === "county" && unit.countyGeoid
        ? `county:${unit.countyGeoid}`
        : office.level === "city" && unit.placeGeoid
          ? `place:${unit.placeGeoid}`
          : office.jurisdiction;
    expect(officeLawJurisdiction(chain, outside)).toBe(outsideKey);
    edgeProof.push({ kind, place, office, own: expected, outside: outsideKey });
  }
  for (const level of ["county", "city"] as const)
    expect(
      officeLawJurisdiction(chain, {
        level,
        jurisdiction: "test:unit-with-no-catalog-row",
        coversTown: false,
      }),
    ).toBe("test:unit-with-no-catalog-row");
});

it(`ordinary bills and voted laws read their actual body's government: ${where}`, () => {
  setBookkeeping(false);
  // A town whose governments enact no law in the year has nothing to read
  // (a state whose floor leader refuses every filing); it is passed over and
  // named, and the next draw is played.
  const passedOver: string[] = [];
  try {
    for (let draw = 0; draw < YEAR_DRAWS; draw++) {
      const place =
        draw === 0 ? drawn : drawPlace(replay, `body-jurisdiction:${draw}`);
      const here = `${place.name} (${place.key}), replay ${replay}`;
      const core = buildBenchWorld(place.seed, gameStartDate(), {
        placeKey: place.key,
        twoLevel: true,
      }).core;
      const api = coreAPI(core);
      const chain = lawChain(api);
      const offices = api
        .moduleState(OFFICES_MODULE_ID)
        .table("offices")
        .rows() as unknown as OfficeInput[];
      const outside = offices.filter(
        (office) =>
          office.level === "state" &&
          office.jurisdiction !== chain.stateKey &&
          bodyRow(office.kind)?.law === "state",
      );
      expect(
        outside.length,
        "actual other states' seated chambers",
      ).toBeGreaterThan(0);
      for (const office of outside) {
        expect(bodyJurisdiction(api, office.id), office.id).toBe(
          office.jurisdiction,
        );
        // Pure reader input; these chambers do not yet sit under unfinished U3.
        expect(
          billJurisdiction(api, { bodyOfficeId: office.id } as BillRow),
          office.id,
        ).toBe(office.jurisdiction);
      }
      for (const body of [FEDERAL_HOUSE, FEDERAL_SENATE])
        expect(bodyJurisdiction(api, body)).toBe("US");
      expect(bodyJurisdiction(api, "test:missing-body")).toBe(
        chain.levels.at(-1)!.jurisdiction,
      );
      // The played state's last sitting before day one ran in a world of its
      // own (past-sessions.ts, row 14): its laws reach this world dated and
      // naming the bill that carried them, a bill that world's legislature
      // held and this one's never did. Each is that state's, and is set
      // aside here; the played year's own bills are the ones read below.
      const plan = pastSessionPlan(place.seed);
      const bills = api.moduleState(LEGISLATURE_MODULE_ID).table("bills");
      const sitting = new Set<string>();
      for (const law of api
        .moduleState(LAWS_MODULE_ID)
        .table("laws")
        .rows() as unknown as LawRowInput[]) {
        const billId = law.terms?.enactedByBill;
        if (typeof billId !== "string" || bills.get(billId)) continue;
        expect(plan?.stateKey, `${law.id}: no bill and no past sitting`).toBe(
          law.jurisdiction,
        );
        sitting.add(law.id);
      }
      const opened = core.date;
      let witness: Record<string, unknown> | undefined;
      const checked = new Set<string>();
      for (let day = 1; day <= 365; day++) {
        advanceCore(core, addDays(makeIsoDate(opened), day));
        const legislature = api.moduleState(LEGISLATURE_MODULE_ID);
        const laws = api
          .moduleState(LAWS_MODULE_ID)
          .table("laws")
          .rows() as unknown as LawRowInput[];
        for (const law of laws) {
          const billId = law.terms?.enactedByBill;
          if (typeof billId !== "string" || sitting.has(law.id)) continue;
          const bill = legislature
            .table("bills")
            .get(billId) as unknown as BillRow;
          expect(bill, law.id).toBeDefined();
          expect(law.jurisdiction, law.id).toBe(billJurisdiction(api, bill));
          // Another state's law is that state's own: it is not in the town's
          // chain, and the town's readers below never see it.
          if (!inTownChain(chain, law.jurisdiction)) continue;
          expect(inTownChain(chain, law.jurisdiction), law.id).toBe(true);
          checked.add(law.id);
          if (witness || law.effectiveDate > core.date) continue;
          const resolved = lawInForce(api, law.series);
          if (!resolved.levels.some((level) => level.row?.id === law.id))
            continue;
          const votes = legislature.table("votes").query("byBill", [bill.id]);
          const count = floorCountOf(api, bill.id, bill.bodyOfficeId);
          if (!count?.carried || count.yes === 0) continue;
          witness = {
            on: core.date,
            body:
              offices.find((office) => office.id === bill.bodyOfficeId) ??
              bill.bodyOfficeId,
            bill,
            law,
            votes,
            count,
            consumer: {
              reader: "lawInForce",
              series: law.series,
              level: law.level,
              recordId: law.id,
            },
          };
        }
      }
      if (checked.size === 0) {
        passedOver.push(`${here}: no law enacted in its chain in the year`);
        continue;
      }
      expect(
        witness,
        "actual roll call, law and existing resolver consumer",
      ).toBeDefined();
      for (const session of sessionsOf(api))
        if (session.bodyOfficeId)
          expect(session.stateKey, session.id).toBe(
            bodyJurisdiction(api, session.bodyOfficeId),
          );
      const proof = {
        town: place.name,
        placeKey: place.key,
        replay,
        worldSeed: place.seed,
        passedOver,
        through: core.date,
        actualOutsideChambers: outside.length,
        checkedLawRows: checked.size,
        witness,
        edges: edgeProof,
        limit:
          "No supplied bill, law or vote enters the played year. Outside-state sitting and named-person effects remain unfinished parent work.",
      };
      if (process.env.LANE2_BODY_JURISDICTION_PROOF)
        writeFileSync(
          process.env.LANE2_BODY_JURISDICTION_PROOF,
          JSON.stringify(proof, null, 2) + "\n",
        );
      console.log(
        JSON.stringify({
          town: place.name,
          replay,
          laws: checked.size,
          witness,
          passedOver,
        }),
      );
      return;
    }
    throw new Error(
      `no drawn town's governments enacted a law in a year (replay ${replay}): ${passedOver.join("; ")}`,
    );
  } finally {
    setBookkeeping(true);
  }
}, 1_500_000);
