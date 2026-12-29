import { viewOf, viewOn } from "../core2/modules/views";
import text from "../../data/english/after-broadcast.json" with { type: "json" };
import { familyFactsOf } from "../core2/closeness";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import { type Conversation } from "../director/conversation";
import { addressPoints } from "../director/opening-facts";
import {
  openingArrivalMinute,
  openingHousehold,
} from "../director/opening-evening";
import { keepVoice, speakerVoice } from "../director/speaker-voice";
import { watched } from "../director/pages/household-record";
import { pageWorld, type PageMoment } from "../director/pages/page-world";
import { pageAt, openPage } from "../director/pages/spots";
import { stagedSpeech } from "./montage";
import { state } from "./session-state";

type Line = number | number[];
type Reply = [Line, number?];
type Beat = {
  voice: number;
  opened: Line[];
  choices: Record<number, Reply>;
  quiet: Reply;
};
const beats = text.steps as unknown as Record<number, Beat>;
const words = text.words as Record<number, string | string[]>;
type Detail = {
  id: string;
  question: string;
  subject: string;
  detail: string;
  stand: "with" | "against" | "unsure";
  negative: boolean;
  child: boolean;
  beat: number;
};
type HomeTalk = Conversation & { missed: Detail };
export function isMissed(t: Conversation): t is HomeTalk {
  return "missed" in t;
}

function remember(
  core: CoreState,
  person: PersonId,
  id: string,
  key: string,
  value: string,
) {
  coreAPI(core).observe(person, {
    key: "home:" + id + ":" + key,
    value,
    sourceId: id,
    learnedAt: core.date,
    access: "perceived",
  });
}

// Match the staged cutaways back to the recorded policy, not a planned sentence.
function subject(m: PageMoment): Omit<Detail, "beat" | "child"> | undefined {
  const { core, playerId, themId, opening, recordId: id } = m;
  if (!opening || !id || !themId) return;
  const prefix = "broadcast:" + id + ":";
  const saw = (p: PersonId, n: number) =>
    core.knowledgeByPerson.get(p)?.get(prefix + n)?.sourceId === id;
  const rows = stagedSpeech(core, id).sentences;
  const parts = [...new Set(rows.map((r) => r.part))];
  const points = addressPoints(opening).filter((p) => p.kind === "policy");
  for (const point of points) {
    const indices = rows
      .filter((r) => r.sources.includes("question:" + point.question))
      .map((r) => parts.indexOf(r.part) + 1);
    if (
      !indices.length ||
      indices.some((n) => saw(playerId, n)) ||
      !indices.every((n) => saw(themId, n))
    )
      continue;
    const entry = text.subjects[point.question as keyof typeof text.subjects];
    if (!entry || !point.stance) return;
    const detail =
      point.stance === "for"
        ? entry.for
        : "against" in entry
          ? entry.against
          : undefined;
    if (!detail) return;
    const api = coreAPI(core as CoreState);
    const lean = viewOf(api, themId)?.lean;
    const opinion =
      lean === undefined ? 0 : viewOn(api, themId, point.question, lean);
    return {
      id,
      question: point.question,
      subject: entry.name,
      detail,
      negative: point.stance === "against",
      stand: !opinion
        ? "unsure"
        : opinion > 0 === (point.stance === "for")
          ? "with"
          : "against",
    };
  }
}

