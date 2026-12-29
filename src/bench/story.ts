import { villageOath, signOath } from "./village-oath";
import { drawing, townArt } from "./placement";
import { swornOffice } from "../director/swearing-in";
import { personalCall } from "../director/pages/a004";
import { countExchange, respondToCount } from "./group-result";
import { playback } from "./broadcast";
import { nextInvitation } from "../director/pages/next-invitation";
import { ageOnDate } from "../core2/kernel/dates";
import { composeScene } from "../director/scene";
import {
  purposeScene,
  readAtDoor,
  passScene,
  replyInScene,
} from "../director/purpose-scene";
import {
  playedNode,
  type SceneTalkLine,
  type TreeNode,
} from "../director/scene-talk";
import { shipped, wordPiece, type Fact } from "../english/scene-talk-words";
import { bodyPicture } from "./legislature";
import { officeWords } from "../english/said-as";
import { scenePicture } from "./scene-picture";
import {
  addressMontage,
  namedInParts,
  partLevels,
  stagedSpeech,
} from "./montage";
import { backdropFor, peopleHere, type StageReason } from "./scene";
import type { CoreState, PersonId } from "../core2/types";
import type { Director } from "../director/ledger";

/**
 * Dev mode's "why this reply": the scene's facts with the records each cites,
 * read once per scene, so a line's placing names its records.
 */
interface WhyPlaced {
  facts: ReadonlyMap<string, { text: string; recordIds: readonly string[] }>;
  seed: string;
  momentKey: string;
}

/** Why the English engine placed a line (scene-talk-words.ts `Placed`), by record. */
function placedShown(line: SceneTalkLine, why: WhyPlaced) {
  const placed = line.placed;
  if (!placed) return undefined;
  const cited = (key: string) => ({
    key,
    recordIds: [...(why.facts.get(key)?.recordIds ?? [])],
  });
  const facts: Record<string, Fact> = Object.fromEntries(
    [...why.facts].map(([key, row]) => [
      key,
      { text: row.text, sourceRecordIds: [...row.recordIds] },
    ]),
  );
  return {
    needs: [...placed.needs, ...placed.onlyWhen].map(cited),
    rulesOut: [...placed.rulesOut],
    ...(placed.after ? { after: placed.after } : {}),
    ties: placed.ties.map((key) => ({
      key,
      text:
        wordPiece({
          key,
          facts,
          seed: why.seed,
          speakerId: line.speakerId ?? "",
          momentKey: why.momentKey,
        }) ?? key,
    })),
  };
}

/** A line of a scene with a purpose, as the screen shows it. */
function shownLine(line: SceneTalkLine, why?: WhyPlaced) {
  const placed = why && placedShown(line, why);
  return {
    speaker: line.speaker,
    ...(line.speakerId ? { speakerId: line.speakerId } : {}),
    role: line.role,
    text: line.text,
    // Its move ("agree", "decline"), for a reader that answers by kind: the
    // read loop's yes to an ask (the screen shows only the words).
    move: line.move,
    // The pieces that said it, so a grade in play reaches them.
    parts: line.parts,
    // A piece held until the owner grades it, shown only in the grading view.
    held: !line.parts.every(shipped),
    // Dev mode only: why this wording was placed here.
    ...(placed ? { placed } : {}),
  };
}
type ShownNode = {
  lines: ReturnType<typeof shownLine>[];
  replies: { line: ReturnType<typeof shownLine>; next: ShownNode | null }[];
  end?: { outcome: string; close?: ReturnType<typeof shownLine> };
};
function shownNode(branched: TreeNode, why?: WhyPlaced): ShownNode {
  // After a lie, the outcome the records give (caught or believed).
  const node = playedNode(branched);
  const shown = (line: SceneTalkLine) => shownLine(line, why);
  return {
    lines: node.lines.map(shown),
    replies: node.replies.map((reply) => ({
      line: shown(reply.line),
      next: reply.next ? shownNode(reply.next, why) : null,
    })),
    ...(node.end
      ? {
          end: {
            outcome: node.end.outcome,
            ...(node.end.close ? { close: shown(node.end.close) } : {}),
          },
        }
      : {}),
  };
}

/** How the stage shows a person the director cast, by the role's fill that cast them. */
const STAGE_REASON: Readonly<Record<string, StageReason>> = {
  subject: "you",
  household: "household",
  "household-stake": "household",
  authority: "household",
  coworkers: "coworker",
  "former-coworkers": "coworker",
};

/** The room the player was standing in when their tap opened a scene. */
export interface StoryRoom {
  readonly place: string;
  readonly backdrop: ReturnType<typeof backdropFor>;
}

