/**
 * A property tax rate bill is weighed on the members' own views (Congress C5,
 * Dec 3: in a played council a first-month member's bill to raise the
 * property tax rate passed 5 to 0 because no member's views or district read
 * it: `property-tax` had no row in `provision-questions.json`, so
 * `provisionStance` returned nothing and every member's `views` and
 * `constituents` came out 0).
 *
 * The bench world, in a place drawn from all 56 on a seed nobody chose
 * (GOLDEN_PATH_SEED pins the draw, GOLDEN_PATH_PLACE_KEY the place). A draw
 * whose state shuts its places out of the rate, or with no body of three, is
 * passed over and named. In the draw that is used, the same body weighs a
 * raise and a cut of the rate: the question moves at least one member's views
 * or district, and the cut moves each of them the opposite way.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  currentAmount,
  draftBill,
  memberKey,
  memberPosition,
  members,
  provisionStance,
  type Provision,
  bodyJurisdiction,
} from "../../../src/core2/modules/legislature";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const pinned = process.env.GOLDEN_PATH_PLACE_KEY;
const SERIES = "property-tax";
const BODIES = ["council", "township-board"];
const DRAWS = 200;
const BUILDS = 15;

it(`a property tax rate bill is weighed on the members' views, a raise and a cut in opposite ways (seed ${seed})`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  try {
    let builds = 0;
    for (let draw = 0; draw < DRAWS && builds < BUILDS; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "property-tax-views");
      const key = pinned ?? place.key;
      builds += 1;
      const where = `${pinned ? key : `${place.name} (${key})`}, seed ${seed} draw ${draw}, world seed ${place.seed}`;
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: key,
      });
      const api = coreAPI(core);
      const offices = api
        .moduleState("core2-offices-v1")
        .table("offices")
        .rows() as unknown as { id: string; kind: string }[];
      const body = BODIES.flatMap((kind) =>
        offices.filter((o) => o.kind === kind),
      )
        .map((office) => ({ office, terms: members(api, office.id) }))
        .find(
          ({ terms }) =>
            terms.length >= 3 &&
            terms.some((t) => t.personId && core.people.has(t.personId)),
        );
      if (!body) {
        tried.push(`${where}: no body of three with a full-person member`);
        if (pinned) break;
        continue;
      }
      const sponsor = body.terms.find(
        (t) => t.personId && core.people.has(t.personId),
      )!.personId!;
      // The rate in force is the one the body's own government keeps, else
      // the one the town is billed by (a township board's government may keep
      // none: the county levies it).
      const now =
        currentAmount(
          api,
          SERIES,
          "city",
          bodyJurisdiction(api, body.office.id),
        ) ?? currentAmount(api, SERIES, "city");
      if (now === null) {
        tried.push(`${where}: no ${SERIES} rate in force`);
        if (pinned) break;
        continue;
      }
      if (now < 0.1) {
        tried.push(
          `${where}: a ${SERIES} rate of ${now} leaves no cut to draft`,
        );
        if (pinned) break;
        continue;
      }
      const section = (value: number): Provision => ({
        kind: "law-amount",
        series: SERIES,
        value,
      });
      const raise = draftBill(api, {
        bodyOfficeId: body.office.id,
        sponsorId: sponsor,
        provisions: [section(now + 0.1)],
      });
      const cut = draftBill(api, {
        bodyOfficeId: body.office.id,
        sponsorId: sponsor,
        provisions: [section(now - 0.1)],
      });
      if (raise.status !== "drafted" || cut.status !== "drafted") {
        tried.push(
          `${where}: raise ${raise.status}, cut ${cut.status} (the state limits the rate)`,
        );
        if (pinned) break;
        continue;
      }
      const jurisdiction = bodyJurisdiction(api, body.office.id);
      const up = provisionStance(
        api,
        raise.provisions[0]!,
        "city",
        jurisdiction,
      );
      const down = provisionStance(
        api,
        cut.provisions[0]!,
        "city",
        jurisdiction,
      );
      expect(
        up,
        `${where}: a raise of ${SERIES} changes no question`,
      ).not.toBeNull();
      expect(
        down,
        `${where}: a cut of ${SERIES} changes no question`,
      ).not.toBeNull();
      expect(down!.question, `${where}: the cut's question`).toBe(up!.question);
      expect(
        down!.position,
        `${where}: ${body.office.id} weighs a cut opposite to a raise`,
      ).toBe(-up!.position);
      // Every member, by id: the cut moves their views and district the
      // opposite way to the raise; at least one member's are not zero.
      let moved = 0;
      for (const member of body.terms.map(memberKey)) {
        const a = memberPosition(api, raise.id, member);
        const b = memberPosition(api, cut.id, member);
        expect(b.views, `${where}: ${member} views`).toBeCloseTo(-a.views, 9);
        expect(b.constituents, `${where}: ${member} district`).toBeCloseTo(
          -a.constituents,
          9,
        );
        if (Math.abs(a.views) + Math.abs(a.constituents) > 0) moved += 1;
      }
      expect(
        moved,
        `${where}: no member's views or district read a ${SERIES} bill`,
      ).toBeGreaterThan(0);
      console.log(
        `property-tax views: ${where}; ${body.office.id}, ${body.terms.length} members; ${moved} read the question ${up!.question} (position ${up!.position} for a raise)`,
      );
      return;
    }
    throw new Error(`No drawn place drafted both bills: ${tried.join("; ")}`);
  } finally {
    setBookkeeping(true);
  }
}, 900_000);
