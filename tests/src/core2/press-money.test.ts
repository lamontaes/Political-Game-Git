/**
 * Pool item gov-press-outlet-revenue. A local paper earns from its readers'
 * subscriptions, each paid from a reader household's own living cost (the
 * counted households by the same rule, times their readers), and from the ads
 * the town's businesses buy out of their own costs; the standing outside
 * payment is gone. A one-year played world in a place drawn from all 56; set
 * GOLDEN_PATH_SEED to reproduce the draw.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { STOPGAPS as stopgaps } from "../../../src/core2/stopgaps";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import {
  followersOf,
  outletMonthlyCostMinor,
  outletsHere,
  pressParameter,
  PRESS_MODULE_ID,
  subscriptionYearMinor,
} from "../../../src/core2/modules/press";
import { residentsRuntime } from "../../../src/core2/modules/residents";
import type {
  AdBuyRow,
  OutletRevenueMonthRow,
} from "../../../src/core2/press-money";
import { coreAPI } from "../../../src/core2/state";
import type { CashJournalReceipt } from "../../../src/core2/journal-state";
import type { CoreState } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const YEAR_DAYS = 365;

it(`a paper's revenue is its readers' subscriptions and local businesses' ads, and follows its audience (seed ${seed})`, () => {
  const tried: string[] = [];
  for (let draw = 0; draw < 10; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "press-money");
    const where = `${place.name} (${place.key}), seed ${place.seed}, base ${seed}:${draw}`;
    const { core: world } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const core = world as CoreState;
    const api = coreAPI(core);
    const rt = residentsRuntime(core);
    // The town's local papers, each with the full households that read it
    // (up to twelve), whose members' receipts the journal keeps through the
    // year: a reader may stop reading or move, and a household's living
    // cost is paid by whichever member can.
    const READER_HOUSEHOLDS = 12;
    const papers = outletsHere(api)
      .filter((o) => o.tier === "local" && o.kind === "newspaper")
      .flatMap((paper) => {
        const homes = [
          ...new Set(
            followersOf(api, paper.id)
              .map((id) => core.people.get(id)?.householdId)
              .filter(
                (id): id is string =>
                  !!id && !!rt?.flows.get(`residents:outside-living:${id}`),
              ),
          ),
        ].slice(0, READER_HOUSEHOLDS);
        return homes.length ? [{ paper, homes }] : [];
      });
    if (!papers.length) {
      tried.push(`${where}: no local paper with a full reader household`);
      continue;
    }
    // The standing outside payment is gone.
    expect(
      [...(rt?.flows.keys() ?? [])].filter((id) =>
        id.startsWith("outside-sales:press:"),
      ),
      where,
    ).toEqual([]);
    // An outlet's cost is its own staff's scheduled pay: someone scheduled
    // 56 hours a week costs 56 of them, not a 40-hour year, or the wider
    // audience pays too little and a full-attendance month drains its cash.
    for (const outlet of outletsHere(api).filter((o) => o.tier === "local")) {
      let scheduled = 0;
      for (const id of core.finance.jobsByOrganization.get(
        outlet.organizationId,
      ) ?? []) {
        const job = core.jobs.get(id);
        if (!job || job.endsAt !== undefined) continue;
        for (const commitmentId of core.work.commitmentsByPerson.get(
          job.personId,
        ) ?? []) {
          const row = core.work.commitments.get(commitmentId);
          if (row?.jobId === job.id && row.endsAt === undefined)
            scheduled +=
              ((row.hourlyMinor * row.expectedWeeklyMinutes) / 60) *
              (pressParameter("weeksPerYear") / 12);
        }
      }
      expect(
        outletMonthlyCostMinor(api, outlet),
        `${where}: ${outlet.id}'s month covers its staff's scheduled pay`,
      ).toBeGreaterThanOrEqual(scheduled - 1);
    }
    for (const { homes } of papers)
      for (const id of homes)
        for (const member of core.households.get(id)?.memberIds ?? [])
          core.focusPersonIds.add(member);
    const priceAtOpening = subscriptionYearMinor(api);
    advanceCore(core, addDays(makeIsoDate(core.date), YEAR_DAYS));
    const subs = (m: OutletRevenueMonthRow) =>
      m.subscriptionsFullMinor + m.subscriptionsCountedMinor;
    // The price per reader-month: the paper's price on its readers' incomes,
    // the higher of the year's opening and its close (incomes move with pay).
    const price =
      Math.max(priceAtOpening, subscriptionYearMinor(api)) /
      pressParameter("monthsPerYear");
    // The first paper that stayed open and whose readers both rose and fell.
    let chosen:
      | {
          paper: (typeof papers)[number]["paper"];
          homes: readonly string[];
          months: OutletRevenueMonthRow[];
          steps: { month: string; readers: number; revenue: number }[];
        }
      | undefined;
    for (const { paper, homes } of papers) {
      const months = (
        api
          .moduleState(PRESS_MODULE_ID)
          .table("revenueMonths")
          .query("byOutlet", [paper.id]) as unknown as OutletRevenueMonthRow[]
      )
        .slice()
        .sort((a, b) => a.month.localeCompare(b.month));
      // A paper that closed is paid by no one after.
      const closed = core.finance.businesses
        .get(paper.organizationId)
        ?.closedAt?.slice(0, 7);
      if (closed) {
        for (const m of months.filter((row) => row.month > closed))
          expect(
            subs(m) + m.adsMinor,
            `${where}: ${paper.id} in ${m.month}, after it closed`,
          ).toBe(0);
        tried.push(`${where}: ${paper.id} closed in ${closed}`);
        continue;
      }
      const open = months.filter((m) => m.month > months[0]!.month);
      for (const m of open)
        expect(
          subs(m),
          `${where}: ${paper.id}'s subscriptions in ${m.month}`,
        ).toBeGreaterThan(0);
      // Subscriptions are the readers times the price, at most, over the
      // year: a household short of cash pays its living cost, and its
      // subscription, in part, and the rest in a later month.
      expect(
        open.reduce((n, m) => n + subs(m), 0) /
          open.reduce((n, m) => n + m.readers, 0),
        `${where}: ${paper.id} per reader-month`,
      ).toBeLessThanOrEqual(price * 1.01);
      const steps = open.slice(1).map((m, i) => ({
        month: m.month,
        readers: Math.sign(m.readers - open[i]!.readers),
        revenue: Math.sign(subs(m) - subs(open[i]!)),
      }));
      if (
        !steps.some((step) => step.readers > 0) ||
        !steps.some((step) => step.readers < 0)
      ) {
        tried.push(
          `${where}: ${paper.id}'s readers did not both rise and fall`,
        );
        continue;
      }
      chosen = { paper, homes, months, steps };
      break;
    }
    if (!chosen) continue;
    const { paper, homes, months, steps } = chosen;
    const trail = steps
      .map((step) => `${step.month} ${step.readers}/${step.revenue}`)
      .join(" ");
    // The year's subscription cash is the readers' months at the price or less
    // (the ceiling above) and is not nothing: a household short of cash pays
    // in part and the rest in a later month, so a month's revenue is
    // cash-limited as well as audience-limited and no month-by-month sign
    // is claimed (Dawson Springs, Kentucky: readers within 1 percent of 700 all
    // year while subscriptions moved by a fifth).
    const readerMonths = months
      .filter((m) => m.month > months[0]!.month)
      .reduce((n, m) => n + m.readers, 0);
    const cash = months
      .filter((m) => m.month > months[0]!.month)
      .reduce((n, m) => n + subs(m), 0);
    expect(
      cash,
      `${where}: ${paper.id}'s year of subscriptions over ${readerMonths} reader-months (${trail})`,
    ).toBeGreaterThan(0);
    process.stdout.write(
      `PRESS ${where}: ${paper.id}, ${readerMonths} reader-months, ${cash} subscription cash\n`,
    );
    // A named reader household paid the paper from its own cash.
    const journal = core.cashJournal;
    const receipt = [...core.focusPersonIds]
      .flatMap((id) => [...(journal.detailedByOwner.get(id) ?? [])])
      .map((id) => journal.detailedReceipts.get(id))
      .find(
        (r) =>
          homes.some((home) =>
            r?.sourceRef.id.startsWith(`residents:outside-living:${home}@`),
          ) && r!.owners.get(paper.organizationId) !== undefined,
      );
    expect(
      receipt,
      `${where}: a reader household's subscription to ${paper.organizationId}`,
    ).toBeDefined();
    const home = homes.find((id) =>
      receipt!.sourceRef.id.startsWith(`residents:outside-living:${id}@`),
    )!;
    const payerId = [...receipt!.owners.keys()].find(
      (id) => id !== paper.organizationId && core.people.has(id),
    )!;
    const own = receipt!.owners.get(payerId)!;
    const to = receipt!.owners.get(paper.organizationId)!;
    expect(own.afterMinor, receipt!.id).toBeLessThan(own.beforeMinor);
    expect(to.afterMinor, receipt!.id).toBeGreaterThan(to.beforeMinor);
    // A named local business bought an ad from its own costs. Receipts are
    // kept for people only, so with the year's money already checked the
    // world keeps every receipt for the days until the next ad is bought: a
    // month's ads are bought with its first cost payments, which a business
    // makes weekly or, in a large city, a few weeks apart.
    const adsOf = () =>
      api
        .moduleState(PRESS_MODULE_ID)
        .table("adBuys")
        .query("byOutlet", [paper.id]) as unknown as AdBuyRow[];
    expect(
      adsOf().length,
      `${where}: ads bought from ${paper.id} in the year`,
    ).toBeGreaterThan(0);
    core.observer = true;
    let found: { ad: AdBuyRow; receipt: CashJournalReceipt } | undefined;
    for (let day = 0; day < 62 && !found; day += 1) {
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
      for (const ad of adsOf().filter((row) => row.date === core.date)) {
        const receipt = [
          ...(journal.detailedByOwner.get(ad.advertiserId) ?? []),
        ]
          .map((id) => journal.detailedReceipts.get(id))
          .find((r) => r?.sourceRef.id === ad.transferId);
        if (receipt && (!found || ad.amountMinor > found.ad.amountMinor))
          found = { ad, receipt };
      }
    }
    core.observer = false;
    expect(
      found,
      `${where}: an ad payment on the journal (the paper's last ads: ${adsOf()
        .map((row) => row.date)
        .slice(-6)
        .join(", ")})`,
    ).toBeDefined();
    const { ad, receipt: adReceipt } = found!;
    const buyer = adReceipt.owners.get(ad.advertiserId)!;
    const seller = adReceipt.owners.get(paper.organizationId)!;
    expect(buyer.afterMinor, adReceipt.id).toBeLessThan(buyer.beforeMinor);
    expect(seller.afterMinor - seller.beforeMinor, adReceipt.id).toBe(
      ad.amountMinor,
    );
    expect(
      core.organizations.get(ad.advertiserId)?.placeId,
      `${where}: ${ad.advertiserId} is a town business`,
    ).toBe(paper.placeId);
    // The stopgap is closed.
    expect(
      stopgaps.find((row) => row.id === "SG-PEOPLE-press-outlet-revenue")
        ?.status,
    ).toBe("resolved");
    const year = months.map(
      (m) =>
        `${m.month}: readers ${m.readers.toFixed(1)}, subscriptions ${subs(m)} (${m.subscriberPayments} full payments), ads ${m.adsMinor} (${m.adPayments}), wider audience ${m.shortfallMinor}`,
    );
    process.stdout.write(
      `PRESS MONEY ${where}: ${paper.organizationId}\n  ${year.join("\n  ")}\n  ${home} paid in ${receipt!.id} (${receipt!.sourceRef.id}: ${own.beforeMinor - own.afterMinor} from ${payerId}, ${to.afterMinor - to.beforeMinor} to the paper)\n  ad ${ad.id}: ${ad.advertiserId} paid ${ad.amountMinor} in ${ad.transferId} in ${adReceipt.id} (its cash ${buyer.beforeMinor} to ${buyer.afterMinor}; the paper's ${seller.beforeMinor} to ${seller.afterMinor})\n`,
    );
    return;
  }
  throw new Error(
    `no drawn place showed the paper's money: ${tried.join("; ")}`,
  );
}, 1_800_000);
