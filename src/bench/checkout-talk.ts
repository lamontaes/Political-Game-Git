import type { CoreState, PersonId } from "../core2/types";
import type { Conversation, ConversationLine } from "../director/conversation";
import type { Spoken } from "../director/pages/page-talk";
import { heardVoice } from "../director/speaker-voice";
import { checkoutFacts } from "./checkout";
import { sceneNow, state, togetherNow } from "./session-state";

type Facts = NonNullable<ReturnType<typeof checkoutFacts>>;
type Exchange = NonNullable<Facts["exchange"]>;
export type CounterConversation = Conversation & {
  checkout?: { voice: number; date: string; exchange: Exchange };
};

// H002 only. The existing page reader decides the words and which answers exist.
// Keep the original offer until the player responds, since opening it introduces them.
function current(core: CoreState, playerId: PersonId, themId: PersonId) {
  const visit = state.visit;
  if (!visit || visit.date !== core.date) return;
  const at = togetherNow(core, playerId);
  const presentIds = sceneNow(core, playerId).people.map(
    (p) => p.personId as PersonId,
  );
  const facts = checkoutFacts(
    { core, playerId, themId, at, byPhone: false },
    { ...visit, presentIds },
  );
  return (
    facts && { ...facts, presentIds, at, organizationId: visit.organizationId }
  );
}

function spoken(
  lines: readonly Spoken[],
  person: PersonId,
): ConversationLine[] {
  return lines.map(({ at, text }) => ({
    speakerId: person,
    subjectId: "H002",
    kind: "H002",
    act: "tell",
    text,
    sourceRecordIds: [person, "H002:" + at],
  }));
}

export function openCheckout(
  core: CoreState,
  playerId: PersonId,
  otherId: PersonId,
): CounterConversation | undefined {
  const f = current(core, playerId, otherId);
  if (!f?.exchange) return;
  const { exchange, voice, presentIds, at, organizationId } = f;
  const lines = spoken(exchange.view.opens.lines, otherId);
  if (!lines.length || !heardVoice(core, otherId, voice)) return;
  return {
    playerId,
    otherId,
    presentIds,
    lines,
    choices: exchange.view.picks.map((p) => ({
      key: "H002:" + p.at,
      text: p.text,
      move: "plain",
      answers: "H002",
      lie: false,
      sourceRecordIds: ["H002:" + p.at],
    })),
    used: [],
    recorded: [],
    lies: [],
    topics: ["H002"],
    visitOrganizationId: organizationId,
    minuteOfDay: at.minuteOfDay,
    checkout: { voice, date: at.date, exchange },
  };
}

export function respondAtCheckout(
  core: CoreState,
  c: CounterConversation,
  key: string | null,
): CounterConversation {
  const held = c.checkout;
  if (!held || !c.choices.length) throw new Error("Not an offered line");
  const f = current(core, c.playerId, c.otherId);
  if (
    !f ||
    held.date !== core.date ||
    f.organizationId !== c.visitOrganizationId ||
    f.at.minuteOfDay !== c.minuteOfDay ||
    f.voice !== held.voice
  )
    throw new Error("Not an offered line");
  const pick = held.exchange.view.picks.find((p) => "H002:" + p.at === key);
  const result =
    key === null
      ? held.exchange.silence()
      : pick && held.exchange.answer(pick.at);
  if (!result) throw new Error("Not an offered line");
  const said: ConversationLine[] = pick
    ? [
        {
          speakerId: c.playerId,
          subjectId: "H002",
          kind: "H002",
          act: "answer",
          text: pick.text,
          sourceRecordIds: ["H002:" + pick.at],
        },
      ]
    : [];
  return {
    ...c,
    choices: [],
    lines: [...c.lines, ...said, ...spoken(result.lines, c.otherId)],
  };
}
