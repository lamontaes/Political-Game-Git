import imported from "../../data/english/pages/O101.json" with { type: "json" };
import facts from "../../data/english/pages/facts.json" with { type: "json" };
import type { CoreState, PersonId } from "../core2/types";
import type { Conversation, ConversationLine } from "../director/conversation";
import { isOnShift } from "../director/shift";
import { openingArrivalMinute } from "../director/opening-evening";
import type { OpeningStory } from "../director/opening-story";
import { talksWith } from "../director/talks";
import { pageWorld } from "../director/pages/page-world";
import {
  answerTalk,
  holds,
  meaningsFor,
  PART,
  silentTalk,
  viewTalk,
  type Spoken,
  type MeaningRow,
} from "../director/pages/page-talk";
import type { WrittenPage } from "../director/pages/page-format";
const page = imported as WrittenPage;
const means = meaningsFor("O101", facts.rows as MeaningRow[]);
export type OpeningConversation = Conversation & {
  afterAddress?: { id: string; part: number };
};

// The pre-Day opening has no packet yet. The ordinary clock can already point
// at midnight tomorrow. Use the time and room used to draw this evening.
function stage(
  core: CoreState,
  opening: OpeningStory | undefined,
  playerId: PersonId,
  themId: PersonId,
  present: readonly string[],
  part: number,
) {
  if (
    !opening ||
    page.text !== "0853c0baba92d387" ||
    opening.date !== core.date ||
    opening.home.personId !== playerId ||
    themId === playerId ||
    !present.includes(themId) ||
    !opening.home.memberIds.includes(themId) ||
    !core.people.get(themId)?.alive ||
    opening.home.householdId !== core.people.get(playerId)?.householdId
  )
    return;
  const at = {
    date: opening.date,
    minuteOfDay: openingArrivalMinute(core, playerId),
    roomId: opening.home.householdId,
    outing: false,
  };
  if (isOnShift(core, themId, at.minuteOfDay)) return;
  const world = pageWorld({
    core,
    playerId,
    themId,
    opening,
    at,
    recordId: opening.id,
    byPhone: false,
  });
  const needs = means(PART, part)?.needs;
  if (
    !needs ||
    holds(world, needs) !== true ||
    world.fact("them.grown") !== true ||
    world.fact("them.watched-with-you") !== true ||
    world.fact("talk.just-ended") !== true
  )
    return;
  const talk = page.parts.find((p) => p.at === part)?.talks[0];
  const view = talk && viewTalk(talk, means, world);
  if (!view || !talk) return;
  const choices = view.picks.map((p) => ({
    key: "O101:" + p.at,
    text: p.text,
    move: "plain",
    answers: "O101",
    lie: false,
    sourceRecordIds: [opening.id, "O101:" + p.at],
  }));
  const spoken = (lines: readonly Spoken[]): ConversationLine[] =>
    lines.map((l) => ({
      speakerId: l.who ? themId : "",
      subjectId: opening.id,
      kind: l.who ? "O101" : "O101-narration",
      act: "tell",
      text: l.text,
      sourceRecordIds: [opening.id, "O101:" + l.at],
      ...(l.who ? {} : { told: true }),
    }));
  return { talk, world, at, choices, spoken, opens: spoken(view.opens.lines) };
}
export function homeTalk(
  core: CoreState,
  opening: OpeningStory | undefined,
  playerId: PersonId,
  otherId: PersonId,
  presentIds: readonly string[],
): OpeningConversation | undefined {
  if (!opening || talksWith(core, playerId, otherId)?.lastDate === opening.date)
    return;
  const s = stage(core, opening, playerId, otherId, presentIds, 7);
  if (!s) return;
  return {
    playerId,
    otherId,
    presentIds,
    lines: s.opens,
    choices: s.choices,
    used: [],
    recorded: [],
    lies: [],
    topics: ["O101"],
    minuteOfDay: s.at.minuteOfDay,
    afterAddress: { id: opening.id, part: 7 },
  };
}
export function homeReply(
  core: CoreState,
  opening: OpeningStory | undefined,
  c: OpeningConversation,
  key: string | null,
): OpeningConversation {
  const h = c.afterAddress;
  if (!opening || !h || h.id !== opening.id || !c.choices.length)
    throw Error("Not an offered line");
  const here = stage(
    core,
    opening,
    c.playerId,
    c.otherId,
    c.presentIds,
    h.part,
  );
  const pick = here?.choices.find((p) => p.key === key);
  if (!here || (!pick && key !== null)) throw Error("Not an offered line");
  const reply = pick
    ? answerTalk(here.talk, Number(pick.key.split(":")[1]), means, here.world)
    : silentTalk(here.talk, means, here.world);
  const next =
    h.part !== 7
      ? 711
      : pick?.key === "O101:10" &&
          here.world.fact("president.close-election") === true
        ? 216
        : 138;
  const then = stage(core, opening, c.playerId, c.otherId, c.presentIds, next);
  if (!reply || !then) throw Error("Not an offered line");
  const lines = [...c.lines];
  if (pick)
    lines.push({
      speakerId: c.playerId,
      subjectId: h.id,
      kind: "O101",
      act: "answer",
      text: pick.text,
      sourceRecordIds: pick.sourceRecordIds,
    });
  lines.push(...here.spoken(reply.lines), ...then.opens);
  return {
    ...c,
    lines,
    choices: then.choices,
    afterAddress: { id: h.id, part: next },
  };
}
