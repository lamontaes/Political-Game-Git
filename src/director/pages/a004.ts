import source from "../../../data/english/exchanges/A004-C.json" with { type: "json" };
import { ownerOfBusiness } from "../../core2/business-reads";
import {
  JOB_OFFERED_EVENT,
  personalOfferToday,
} from "../../core2/modules/jobs";
import { coreAPI } from "../../core2/state";
import type { CoreState } from "../../core2/types";
import { fullName } from "../../english/said-as";
import type { PersonId } from "../../core2/types";
interface OfferCall {
  typeKey: "job-offer";
  askedId: PersonId;
  askerId: PersonId;
  cause: {
    id: string;
    facts: { offerId: string; offeredBy: string; invitedId: string };
  };
}
import { talksWith } from "../talks";
import { organizationName, spokenDate } from "../words";
import type { PageTalk, Bit } from "./page-format";
import {
  answerTalk,
  silentTalk,
  viewTalk,
  type Meanings,
  type PageWorld,
} from "./page-talk";

// A004 Part One C. Paragraph numbers count nonempty source paragraphs.
// 37 requires a separate accepted job. Neither an application nor a past job counts.
function bits(at: number): Bit[] {
  const s = source.find((x) => x.at === at)!.text;
  const text = s.startsWith("Them: ")
    ? s.slice(6)
    : s.match(/^[0-9]+\. "([^"]+)"/)![1]!;
  return text
    .split(/(\[[^\]]+\])/)
    .filter(Boolean)
    .map((t) => (t.startsWith("[") ? { blank: t.slice(1, -1) } : { say: t }));
}
const them = (at: number) => ({ who: "Them", at, bits: bits(at) });
const pick = (at: number) => ({ at, bits: bits(at), then: [them(at + 1)] });
const meanings: Meanings = (key, at) => ({
  fills: key === "the day" ? (at === 36 ? "start" : "deadline") : key,
});

export function personalCall(core: CoreState, scene: OfferCall) {
  const { cause, askedId, askerId } = scene;
  if (
    scene.typeKey !== "job-offer" ||
    core.durableLog.get(cause.id)?.kind !== JOB_OFFERED_EVENT ||
    askedId !== core.playerId ||
    !cause.facts.offerId
  )
    return;
  const api = coreAPI(core);
  const terms = personalOfferToday(api, cause.facts.offerId);
  if (!terms) return;
  const { offer, startsAt, startMinute, endMinute, weeklyMinutes } = terms;
  const owner = core.people.get(askerId),
    org = core.organizations.get(offer.organizationId);
  const row = talksWith(core, askedId, askerId);
  if (
    !owner?.alive ||
    !org ||
    askerId !== offer.offeredBy ||
    ownerOfBusiness(api, org.id) !== askerId ||
    cause.facts.invitedId !== askedId ||
    cause.facts.offeredBy !== askerId ||
    row?.workRecord !== offer.positionId ||
    !row.workReply?.startsWith("A001:")
  )
    return;
  const names: Record<string, string> = {
    "their name": fullName(owner),
    "the place": organizationName(org),
    start: spokenDate(startsAt, core.date),
    deadline: spokenDate(offer.deadline, core.date),
  };
  const world: PageWorld = { fill: (key) => names[key], fact: () => undefined };
  const page: PageTalk = {
    opens: [them(33)],
    picks: [
      pick(35),
      pick(40),
      ...(core.date < offer.deadline ? [pick(42)] : []),
    ],
    silence: [them(45)],
  };
  const view = viewTalk(page, meanings, world);
  const silence = silentTalk(page, meanings, world)?.lines[0];
  if (!view?.opens.lines[0] || !silence) return;
  const line = (at: number, text: string, move: string, mine = false) => ({
    n: at,
    role: mine ? "asked" : "asker",
    step: mine ? "reply" : at === 33 ? "state" : "follow",
    speakerId: mine ? askedId : askerId,
    speaker: fullName(core.people.get(mine ? askedId : askerId)!),
    text,
    move,
    register: "scene-talk",
    key: scene.typeKey,
    purpose: scene.typeKey,
    round: at === 33 ? 0 : 1,
    parts: ["A004:" + at],
    slotRecordIds: [offer.id, offer.positionId, row.id],
    asks: text.endsWith("?"),
    invites: false,
  });
  type Line = ReturnType<typeof line>;
  const tree: {
    lines: Line[];
    replies: {
      line: Line;
      next: { lines: Line[]; replies: never[]; end: { outcome: string } };
    }[];
  } = { lines: [], replies: [] };
  for (const p of view.picks) {
    const response = answerTalk(page, p.at, meanings, world)?.lines[0];
    if (!response) return;
    tree.replies.push({
      line: line(
        p.at,
        p.text,
        p.at === 35 ? "agree" : p.at === 40 ? "decline" : "ask",
        true,
      ),
      next: {
        lines: [line(response.at, response.text, "answer")],
        replies: [],
        end: {
          outcome: p.at === 35 ? "resolved" : p.at === 40 ? "refused" : "open",
        },
      },
    });
  }
  return {
    tree,
    opening: line(33, view.opens.lines[0].text, "offer"),
    silence: line(45, silence.text, "answer"),
    terms: {
      id: offer.id,
      positionId: offer.positionId,
      title: offer.title,
      hourlyMinor: offer.hourlyMinor,
      deadline: offer.deadline,
      startsAt,
      startMinute,
      endMinute,
      weeklyMinutes,
    },
  };
}

export function offeredCall(
  core: Readonly<CoreState>,
  id: string,
  player: PersonId,
  employer: PersonId,
) {
  const facts = core.durableLog.get(id)?.facts;
  if (
    !facts ||
    typeof facts.offerId !== "string" ||
    facts.invitedId !== player ||
    facts.offeredBy !== employer
  )
    return;
  const offer = personalCall(core as CoreState, {
    typeKey: "job-offer",
    askedId: player,
    askerId: employer,
    cause: {
      id,
      facts: { offerId: facts.offerId, invitedId: player, offeredBy: employer },
    },
  });
  if (!offer) return;
  return {
    ...offer,
    page: "A004",
    typeKey: "job-offer",
    askerId: employer,
    mayLeave: true,
    opening: [offer.opening],
  };
}
