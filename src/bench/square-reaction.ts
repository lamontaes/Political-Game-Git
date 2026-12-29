import type { CoreState, PersonId } from "../core2/types";
import { statementSpeechId } from "../core2/modules/campaigns";
import { SPEECH_HEARD } from "../core2/modules/speech";
import {
  firstSpeech,
  firstSpeechWritten,
} from "../director/pages/first-speech";
import { laterSpeech } from "../director/pages/later-speech";
import type { PageMoment } from "../director/pages/page-world";
import {
  pageAt,
  openPage,
  answerPage,
  answerTo,
  type PageConversation,
} from "../director/pages/spots";
import type { Answered, TalkView } from "../director/pages/page-talk";
import { shownMinute } from "./session-state";
import { coreAPI } from "../core2/state";
import { filingsOfPerson } from "../core2/modules/elections";
import type { speechGive } from "./campaign";

type Scene = ReturnType<typeof speechGive>["scene"];
interface Visit {
  moment: PageMoment;
  scene: Scene;
  read: typeof firstSpeech;
  lines: NonNullable<ReturnType<typeof firstSpeech>>;
  step: number;
  name: string;
  listener?: {
    talk: PageConversation;
    view: TalkView;
    name: string;
    answer?: Answered;
    pick?: number | "silent";
  };
}
const present = new WeakMap<CoreState, Visit>();
function screen(v: Visit) {
  const { scene, moment, listener: r, step } = v;
  const id = moment.recordId;
  return r
    ? {
        id,
        scene,
        other: r.talk.otherId,
        name: r.name,
        view: r.view,
        answer: r.answer,
        pick: r.pick,
      }
    : {
        id,
        scene,
        other: moment.playerId,
        name: v.name,
        speech: v.lines[step],
        step,
      };
}

/**
 * For a first speech, the stands and places the writers have words for; null
 * when nothing is written for this speaker (they have spoken before, or none
 * of their stands is one of the written ones), and every place is offered.
 */
export function writtenFirstSpeech(
  core: CoreState,
  playerId: PersonId,
  contestId: string,
  stands: readonly { question: string; position: number }[],
  venues: readonly string[],
) {
  const found = stands.flatMap((stand) =>
    venues
      .filter((venue) =>
        firstSpeechWritten(
          {
            core,
            playerId,
            // Nothing written for a first speech turns on the hour.
            at: { date: core.date, minuteOfDay: 0, outing: true },
            byPhone: false,
            contestId,
            subject: stand.question,
          },
          venue,
          stand.position,
        ),
      )
      .map((venue) => ({ question: stand.question, venue })),
  );
  return found.length
    ? {
        questions: [...new Set(found.map((row) => row.question))],
        venues: [...new Set(found.map((row) => row.venue))],
      }
    : null;
}

export function afterSpeech(
  core: CoreState,
  playerId: PersonId,
  input: Parameters<typeof speechGive>[2],
  scene: Scene,
  page: "B008c-square" | "B008c-square-v2" | "B008c-square-v3" | null,
) {
  present.delete(core);
  if (!page) return null;
  const minuteOfDay = shownMinute();
  const filing = filingsOfPerson(coreAPI(core), playerId).find(
    (f) => f.id === input.filingId,
  );
  const speaker = core.people.get(playerId);
  const id = statementSpeechId(playerId, core.date, {
    act: "speech",
    venue: input.venue,
  });
  const event = core.durableLog.get(id);
  const recordId = event?.facts?.occasionId;
  if (
    !filing ||
    !speaker?.givenName ||
    !speaker.familyName ||
    minuteOfDay === undefined ||
    event?.kind !== SPEECH_HEARD ||
    typeof recordId !== "string"
  )
    return null;
  // Earlier saved requests ended at an empty scene. Do not open a new
  // conversation while replaying them.
  const empty = page === "B008c-square-v2" && event.witnessIds?.length === 0;
  for (const person of empty ? [undefined] : scene.people) {
    const moment: PageMoment = {
      core,
      playerId,
      ...(person && { themId: person.personId as PersonId }),
      at: { date: core.date, minuteOfDay, outing: true },
      byPhone: false,
      contestId: filing.contestId,
      recordId,
      subject: input.question,
      delivery: { id, phase: "speaking", sentences: [], responses: [] },
    };
    const read = page === "B008c-square-v3" ? laterSpeech : firstSpeech;
    const lines = read(moment);
    if (!lines) continue;
    const visit = {
      moment,
      scene,
      lines,
      read,
      step: 0,
      name: speaker.givenName + " " + speaker.familyName,
    };
    present.set(core, visit);
    return screen(visit);
  }
  return null;
}

// The first line a listener hears is not permission to speak. Only the last
// Continue opens a conversation and records the person's voice.
// B006b 282: one person may approach after a speech per game day.
// Opening the talk, even if the player leaves, uses that turn. Like the
// current paragraph, this is rebuilt by the recorded Continue requests.
const approached = new WeakMap<CoreState, string>();
function approach(core: CoreState, v: Visit) {
  if (v.read === laterSpeech && approached.get(core) === core.date) return;
  const { moment, scene } = v;
  const body = v.lines[1];
  if (!moment.delivery || !moment.recordId || !body) return;
  const first = body.text.match(/^.*?[.!?](?=\s|$)/u)?.[0];
  const ids = scene.people.map((p) => p.personId as PersonId);
  for (const person of scene.people) {
    const found = pageAt(
      {
        ...moment,
        themId: person.personId as PersonId,
        delivery: {
          ...moment.delivery,
          phase: "finished",
          sentences: first ? [{ record: moment.recordId, first }] : [],
        },
      },
      "after-speech",
    );
    if (!found || found === "none") continue;
    approached.set(core, core.date);
    v.listener = {
      talk: openPage(core, found, ids),
      view: found.view,
      name: person.name,
    };
    return;
  }
}

export function atSquare(
  core: CoreState,
  playerId: PersonId,
  press?: URLSearchParams,
) {
  const v = present.get(core);
  if (
    !v ||
    v.moment.playerId !== playerId ||
    v.moment.at.date !== core.date ||
    v.moment.at.minuteOfDay !== shownMinute()
  )
    return null;
  const r = v.listener;
  if (!press) return screen(v);
  if (
    press.get("id") !== v.moment.recordId ||
    press.get("other") !== (r?.talk.otherId ?? playerId)
  )
    return null;
  const action = press.get("action");
  if (!r) {
    if (
      action !== "continue" ||
      press.get("step") !== String(v.step) ||
      !v.read(v.moment)
    )
      return null;
    v.step++;
    if (v.step < v.lines.length) return screen(v);
    if (v.moment.themId) approach(core, v);
    if (v.listener) return screen(v);
  } else if (action !== (r.answer ? "continue" : "leave")) {
    if (r.answer || !r.talk.page.now) return null;
    const pick =
      action === "silent" && r.view.silence
        ? null
        : r.view.picks.find((p) => String(p.at) === action)?.at;
    if (pick === undefined) return null;
    const answer = answerTo(r.talk.page.now, pick);
    if (!answer) return null;
    r.talk = answerPage(
      core,
      r.talk,
      pick === null ? null : r.talk.page.code + ":" + pick,
    );
    r.answer = answer;
    r.pick = pick ?? "silent";
    return screen(v);
  }
  present.delete(core);
  return { closed: true };
}