function advance(core: CoreState, t: HomeTalk, reply?: Reply): HomeTalk {
  const { playerId, otherId, missed: d } = t;
  const lines = [...t.lines];
  function say(row: Line) {
    const at =
      typeof row === "number"
        ? row
        : row.length === 2
          ? row[Number(d.negative)]!
          : row[["with", "against", "unsure"].indexOf(d.stand)]!;
    if (!at) return;
    const line = words[at] as string;
    if (line.includes("[the subject]"))
      remember(core, playerId, d.id, "subject", otherId + ":" + d.question);
    if (line.includes("[What was said, the long way.]"))
      remember(
        core,
        playerId,
        d.id,
        "reported",
        JSON.stringify([otherId, d.question, d.detail]),
      );
    if (typeof row !== "number" && row.length === 3)
      remember(
        core,
        playerId,
        d.id,
        "opinion",
        otherId + ":" + d.question + ":" + d.stand,
      );
    const expanded = line
      .replace("[the subject]", d.subject)
      .replace("[What was said, the long way.]", d.detail);
    for (const piece of expanded
      .split(/(\([^()]+\))/)
      .filter((s) => s.trim())) {
      const told = piece.startsWith("(") || at === 204;
      lines.push({
        speakerId: otherId,
        kind: "B050",
        subjectId: "B050",
        act: "tell",
        text: told ? piece.trim().replace(/^\(|\)$/g, "") : piece.trim(),
        sourceRecordIds: ["B050:" + at, d.id],
        ...(told ? { told: true } : {}),
      });
    }
  }
  if (reply) say(reply[0]);
  const beat = reply ? (reply[1] ?? 0) : d.beat;
  const step = beats[beat];
  step?.opened.forEach(say);
  const choices = Object.keys(step?.choices ?? {})
    .map(Number)
    .filter((at) => !d.child || ![380, 392, 412, 424].includes(at))
    .map((at) => {
      const options = words[at] as string[];
      const alternate =
        (at === 82 && d.negative) || (at === 254 && d.stand === "with");
      return {
        key: "B050:" + at,
        text: options[Number(alternate)]!,
        move: "plain",
        answers: "B050",
        lie: false,
        sourceRecordIds: ["B050:" + at, d.id],
      };
    });
  return { ...t, lines, choices, missed: { ...d, beat } };
}
export function answerMissed(core: CoreState, t: HomeTalk, key: string | null) {
  if (t.topics.includes("B051")) return writeBack(core, t, key);
  const step = beats[t.missed.beat];
  if (key === null) return step ? advance(core, t, step.quiet) : t;
  const pick = t.choices.find((c) => c.key === key);
  if (!pick || !step) throw Error("Not an offered line.");
  const at = Number(key.split(":")[1]);
  remember(core, t.playerId, t.missed.id, "answer:" + t.missed.beat, key);
  return advance(
    core,
    {
      ...t,
      lines: [
        ...t.lines,
        {
          speakerId: t.playerId,
          subjectId: "B050",
          kind: "B050",
          act: "tell",
          text: pick.text,
          sourceRecordIds: pick.sourceRecordIds,
        },
      ],
    },
    step.choices[at],
  );
}
export function afterAddress(
  core: CoreState,
  playerId: PersonId,
  themId: PersonId,
  room: readonly PersonId[],
  look = false,
) {
  const opening = state.director?.ledger.opening;
  if (
    !opening ||
    state.conversation ||
    state.player?.packet ||
    state.visit ||
    state.outing ||
    opening.home.personId !== playerId ||
    opening.date !== core.date ||
    playerId === themId ||
    !room.includes(themId) ||
    !opening.home.memberIds.includes(themId) ||
    !openingHousehold(core, playerId).includes(themId)
  )
    return;
  const id = opening.id;
  const at = {
    date: core.date,
    minuteOfDay: openingArrivalMinute(core, playerId),
    roomId: opening.home.householdId,
    outing: false,
  };
  const m = {
    core,
    playerId,
    themId,
    opening,
    recordId: id,
    at,
    byPhone: false,
  };
  if (isOnShift(core, themId, at.minuteOfDay)) return;
  const world = pageWorld(m);
  const own = core.knowledgeByPerson.get(playerId);
  if (
    own?.has("home:" + id + ":speaker") ||
    !world.fact("them.lives-with") ||
    !world.fact("talk.just-ended") ||
    !watched(m, themId)
  )
    return;
  const saw = watched(m, playerId);
  if (saw === undefined) return;
  const voice = speakerVoice(core, themId);
  let result: Conversation | undefined;
  const young = world.fact("them.seven-to-twelve") === true;
  if (young) {
    const child =
      familyFactsOf(core.people.get(playerId)).get(themId)?.relation ===
        "child" ||
      familyFactsOf(core.people.get(themId)).get(playerId)?.relation ===
        "parent";
    if (!child || !saw) return;
  } else if (!world.fact("them.grown")) return;
  if (young || voice === 7) {
    if (!saw && own?.get("broadcast:" + id + ":count")?.value !== "1") return;
    const found = pageAt(m, "after-address");
    if (!found || found === "none") return;
    if (look) return true;
    result = openPage(core, found, room);
  } else {
    const beat =
      voice === 1
        ? 42
        : voice === 4
          ? 199
          : voice === 8
            ? 373
            : voice === 6
              ? 634
              : 0;
    if (!beat || saw || own?.get("broadcast:" + id + ":count")?.value !== "1")
      return;
    // The speaker in the first opening explicitly says they were alone.
    if (
      voice === 1 &&
      opening.home.memberIds.some(
        (who) =>
          who !== playerId &&
          who !== themId &&
          core.knowledgeByPerson.get(who)?.get("broadcast:" + id + ":2")
            ?.sourceId === id,
      )
    )
      return;
    const point = subject(m);
    if (!point) return;
    if (look) return true;
    const child =
      familyFactsOf(core.people.get(playerId)).get(themId)?.relation ===
        "child" ||
      familyFactsOf(core.people.get(themId)).get(playerId)?.relation ===
        "parent";
    keepVoice(core, themId);
    result = (voice === 6 ? writeBack : advance)(core, {
      playerId,
      otherId: themId,
      presentIds: room,
      minuteOfDay: at.minuteOfDay,
      lines: [],
      choices: [],
      lies: [],
      used: [],
      recorded: [],
      topics: [voice === 6 ? "B051" : "B050"],
      missed: { ...point, beat, child },
    });
  }
  remember(core, playerId, id, "speaker", themId);
  return result;
}

