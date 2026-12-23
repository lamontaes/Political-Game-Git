import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { buildBenchWorld, OPENING_WARMUP_DAYS } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { evictionCases } from "../../../src/core2/housing-reads";
import { tenants } from "../../../src/core2/housing-occupancy";
import { referRentNotice } from "../../../src/core2/housing-writes";
import { setJournalTrace } from "../../../src/core2/journal-state";
import { makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { amendBudget, governments } from "../../../src/core2/modules/budgets";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";
import parameters from "../../../src/core2/data/laws/reach-group-a-parameters.json" with { type: "json" };

const annual = parameters.parameters.housingAssistanceAnnualMinor.value;
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(6).toString("hex");

interface Post {
  readonly id: string;
  readonly date: string;
  readonly lines: readonly { accountId: string; deltaMinor: number }[];
}

function build(worldSeed: string, placeKey: string) {
  setBookkeeping(false);
  // The first morning a player sees: New Game lives the town's month first.
  const core = buildBenchWorld(worldSeed, gameStartDate(), {
    twoLevel: true,
    placeKey,
    warmUpDays: OPENING_WARMUP_DAYS,
  }).core as CoreState;
  const posts: Post[] = [];
  setJournalTrace((input) => {
    if (input.sourceRef.id.startsWith("rent-assistance:"))
      posts.push({
        id: input.sourceRef.id,
        date: input.date,
        lines: input.postings.map((p) => ({ ...p })),
      });
  });
  return { core, api: coreAPI(core), posts };
}

/** The town's council puts this much more in its housing line. */
function fund(core: CoreState, homes: number): void {
  const api = coreAPI(core);
  const town = governments(api).find((g) => g.level === "city");
  if (!town) throw new Error("no town government");
  amendBudget(api, {
    governmentId: town.id,
    line: "housing",
    deltaMinor: annual * homes,
    measureId: "rent-help-test",
    carry: true,
  });
}

afterEach(() => {
  setJournalTrace(undefined);
  setBookkeeping(true);
});

describe("rent help is paid to the landlord", () => {
  it.each([true, false])(
    "Hindsville, Arkansas: the Ali home, sent over by an official: %s",
    (sentOver) => {
      const { core, api, posts } = build(
        "448814e243fcb4f9d0e0048861e17c8741875974ca27295a7d9caa171be80771",
        "0532470",
      );
      const kai = [...core.people.values()].find(
        (p) => p.givenName === "Kai" && p.familyName === "Ali",
      )!;
      const home = kai.householdId;
      const lease = core.finance.contracts.get(`lease:${home}`)!;
      const rent = lease.amountMinor;
      advanceCore(core, makeIsoDate("2025-02-04"));
      const notice = evictionCases(api).find(
        (c) => c.householdId === home && c.open,
      )!;
      expect(lease.arrearsMinor).toBe(2 * rent);
      fund(core, 3);
      if (sentOver)
        expect(
          referRentNotice(api, notice.id, {
            caseId: "rent-help-test",
            officialId: "rent-help-test",
          }),
        ).toBe(true);
      const cash = core.people.get(kai.id)!.liquidMinor;
      advanceCore(core, makeIsoDate("2025-02-07"));
      const mine = posts.filter((p) => p.id.includes(home));
      const after = evictionCases(api).find((c) => c.id === notice.id)!;
      if (!sentOver) {
        // Three homes with less to live on take the three the town paid for.
        expect(mine).toEqual([]);
        expect(lease.arrearsMinor).toBe(2 * rent);
        advanceCore(core, makeIsoDate("2025-02-19"));
        expect(lease.endedAt).toBe("2025-02-18");
        return;
      }
      const landlord = api.accounts().main(lease.payeeId);
      const paid = mine.reduce(
        (n, p) => n + p.lines.find((l) => l.accountId === landlord)!.deltaMinor,
        0,
      );
      // The whole of what a home can get in a month, though the county's line gave some of it first.
      expect(mine.length).toBe(2);
      expect(paid).toBeGreaterThan(2 * rent);
      expect(paid).toBeLessThanOrEqual(Math.ceil(annual / 12));
      expect(core.people.get(kai.id)!.liquidMinor).toBeLessThanOrEqual(cash);
      // What was owed comes first; the rest is held against March.
      expect(lease.arrearsMinor).toBe(0);
      expect(lease.paidAheadMinor).toBe(paid - 2 * rent);
      expect(after.stage).toBe("cured");
      advanceCore(core, makeIsoDate("2025-03-03"));
      expect(lease.endedAt).toBeUndefined();
      expect(lease.paidAheadMinor).toBeUndefined();
      expect(core.finance.latestReceiptsByContract.get(lease.id)).toMatchObject(
        { date: "2025-03-02", requestedMinor: rent - (paid - 2 * rent) },
      );
    },
    600_000,
  );

  it(`pays landlords, for full and counted homes, in a drawn town (seed ${seed})`, () => {
    const passed: string[] = [];
    for (let draw = 0; draw < 8; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "rent-help-to-the-landlord");
      const { core, api, posts } = build(place.seed, place.key);
      const where = `${place.name} (${place.key}), world seed ${place.seed}`;
      const homes = tenants(api);
      const total = homes.reduce((n, t) => n + t.weight, 0);
      if (
        !homes.some((t) => t.tier === "full") ||
        !homes.some((t) => t.tier === "counted") ||
        !governments(api).some((g) => g.level === "city")
      ) {
        passed.push(where);
        continue;
      }
      fund(core, total);
      const landlords = new Map(homes.map((t) => [t.id, t.landlordId]));
      advanceCore(core, makeIsoDate("2025-02-07"));
      const seen = { full: 0, counted: 0 };
      for (const post of posts.filter((p) => p.date >= "2025-02-06")) {
        const to = post.lines.filter((l) => l.deltaMinor > 0);
        const id = /^rent-assistance:(.+?):\d{4}-/.exec(post.id)![1]!;
        const home = homes.find((t) => t.id === id);
        if (!home) continue;
        seen[home.tier] += 1;
        expect(
          to.map((l) => l.accountId),
          `${where}: ${post.id}`,
        ).toEqual([api.accounts().main(landlords.get(id)!)]);
      }
      process.stdout.write(
        `RENT HELP ${where}: ${seen.full} full and ${seen.counted} counted payments\n`,
      );
      expect(seen.full, where).toBeGreaterThan(0);
      expect(seen.counted, where).toBeGreaterThan(0);
      return;
    }
    throw new Error(`no drawn town has both kinds: ${passed.join("; ")}`);
  }, 900_000);
});
