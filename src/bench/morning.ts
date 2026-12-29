/**
 * The President's morning folder: a page for each thing the records hold for
 * them that morning (a new monthly jobs figure, an empty cabinet post, a bill
 * on the desk). A number the records do not hold is left off its page.
 */
import { fullName } from "../english/said-as";
import { daysBetween, makeIsoDate } from "../core2/kernel/dates";
import { nationalPanel } from "../core2/macro-reads";
import {
  nominationsOpen,
  nominationTally,
} from "../core2/office-day-federal-president";
import { deskWaiting, officeActsOf } from "../core2/modules/office-day";
import { federalSeatOf } from "../core2/office-day-federal";
import { coreAPI } from "../core2/state";
import type { CoreState } from "../core2/types";
import { billStage } from "./bill-stage";
import { billItem, deskView } from "./office";
import { faceOf, scenePlace } from "./scene";

/** How many names a post's page offers. */
const NAMES = 3;

export function morningFolder(core: CoreState, me: string | undefined) {
  const api = coreAPI(core);
  if (!me || federalSeatOf(api, me)?.kind !== "president")
    return { president: false as const, date: core.date, pages: [] };
  return {
    president: true as const,
    date: core.date,
    pages: [
      ...figurePage(core, me),
      ...postPages(core, me),
      ...billPages(core, me),
    ],
  };
}

/** The latest monthly jobs figure, on the first morning the President has it. */
function figurePage(core: CoreState, me: string) {
  const api = coreAPI(core);
  const months = nationalPanel(api).months;
  const latest = months.at(-1);
  if (!latest) return [];
  const told = officeActsOf(api, me).some(
    (act) =>
      act.kind === "daily-brief" &&
      act.date < core.date &&
      act.detail?.startsWith(`${latest.id}:`),
  );
  if (told) return [];
  return [
    {
      kind: "figure" as const,
      now: latest.unemploymentPct,
      lastMonth: months.at(-2)?.unemploymentPct ?? null,
      yearAgo: months.at(-13)?.unemploymentPct ?? null,
    },
  ];
}

/** Each empty post, with the President's own first names and the Senate's count on each. */
function postPages(core: CoreState, me: string) {
  const api = coreAPI(core);
  const { place } = scenePlace(core, me);
  return nominationsOpen(api, me).map((post) => ({
    kind: "post" as const,
    post: post.postId,
    title: post.title,
    names: post.candidates.slice(0, NAMES).map(({ id }) => {
      const person = core.people.get(id);
      const job = person?.jobId ? core.jobs.get(person.jobId) : undefined;
      return {
        id,
        name: person ? fullName(person) : id,
        work: job && job.endsAt === undefined ? job.title : null,
        face: faceOf(core, id, place, true),
        senate: nominationTally(api, me, id),
      };
    }),
  }));
}

/** Each bill on the desk, with the days left and how each house voted. */
function billPages(core: CoreState, me: string) {
  const api = coreAPI(core);
  const reasons = new Map(
    deskView(core).map((row) => [row.billId, row.vetoReasons]),
  );
  return deskWaiting(api).map((bill) => {
    const signBy = (bill as typeof bill & { signBy?: string }).signBy;
    const item = billItem(core, bill);
    return {
      kind: "bill" as const,
      billId: bill.id,
      title: item.title ?? item.number,
      daysLeft: signBy
        ? daysBetween(makeIsoDate(core.date), makeIsoDate(signBy))
        : null,
      houses: billStage(core, bill.id, me).floor.map((vote) => ({
        chamber: vote.chamberTitle,
        yes: vote.yes.length,
        no: vote.no.length,
      })),
      vetoReasons: reasons.get(bill.id) ?? [],
    };
  });
}
