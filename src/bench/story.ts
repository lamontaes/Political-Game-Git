import { playback } from "./broadcast";
import type { CoreState, PersonId } from "../core2/types";
import { ageOnDate } from "../core2/kernel/dates";
import type { Director } from "../director/ledger";
import { writtenScene } from "../director/written-scene";
import { officeWords } from "../english/said-as";
import { bodyPicture } from "./legislature";
import {
  addressMontage,
  namedInParts,
  partLevels,
  stagedSpeech,
} from "./montage";
import { backdropFor, peopleHere, type StageReason } from "./scene";
import { scenePicture } from "./scene-picture";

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

/** A big moment, staged: its setting's picture, the people there and what the page or the speech says. */
export function storyScene(
  core: CoreState,
  director: Director,
  personId: string,
  momentId: string,
  minuteOfDay: number,
  /** A scene a tap opened plays where the player stands, whatever picture its setting has. */
  room?: StoryRoom,
) {
  const entry = director.ledger.people
    .get(personId as PersonId)
    ?.schedule.find((row) => row.momentId === momentId);
  if (!entry) throw new Error("No scheduled moment with that id.");
  const scene = writtenScene(core, director, personId as PersonId, entry, {
    minuteOfDay,
  });
  if (!scene) throw new Error("Nobody has written what this scene says.");
  const { binding, speech, lines } = scene;
  const { setting } = binding;
  const person = core.people.get(personId as PersonId)!;
  // A scene in a body's chamber shows that body's own room, as the body
  // scene does (agreements/3-4.md).
  const chamber =
    setting.kind === "chamber" && setting.recordId
      ? bodyPicture(core, personId, setting.recordId)
      : null;
  const pictured =
    room?.place ??
    scenePicture(
      core,
      personId,
      {
        typeKey: binding.typeKey,
        variant: undefined,
        setting: setting.kind,
        seat: setting.seat,
        recordId: setting.recordId,
        presentIds: binding.presentIds,
        age: ageOnDate(person.birthDate, core.date),
      },
      minuteOfDay,
      chamber,
    );
  // Who stands in the room is the director's cast, each for the reason the
  // director recorded (the role that cast them); this view decides no one
  // (the plan of Oct 28, section 3: "One cast, decided once, in the director").
  const reasonOf = (id: PersonId): StageReason => {
    if (id === personId) return "you";
    const fill = binding.presentReasons[id] ?? "";
    // Whoever is at a place: the household at home, coworkers at work.
    if (fill === "present")
      return setting.kind === "workplace" ? "coworker" : "household";
    return STAGE_REASON[fill] ?? "moment";
  };
  const nameOf = (id: PersonId) => {
    const row = core.people.get(id)!;
    // Whoever gives an address is named by their office first.
    const title =
      id === speech?.speakerId ? officeWords(speech.office)?.before : undefined;
    return `${title ? `${title} ` : ""}${row.givenName} ${row.familyName}`;
  };
  const cast = [
    personId as PersonId,
    ...binding.presentIds.filter(
      (id) =>
        id !== personId &&
        core.people.get(id)?.alive &&
        // An address heard is on the screen at home, not in the room.
        id !== speech?.speakerId,
    ),
  ].map((id) => ({ id, name: nameOf(id), reason: reasonOf(id) }));
  const backdrop =
    room?.backdrop ?? backdropFor(core, pictured, minuteOfDay, personId);
  const apart = setting.kind === "phone" || setting.kind === "letter";
  const staged = speech && stagedSpeech(core, speech.recordId);
  const listen =
    speech && playback(core, personId as PersonId, speech.recordId);
  const parts = staged?.parts ?? speech?.parts ?? [];
  return {
    momentId,
    ...(listen && !listen.closed
      ? { listening: { id: listen.event.id, heard: listen.heard } }
      : {}),
    ...(scene.offer ? { talk: scene.offer } : {}),
    place: pictured,
    backdrop,
    // A call or a letter is between two people who are not in one room: the
    // one who rings or writes is heard or read, never staged standing beside
    // the player (owner, Nov 16, N16-44). `apart` tells the talk box too, which
    // would otherwise stand the caller on its strip by their card's face.
    apart,
    people: peopleHere(
      core,
      backdrop.file,
      apart ? cast.filter((row) => row.id === personId) : cast,
    ).people,
    lines,
    // The address plays as a montage: one picture and cast for each part
    // (owner, Oct 29 02:35), in the words its record kept.
    ...(speech && staged
      ? {
          speech: { speakerId: speech.speakerId, parts },
          beats: addressMontage(
            core,
            personId,
            speech.speakerId,
            partLevels(staged.sentences, parts.length),
            minuteOfDay,
            namedInParts(
              core,
              staged.sentences,
              parts.length,
              speech.speakerId,
            ),
            staged.speechKind,
          ),
        }
      : {}),
    names: Object.fromEntries(
      [
        ...cast.map((row) => row.id),
        ...(speech ? [speech.speakerId] : []),
        ...lines.map((line) => line.speakerId),
      ].map((id) => [id, nameOf(id)]),
    ),
  };
}