import paperText from "../../data/english/paper.json" with { type: "json" };
import { isOnShift } from "../director/shift";
const paper = paperText as Record<number, string | string[]>;
const paperSteps: Record<number, number[]> = {
  634: [650, 659, 668, 674],
  693: [694, 703, 712],
  725: [726, 729, 732, 741],
};
function writeBack(
  core: CoreState,
  t: HomeTalk,
  key?: string | null,
): HomeTalk {
  const d = t.missed,
    lines = [...t.lines],
    first = key === undefined;
  const stand = ["with", "against", "unsure"].indexOf(d.stand);
  const mark = ["check mark", "X", "question mark"][stand]!;
  const refs = (at: number) => ["B051:" + at, d.id];
  function word(at: number) {
    const raw = paper[at]!;
    const s =
      typeof raw === "string"
        ? raw
        : raw[at === 647 ? stand : Number(stand === 2)]!;
    return s
      .replace("[the subject]", d.subject)
      .replace("[What was said, the long way.]", d.detail)
      .replace("[check mark]", mark)
      .replace("all day", t.minuteOfDay! >= 1080 ? "all night" : "all day");
  }
  const say = (at: number, told = true) => {
    const line = {
      speakerId: t.otherId,
      subjectId: "B051",
      kind: "B051",
      act: "tell" as const,
      text: word(at),
      sourceRecordIds: refs(at),
      ...(told ? { told: true } : {}),
    };
    lines.push(line);
  };
  let beat = 0;
  if (first) {
    say(641);
    say(644);
    say(647);
    beat = 634;
    remember(core, t.playerId, d.id, "subject", t.otherId + ":" + d.question);
    remember(
      core,
      t.playerId,
      d.id,
      "reported",
      JSON.stringify([t.otherId, d.question, d.detail]),
    );
    remember(
      core,
      t.playerId,
      d.id,
      "opinion",
      t.otherId + ":" + d.question + ":" + d.stand,
    );
  } else {
    const pick = t.choices.find((x) => x.key === key);
    if (!t.choices.length || (!pick && key !== null))
      throw Error("Not an offered line.");
    const at = pick ? Number(pick.key.split(":")[1]) : 0;
    if (pick)
      lines.push({
        speakerId: t.playerId,
        subjectId: "B051",
        kind: "B051",
        act: "answer",
        text: pick.text,
        sourceRecordIds: refs(at),
      });
    remember(core, t.playerId, d.id, "answer:" + d.beat, key ?? "silent");
    switch (at) {
      case 650:
      case 659:
        say(at + 3, false);
        beat = 693;
        break;
      case 668:
      case 712:
        beat = 725;
        break;
      case 674:
        say(677);
        remember(core, t.playerId, d.id, "paper", t.otherId);
        break;
      case 694:
      case 703:
        say(at + 3, false);
        break;
      case 741:
        say(744);
        break;
      case 726:
      case 729:
      case 732:
        say(at === 726 + 3 * stand ? 735 : 738);
        break;
      case 0:
        if (d.beat === 634) {
          say(686);
          say(689, false);
        } else if (d.beat === 693) {
          say(721);
          beat = 725;
        } else say(750);
    }
  }
  const choices = (paperSteps[beat] ?? []).map((at) => ({
    key: "B051:" + at,
    text: word(at),
    move: "plain",
    answers: "B051",
    lie: false,
    sourceRecordIds: refs(at),
  }));
  return { ...t, lines, choices, missed: { ...d, beat } };
}