/** A big moment, staged: its setting's picture, the people there, the narration. */
export function storyScene(
  core: CoreState,
  director: Director,
  personId: string,
  momentId: string,
  minuteOfDay: number,
  /**
   * The grading view: a scene with a purpose may say lines still held. Dev
   * mode: each line says why it was placed (`placed`). `room`: a scene a tap
   * opened plays where the player stands, whatever picture its setting has.
   */
  options: { held?: boolean; dev?: boolean; room?: StoryRoom | undefined } = {},
) {
  const book = director.ledger.people.get(personId);
  const entry = book?.schedule.find((row) => row.momentId === momentId);
  if (!entry) throw new Error("No scheduled moment with that id.");
  // A scene with a purpose plays as its exchange: the asker's open and
  // statement, the replies the player taps, the answers, to its close. Its
  // situation is the one staged (a filing's household at home, not the clerk).
  const finalCount = countExchange(core, director, personId, momentId);
  const oathPage = villageOath(core, director, personId, momentId);
  const purpose =
    finalCount || oathPage
      ? null
      : purposeScene(core, director, personId as PersonId, entry, {
          ...(options.held ? { includeHeld: true } : {}),
          next: true,
        });
  if (purpose?.kind === "composed" && !options.held)
    readAtDoor(core, purpose.scene, []);
  const lead =
    oathPage?.binding ??
    finalCount?.binding ??
    (purpose?.kind === "composed"
      ? entry.bindings.find((row) => row.typeKey === purpose.scene.typeKey)
      : undefined);
  const scene = composeScene(
    core,
    director,
    personId,
    lead
      ? {
          ...entry,
          bindings: [lead, ...entry.bindings.filter((row) => row !== lead)],
        }
      : entry,
    undefined,
    minuteOfDay,
  );
  if (!scene) throw new Error("This moment has no scene.");
  const person = core.people.get(personId)!;
  const age = ageOnDate(person.birthDate, core.date);
  // A scene in a body's chamber shows that body's own room, as the body
  // scene does (agreements/3-4.md).
  const chamber =
    scene.setting.kind === "chamber" && scene.setting.recordId
      ? bodyPicture(core, personId, scene.setting.recordId)
      : null;
  const variant =
    purpose?.kind === "composed" ? purpose.scene.variant?.purpose : undefined;
  const pictured =
    options.room?.place ??
    scenePicture(
      core,
      personId,
      {
        typeKey: scene.typeKey,
        variant,
        setting: scene.setting.kind,
        seat: scene.setting.seat,
        recordId: scene.setting.recordId,
        presentIds: scene.presentIds,
        age,
      },
      minuteOfDay,
      chamber,
    );
  // Who stands in the room is the director's cast, each for the reason the
  // director recorded (the role that cast them); this view decides no one
  // (the plan of Oct 28, section 3: "One cast, decided once, in the director").
  const reasonOf = (id: string): StageReason => {
    if (id === personId) return "you";
    const fill = scene.presentReasons[id as PersonId] ?? "";
    // Whoever is at a place: the household at home, coworkers at work.
    if (fill === "present")
      return scene.setting.kind === "workplace" ? "coworker" : "household";
    return STAGE_REASON[fill] ?? "moment";
  };
  const speaker = scene.speech
    ? core.people.get(scene.speech.speakerId)
    : undefined;
  // A speaker of an address is named by their office first ("Governor Lori
  // Lopez", "Chair Sara Mullen"), from the record's said-as office key.
  const speakerTitle = officeWords(scene.speech?.office)?.before;
  const speakerName = speaker
    ? `${speakerTitle ? `${speakerTitle} ` : ""}${speaker.givenName} ${speaker.familyName}`
    : "";
  const cast = [
    personId,
    ...scene.presentIds.filter(
      (id) =>
        (!oathPage ||
          id === oathPage.view.clerk ||
          oathPage.witnesses.includes(id)) &&
        id !== personId &&
        core.people.get(id)?.alive &&
        // An address heard is on the screen at home, not in the room: the
        // narrator says how it was heard; a floor or stump speech is given
        // by someone standing in it.
        (id !== scene.speech?.speakerId || scene.speech.inRoom),
    ),
  ].map((id) => {
    const row = core.people.get(id)!;
    return {
      id,
      name:
        id === speaker?.id ? speakerName : `${row.givenName} ${row.familyName}`,
      reason: reasonOf(id),
    };
  });
  const why: WhyPlaced | undefined =
    options.dev && purpose?.kind === "composed"
      ? {
          facts: new Map(
            purpose.scene.facts.map((row) => [
              row.key,
              { text: row.text, recordIds: row.recordIds },
            ]),
          ),
          seed: core.seed,
          momentKey: momentId,
        }
      : undefined;
  const offer =
    purpose?.kind === "composed" && !options.held
      ? personalCall(core, purpose.scene)
      : undefined;
  const talk =
    purpose?.kind === "composed"
      ? {
          // The exchange the player's replies name: a scene, or one of the
          // bills the day's sitting took in.
          typeKey: purpose.scene.unit ?? purpose.scene.typeKey,
          purpose: purpose.scene.purpose,
          askerId: purpose.scene.askerId,
          // A floor speech the scene plays is the speaker's opening line,
          // so the exchange after it opens on the player's reply.
          opening: [
            ...(purpose.scene.talk.open ? [purpose.scene.talk.open] : []),
            ...(scene.speech?.opens ? [] : [purpose.scene.talk.state]),
          ].map((line) => shownLine(line, why)),
          tree: shownNode(offer?.tree ?? purpose.scene.talk.tree, why),
          ...(offer
            ? {
                page: "A004",
                terms: offer.terms,
                silence: shownLine(offer.silence),
                opening: [shownLine(offer.opening)],
                mayLeave: true,
              }
            : {}),
          // Why it is happening: the record that fired it and every fact said.
          why: { cause: purpose.scene.cause, facts: purpose.scene.facts },
        }
      : null;
  if (
    talk?.typeKey === "party-meeting-invite" &&
    !options.held &&
    scene.setting.kind === "phone"
  ) {
    const written = nextInvitation({
      core,
      playerId: personId as PersonId,
      themId: talk.askerId,
      recordId: talk.why.cause.id,
      byPhone: true,
      at: { date: core.date, minuteOfDay, outing: false },
    });
    if (written) {
      const spoken = talk.opening.find(
        (line) => line.speakerId === talk.askerId,
      );
      if (spoken) {
        const opening = {
          speaker: spoken.speaker,
          speakerId: talk.askerId,
          role: spoken.role,
          move: spoken.move,
          text: written.text,
          held: false,
          parts: [],
          page: { code: "B009b", at: written.at },
        };
        talk.opening = [opening];
      }
    }
  }
  const moment = book?.momentsById.get(entry.momentId);
  const oath =
    scene.typeKey === "swearing-in" &&
    moment &&
    ["venue", "seat"].includes(scene.setting.kind)
      ? swornOffice(core, moment.causeId)
      : null;
  const backdrop =
    options.room?.backdrop ??
    (oath?.level === "county" && townArt(core).small
      ? drawing("County-Oath")
      : undefined) ??
    backdropFor(core, pictured, minuteOfDay, personId);
  const apart =
    scene.setting.kind === "phone" || scene.setting.kind === "letter";
  // The address as the montage stages it (cutaways on a sentence when the
  // address has too few parts for every cutaway), from its own record: a
  // later address is never staged from the opening's.
  const staged = scene.speech?.montage
    ? stagedSpeech(core, scene.speech.sourceRecordIds[0]!)
    : undefined;
  const listen = scene.speech
    ? playback(core, personId as PersonId, scene.speech.sourceRecordIds[0]!)
    : undefined;
  const stagedCount = staged?.parts?.length || scene.speech?.parts?.length || 1;
  return {
    momentId,
    ...(oathPage ? { villageOath: oathPage.view } : {}),
    ...(finalCount
      ? {
          groupResult: {
            themId: finalCount.words.themId,
            opener: finalCount.words.opener,
            contact: finalCount.contact,
          },
        }
      : {}),
    ...(listen && !listen.closed
      ? { listening: { id: listen.event.id, heard: listen.heard } }
      : {}),
    place: pictured,
    backdrop,
    // A call or a letter is between two people who are not in one room: the
    // one who rings or writes is heard or read, never staged standing beside
    // the player (owner, Nov 16, N16-44). They stay in `names` for their lines.
    // `apart` tells the talk box too, which would otherwise stand the caller on
    // its strip by their card's face.
    apart,
    people: peopleHere(
      core,
      backdrop.file,
      apart ? cast.filter((row) => row.id === personId) : cast,
    ).people,
    // One narrator: a scene with a purpose opens on its own narration, the
    // same voice that speaks between its lines; the situation's paragraph is
    // for a moment with no exchange (the plan of Oct 28, section 1: "Two
    // narrators per scene ... One narrator, the director's").
    // The situation's arrival line is for a scene with no exchange. One with
    // a purpose opens on its own narration alone: the clock and the place are
    // on the screen (owner, Nov 24: "you already know what day and time it
    // is"), and saying them beside the scene's own lead is a second narrator
    // (the plan of Oct 28, section 1, which story-one-narrator.test.ts holds).
    // This replaces the Nov 8 arrival before a purpose's setup (3acdf74dfc).
    narration:
      oathPage || finalCount || offer
        ? []
        : purpose?.kind === "composed" && purpose.scene.talk.narration.length
          ? purpose.scene.talk.narration.map((line) => ({
              text: line.text,
              parts: line.parts,
              held: !line.parts.every(shipped),
            }))
          : scene.narration,
    talkToId: scene.talkToId,
    // A speech heard plays in its speaker's own words, from its record. The
    // montage may split a part on a sentence to show every cutaway (the
    // inaugural), which changes only how the same words divide per Continue.
    ...(!oathPage && !finalCount && scene.speech
      ? {
          speech:
            staged?.parts && scene.speech.montage
              ? { ...scene.speech, parts: staged.parts }
              : scene.speech,
        }
      : {}),
    // The address plays as a montage: one picture and cast per part (owner,
    // Oct 29 02:35).
    ...(scene.speech?.montage && staged
      ? {
          beats: addressMontage(
            core,
            personId,
            scene.speech.speakerId,
            partLevels(staged.sentences, stagedCount),
            minuteOfDay,
            namedInParts(
              core,
              staged.sentences,
              stagedCount,
              scene.speech.speakerId,
            ),
            staged.speechKind,
          ),
        }
      : {}),
    talk,
    ...(purpose?.kind === "skipped" ? { talkSkipped: purpose.reason } : {}),
    names: Object.fromEntries([
      ...cast.map((row) => [row.id, row.name]),
      ...(scene.speech && speaker ? [[speaker.id, speakerName]] : []),
    ]),
  };
}

