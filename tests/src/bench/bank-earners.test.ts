/**
 * The Money page's monthly budget counts everybody in the house who earns. In the played world, in places drawn
 * from all 56 on a seed nobody chose (BANK_EARNERS_SEED pins one).
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { withholdingOf } from "../../../src/core2/modules/budgets";
import { coreAPI } from "../../../src/core2/state";
import { bankView } from "../../../src/bench/bank";
import { organizationName } from "../../../src/director/words";
import { buildBenchWorld } from "../../../src/bench/world";

const seed = process.env.BANK_EARNERS_SEED ?? randomBytes(8).toString("hex");
const maxPlaces = 12;

describe("the Money page's earners", () => {
  it("lists everyone in the player's house who has been paid, with what each took home", () => {
    setBookkeeping(false);
    try {
      const tried: string[] = [];
      for (let i = 0; i < maxPlaces; i += 1) {
        const place = drawPlace(i ? `${seed}:${i}` : seed, "bank-earners");
        const where = `${place.name} (${place.key}), seed ${place.seed}`;
        const { core } = buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        });
        const playerId = core.playerId!;
        const members = core.households.get(
          core.people.get(playerId)!.householdId,
        )!.memberIds;
        if (members.filter((id) => core.people.get(id)!.jobId).length < 2) {
          tried.push(`${where}: fewer than two of the household hold a job`);
          continue;
        }
        advanceCore(core, addDays(makeIsoDate(core.date), 75));
        const view = bankView(core, playerId)!;
        const api = coreAPI(core);
        const paid = members.filter(
          (id) =>
            core.people.get(id)!.alive &&
            withholdingOf(api, id).some(
              (row) => row.date >= `${view.closedMonth}-01`,
            ),
        );
        if (paid.length < 2) {
          tried.push(`${where}: fewer than two of the household were paid`);
          continue;
        }
        expect(
          [...new Set(view.earners.map((earner) => earner.personId))].sort(),
          where,
        ).toEqual([...paid].sort());
        for (const earner of view.earners) {
          const rows = withholdingOf(api, earner.personId);
          const months = rows.map((row) => row.date.slice(0, 7)).sort();
          const month = months.includes(view.closedMonth)
            ? view.closedMonth
            : months.at(-1)!;
          // The line is named for who paid: the organization on the pay's own
          // record, or the office an official is paid for.
          const theirs = rows.filter((row) => {
            if (!row.date.startsWith(month)) return false;
            if (row.post) return row.post === earner.payer;
            const org = core.organizations.get(row.paidById as never);
            return org !== undefined && organizationName(org) === earner.payer;
          });
          expect(theirs.length, `${where}: ${earner.payer}`).toBeGreaterThan(0);
          const gross = theirs.reduce((total, row) => total + row.paidMinor, 0);
          expect(earner.takeHomeMinor, where).toBeGreaterThan(0);
          expect(earner.takeHomeMinor, where).toBeLessThan(gross);
          const job = core.jobs.get(
            core.people.get(earner.personId)!.jobId as never,
          );
          if (job && !rows.some((row) => row.post))
            expect(earner.payer, where).not.toBe(job.title);
        }
        process.stdout.write(
          `bank earners: ${where}: ${view.earners.length} earners\n`,
        );
        return;
      }
      throw new Error(
        `No drawn place had two paid in the player's house (seed ${seed}): ${tried.join("; ")}`,
      );
    } finally {
      setBookkeeping(true);
    }
  }, 1_800_000);
});
