// The evening's talk: the writers' words (data/english/fundraiser.json), one
// node at a time, and what the player has picked, read from the meeting's steps.
import script from "../../data/english/fundraiser.json";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import { contestOf } from "../core2/modules/elections";
import { officeInSentence } from "../core2/person-work";
import { officeDayParameter } from "../core2/office-day-calendar";
import { weekdayOf } from "../core2/kernel/dates";
import { playerNowV1 } from "../core2/player-stops-v1";
import {
  askDonorRoom,
  campaignFor,
  donorMeetingFor,
  enterDonorRoom,
  recordDonorMeetingStep,
  type DonorMeetingRow,
} from "../core2/modules/campaigns";

type Node = "what" | "looks" | "why" | "how";
interface Choice {
  id: string;
  say?: string;
  asks?: boolean;
  /** The clock the words name: "tonight", or "a weeknight". */
  when?: "evening" | "weeknight";
  reply: string[][];
}
const NODES = script.nodes as unknown as Record<
  Node,
  { lines: string[][]; choices: Choice[]; silent: Choice }
>;
const all = (node: Node) => [...NODES[node].choices, NODES[node].silent];
const picked = (meeting: DonorMeetingRow, node: Node) =>
  all(node).find((c) => meeting.steps.some((s) => s.choiceId === c.id));

/** Whether the words fit the clock the player is standing in. */
function fits(core: CoreState, candidateId: PersonId, choice: Choice) {
  if (!choice.when) return true;
  const now = playerNowV1(core, candidateId);
  if (now.minuteOfDay < officeDayParameter("eveningMeetingMinute"))
    return false;
  const day = weekdayOf(now.date);
  return choice.when === "evening" || (day >= 1 && day <= 4);
}
const offered = (core: CoreState, meeting: DonorMeetingRow, node: Node) => {
  const candidate = campaignFor(coreAPI(core), meeting.filingId).candidateId;
  return NODES[node].choices.filter((c) =>
    fits(core, candidate as PersonId, c),
  );
};

/** The question in front of the player, if any. */
function nodeOf(meeting: DonorMeetingRow): Node | undefined {
  if (meeting.step === "kitchen")
    return picked(meeting, "what") ? undefined : "what";
  if (meeting.step === "asked") return undefined;
  return (["looks", "why", "how"] as const).find((n) => !picked(meeting, n));
}

/** The evening is over once the player has answered how they ask. */
export const eveningOver = (meeting: DonorMeetingRow) =>
  meeting.step === "asked" || !!picked(meeting, "how");

/** What the talk box holds now, or nothing once it has been put away. */
export function fundraiserTalk(core: CoreState, meeting: DonorMeetingRow) {
  const api = coreAPI(core);
  const candidate = core.people.get(
    campaignFor(api, meeting.filingId).candidateId,
  )!;
  const office = contestOf(
    api,
    campaignFor(api, meeting.filingId).contestId as Parameters<
      typeof contestOf
    >[1],
  )!;
  const words = (text: string) =>
    text
      .replace("[your first name]", candidate.givenName)
      .replace("[the office]", officeInSentence(office.title));
  const node = nodeOf(meeting);
  const last = meeting.steps.at(-1)?.choiceId;
  const from = (["how", "why", "looks", "what"] as const).find((n) =>
    all(n).some((c) => c.id === last),
  );
  // A reply stays up until the next pick; the kitchen's goes when the player
  // walks into the room, and the last one when they press Continue.
  const said =
    from && (from === "what") === (meeting.step === "kitchen")
      ? all(from).find((c) => c.id === last)
      : undefined;
  if (!node && !said) return undefined;
  const line = ([who, text]: string[]) => ({
    text: words(text!),
    mine: who === "you",
    told: who === "",
  });
  const own =
    said?.say && said.reply[0]![0] !== "you"
      ? [["you", said.say.replace(/^"|"$/g, "")]]
      : [];
  return {
    speakerId: meeting.hostId,
    name: core.people.get(meeting.hostId)!.givenName,
    lines: [
      ...[...own, ...(said?.reply ?? [])].map(line),
      ...(node ? NODES[node].lines.map(line) : []),
    ],
    choices: node
      ? offered(core, meeting, node).map((c) => ({
          key: c.id,
          text: c.say!.replace(/^"|"$/g, ""),
        }))
      : [],
    silent: node ? NODES[node].silent.id : undefined,
  };
}

/** The player picks a line, or says nothing. */
export function sayAtFundraiser(
  core: CoreState,
  meetingId: string,
  choiceId: string,
) {
  const api = coreAPI(core);
  const meeting = donorMeetingFor(api, meetingId);
  const node = nodeOf(meeting);
  const choice =
    node &&
    [...offered(core, meeting, node), NODES[node].silent].find(
      (c) => c.id === choiceId,
    );
  if (!choice) throw new Error(`That was not there to say: ${choiceId}`);
  const heard =
    meeting.step === "kitchen"
      ? [meeting.hostId as PersonId]
      : [...meeting.presentIds];
  recordDonorMeetingStep(api, meetingId, {
    choiceId,
    heardIds: heard,
    spokeIds: [meeting.hostId],
  });
  if (choice.asks) askDonorRoom(api, meetingId);
}

/** Continue: from the kitchen's answer into the living room. */
export function goOnAtFundraiser(core: CoreState, meetingId: string) {
  enterDonorRoom(coreAPI(core), meetingId);
}