/** The player let a scene go by without a reply (Say nothing, Leave conversation). */
export function storyPass(
  director: Director,
  personId: string,
  momentId: string,
  typeKey: string,
  by: string,
) {
  if (by !== "silence" && by !== "leaving")
    throw new Error("A scene is passed over by silence or by leaving.");
  const entry = director.ledger.people
    .get(personId)
    ?.schedule.find((row) => row.momentId === momentId);
  if (!entry) throw new Error("No scheduled moment with that id.");
  passScene(entry, typeKey, by);
}

/**
 * The reply the player chose in a scene with a purpose, by its path through
 * the tree: the game keeps it as a record the core's own writer reads.
 */
export function storyReply(
  core: CoreState,
  director: Director,
  personId: string,
  momentId: string,
  path: readonly number[],
  options: { held?: boolean; typeKey?: string; offerStart?: string } = {},
) {
  const entry = director.ledger.people
    .get(personId)
    ?.schedule.find((row) => row.momentId === momentId);
  if (!entry) throw new Error("No scheduled moment with that id.");
  if (options.typeKey === "B007b") {
    const chosen = signOath(core, director, personId, momentId, path);
    if (!chosen) throw new Error("Not a reply the scene offers.");
    return chosen;
  }
  if (
    (!options.typeKey || options.typeKey === "swearing-in") &&
    (entry.answered?.includes("swearing-in") ||
      villageOath(core, director, personId, momentId))
  )
    throw new Error("Not a reply the scene offers.");
  if (options.typeKey === "B003b") {
    const chosen = respondToCount(core, director, personId, momentId, path);
    if (!chosen) throw new Error("Not a reply the scene offers.");
    return chosen;
  }
  if (
    core.eventIds.has("B003b:" + momentId) &&
    (!options.typeKey || ["race-lost", "race-won"].includes(options.typeKey))
  )
    throw new Error("Not a reply the scene offers.");
  if (
    entry.answered?.includes("race-lost") &&
    (!options.typeKey || options.typeKey === "race-lost") &&
    entry.bindings.some((b) => b.typeKey === "race-lost") &&
    !entry.replies?.some((id) =>
      id.startsWith("scene-reply:" + momentId + ":race-lost:"),
    )
  )
    throw new Error("Not a reply the scene offers.");
  const recordId = replyInScene(
    core,
    director,
    personId as PersonId,
    entry,
    path,
    {
      ...(options.held ? { includeHeld: true } : {}),
      // The scene the reply was said in, so the next one of the moment
      // does not take its place partway through.
      ...(options.typeKey ? { typeKey: options.typeKey } : {}),
      ...(options.offerStart ? { offerStart: options.offerStart } : {}),
    },
  );
  if (!recordId) throw new Error("Not a reply the scene offers.");
  return { recordId };
}
