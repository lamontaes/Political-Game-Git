import type { CampaignRow } from "../../core2/modules/campaigns";
import type { WrittenPage } from "./page-format";
import type { PageMoment } from "./page-world";
import facts from "../../../data/english/pages/facts.json" with { type: "json" };
import {
  type MeaningRow,
  answerTalk,
  meaningsFor,
  viewTalk,
  type PageWorld,
} from "./page-talk";

// The same offer on the dial screen and on the receipt. The instruction
// above the choices is a page direction, never a line spoken on the phone.
export function donorRequest(page: WrittenPage, world: PageWorld) {
  if (page.code !== "H122" || page.text !== "7714b1a25894e13f") return;
  const talk = page.parts.find((p) => p.at === 478)?.talks[0];
  if (!talk) return;
  return viewTalk(
    talk,
    meaningsFor(page.code, facts.rows as unknown as MeaningRow[]),
    world,
  )?.picks.find((p) => p.at === 484);
}

/**
 * Read a settled call by its position in the filing's history. A date and
 * person are not a key: a second conversation can happen the same day.
 * Callers supply pageWorld(moment) and the current campaign record.
 * Selecting a reply never invokes the money or clock paths.
 */
export function donorReceipt(
  moment: PageMoment,
  world: PageWorld,
  campaign: CampaignRow,
  index: number,
  page: WrittenPage,
  replyAt?: number,
) {
  const { core, playerId, themId, contestId, at, recordId } = moment;
  const history = campaign.callHistory;
  const row = history?.[index];
  if (
    !moment.byPhone ||
    !themId ||
    !history ||
    !row ||
    campaign.candidateId !== playerId ||
    campaign.contestId !== contestId ||
    row.personId !== themId ||
    row.date !== at.date ||
    themId === playerId
  )
    return null;
  const donor = core.people.get(themId);
  if (!donor || !donor.givenName || !donor.familyName) return null;
  const prior = history.slice(0, index).filter((c) => c.personId === themId);
  const gift = row.why === "gave" && row.givenMinor > 0;
  if (gift) {
    const event = recordId ? core.durableLog.get(recordId) : undefined;
    const f = event?.facts;
    if (
      event?.kind !== "campaign-gift" ||
      event.date !== row.date ||
      f?.filingId !== campaign.filingId ||
      f.contestId !== contestId ||
      f.candidateId !== playerId ||
      f.donorId !== themId ||
      Number(f.amountMinor) !== row.givenMinor ||
      f.totalMinor !== f.amountMinor
    )
      return null;
  } else if (row.givenMinor !== 0 || row.why === "gave") return null;

  let part: number;
  let allowed: number[];
  if (
    prior.length === 1 &&
    prior[0]!.givenMinor === 0 &&
    prior[0]!.why !== "gave" &&
    row.givenMinor === 0
  ) {
    if (page.code !== "B023" || page.text !== "a94312e25ce00307") return null;
    part = 463;
    allowed = [471, 473];
  } else if (prior.length === 0 && (gift || row.why === "no-spare")) {
    if (page.code !== "H122" || page.text !== "7714b1a25894e13f") return null;
    part = gift ? 530 : 726;
    allowed = gift ? [533, 535] : [734];
  } else if (
    prior.length === 0 &&
    row.givenMinor === 0 &&
    ["not-warm", "small", "at-limit"].includes(row.why) &&
    (row.declinePart === 1114 ||
      (row.declinePart === 698 && row.why !== "at-limit"))
  ) {
    if (page.code !== "H122" || page.text !== "7714b1a25894e13f") return null;
    part = row.declinePart;
    allowed = part === 698 ? [701] : [];
  } else return null;
  const talk = page.parts.find((p) => p.at === part)?.talks[0];
  if (!talk) return null;
  const meanings = meaningsFor(page.code, []);
  const view = viewTalk(talk, meanings, world);
  if (!view) return null;
  const picks = view.picks.filter((p) => allowed.includes(p.at));
  if (
    (part === 1114
      ? view.picks.length !== 0 || view.opens.lines[0]?.at !== 1116
      : !picks.length) ||
    (replyAt !== undefined && !picks.some((p) => p.at === replyAt))
  )
    return null;
  const reply =
    replyAt === undefined
      ? undefined
      : answerTalk(talk, replyAt, meanings, world);
  if (reply === null) return null;
  const ask = donorRequest(page, world);
  if (page.code === "H122" && !ask) return null;
  return {
    filingId: campaign.filingId,
    index,
    personId: themId,
    name: [donor.givenName, donor.familyName].join(" "),
    date: row.date,
    givenMinor: row.givenMinor,
    source: page.code,
    ask,
    opens: view.opens,
    picks,
    reply,
  };
}
