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
  const previous =
    !first && yes && !!pledge.firstDate && pledge.firstDate < core.date;
  if (!first && !previous) return;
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
  if (!yes && !rival) return;
  const warmer = cause.warmthAfter > cause.warmthBefore;
  // H117 D1 requires ordinary mood. Otherwise let the player begin with
  // the writer's own question instead of assigning a mood to the resident.
  const plain = other.affect.mood === other.affect.moodBaseline;
  const start: VoteStep = previous || plain ? "hello" : "about";
  const knows = previous || other.knownIds.has(playerId);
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
  const opens =
    start === "hello"
      ? lines("H117", previous ? 213 : 13)
      : { lines: [], keeps: [] };
  const view = (step: VoteStep, introduce: boolean): TalkView => {
    let picks: Offered[];
    switch (step) {
      case "hello":
        // D9's promise to come back needs a promise record.
        picks = previous
          ? options("H117", 219, 223, 227)
          : options("H117", 15, 19, 23, 27);
        break;
      case "about":
        picks = knows
          ? options("H113", 59, 61, 63, 65)
          : options("H113", 21, 23, 25, 27);
        if (introduce && !knows)
          picks = picks.map((p) => ({
            ...p,
            text: pick("H113", 17).text + " " + p.text,
          }));
        break;
      case "listen":
        // T1's last two choices would change warmth again.
        picks = options("H113", 94, 98);
        break;
      case "vote":
        picks = options("H117", 320, 322, 324, 326);
        break;
    }
    return { opens, picks, silence: step !== "about" };
  };
  const answer = (
    step: VoteStep,
    at: number | "silent",
  ): { next: VoteStep; said: Answered; done?: boolean } => {
    if (at === "silent") {
      if (step === "listen") return { next: "vote", said: lines("H113", 116) };
      return {
        next: step,
        said: lines("H117", step === "vote" ? 330 : previous ? 233 : 33),
      };
    }
    switch (step) {
      case "hello":
        return {
          next: at === 219 ? "vote" : "about",
          said: lines("H117", at + 2),
        };
      case "about":
        return { next: "listen", said: lines("H113", 92) };
      case "listen":
        return { next: "vote", said: lines("H113", at + 2) };
      case "vote":
        return {
          next: step,
          done: true,
          said: {
            lines: [
              ...(yes
                ? lines("H117", warmer ? 338 : 332).lines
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
