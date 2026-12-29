import words from "../../data/english/exchanges/H117.json" with { type: "json" };
import { raceLive } from "../core2/campaign-day";
import { spokenDate } from "../core2/kernel/dates";
import {
  pledgeOf,
  CAMPAIGNS_MODULE_ID,
  type CauseRow,
} from "../core2/modules/campaigns";
import { contestOf, filingsOfPerson } from "../core2/modules/elections";
import { officeInSentence } from "../core2/person-work";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import type { Answered, Offered, TalkView } from "../director/pages/page-talk";
import { speakerVoice } from "../director/speaker-voice";
import { talksWith } from "../director/talks";

export type VoteStep = "hello" | "about" | "listen" | "vote";
type Page = keyof typeof words;
const lines = (page: Page, at: number): Answered => ({
  lines: [
    { at, who: "Them", text: words[page].find((l) => l.at === at)!.text },
  ],
  keeps: [],
});

// The campaign already asked at the door. A pledge must belong to this
// very knock. A warmer impression, an earlier yes or a signature won't do.
export function voteDoor(
  core: CoreState,
  playerId: PersonId,
  themId: PersonId,
  contestId: string,
  recordId: string,
  first: boolean,
) {
  const api = coreAPI(core);
  const pledge = pledgeOf(api, themId, playerId, contestId);
  const yes =
    pledge?.date === core.date &&
    pledge.causeId === recordId &&
    pledge.canvasserId === playerId;
  const contest = contestOf(api, contestId);
  const filing = filingsOfPerson(api, playerId).find(
    (f) => f.contestId === contestId,
  );
  const player = core.people.get(playerId);
  const other = core.people.get(themId);
  if (
    !contest ||
    !filing ||
    !raceLive(api, filing) ||
    !player?.alive ||
    !other?.alive
  )
    return;
  // A return is a previous recorded knock, not a previous promise to vote.
  const previous = !first;
  const cause = api
    .moduleState(CAMPAIGNS_MODULE_ID)
    .table("causes")
    .get(recordId) as unknown as CauseRow | undefined;
  if (
    !cause ||
    cause.actorId !== playerId ||
    cause.voterId !== themId ||
    cause.date !== core.date ||
    cause.act !== "door"
  )
    return;
  // Use the answer at the knock, never a fresh ranking when the player taps.
  const rival =
    cause.doorRivalId && cause.doorRivalId !== playerId
      ? core.people.get(cause.doorRivalId)
      : undefined;
  // No recorded preference is not a refusal, an undecided voter, or a yes.
  // They can still have the writer's ordinary conversation; its vote ask
  // is left out when the knock supplies no answer to it.
  const asksVote = yes || !!rival;
  // Cleo's marks: the complete D1/T1/A1-or-A7/E1 path shares these
  // voices. A resident never changes their voice to fit a written path.
  const voice = speakerVoice(core, themId);
  if (![4, 6, 7].includes(voice)) return;
  // H117 D1 requires ordinary mood. Otherwise let the player begin with
  // the writer's own question instead of assigning a mood to the resident.
  const plain = other.affect.mood === other.affect.moodBaseline;
  const lastTalk = talksWith(core, playerId, themId)?.lastDate;
  const metBefore = previous && !!lastTalk && lastTalk < core.date;
  const returningHello = metBefore && [4, 6].includes(voice);
  const start: VoteStep =
    returningHello || (!metBefore && plain) ? "hello" : "about";
  const knows = metBefore || other.knownIds.has(playerId);
  const pick = (page: Page, at: number): Offered => ({
    at,
    text: words[page]
      .find((l) => l.at === at)!
      .text.replace("[first name]", player.givenName)
      .replace("[the office]", officeInSentence(contest.title))
      .replace("[the date]", spokenDate(contest.electionDate)),
  });
  const options = (page: Page, ...ids: number[]) =>
    ids.map((at) => pick(page, at));
  const afterListening = (at: number) => ({
    next: "vote" as const,
    said: asksVote
      ? lines("H113", at)
      : {
          lines: [...lines("H113", at).lines, ...lines("H117", 673).lines],
          keeps: [],
        },
    done: !asksVote,
  });
  const opens =
    start === "hello"
      ? lines("H117", returningHello ? 213 : 13)
      : { lines: [], keeps: [] };
  const view = (
    step: VoteStep,
    introduce: boolean,
    askedHow = false,
  ): TalkView => {
    let picks: Offered[];
    switch (step) {
      case "hello":
        // D9's promise to come back needs a promise record.
        picks = returningHello
          ? options("H117", 219, 223, 227)
          : options("H117", 15, 19, 23, 27);
        break;
      case "about":
        picks = knows
          ? options("H113", ...(askedHow ? [61, 63, 65] : [59, 61, 63, 65]))
          : options("H113", 21, 23, 25, 27);
        if (introduce && !knows)
          picks = picks.map((p) => ({
            ...p,
            text: pick("H113", 17).text + " " + p.text,
          }));
        break;
      case "listen":
        // T1's last two choices would change warmth again.
        // The traffic light in 100 needs a record. It is not an ordinary
        // resident's default complaint, so its question stays out too.
        picks = options("H113", 94);
        break;
      case "vote":
        picks = asksVote ? options("H117", 320, 322, 324, 326) : [];
        break;
    }
    return {
      opens,
      picks,
      silence: step !== "about" && (step !== "vote" || asksVote),
    };
  };
  const answer = (
    step: VoteStep,
    at: number | "silent",
  ): { next: VoteStep; said: Answered; done?: boolean } => {
    if (at === "silent") {
      if (step === "listen") return afterListening(116);
      return {
        next: step,
        said: lines("H117", step === "vote" ? 330 : returningHello ? 233 : 33),
      };
    }
    switch (step) {
      case "hello":
        return {
          next: "about",
          said: lines("H117", at + 2),
        };
      case "about":
        return { next: "listen", said: lines("H113", 92) };
      case "listen":
        return afterListening(at + 2);
      case "vote":
        return {
          next: step,
          done: true,
          said: {
            lines: [
              ...(yes
                ? // A2's warmer answer has different marked voices from T1.
                  // A1 remains true for this actual recorded yes.
                  lines("H117", 332).lines
                : lines("H117", 396).lines.map((line) => ({
                    ...line,
                    text: line.text.replace(
                      "[the other candidate]",
                      () => rival!.givenName + " " + rival!.familyName,
                    ),
                  }))),
              ...lines("H117", 673).lines,
            ],
            keeps: [],
          },
        };
    }
  };
  return { view, answer, start };
}
