/**
 * Where someone stands politically, as the player learns it: the player hears
 * a story in which the person took a public stand (a letter to the editor,
 * told by the paper or by someone who read it), recorded by the news engine's
 * hearing hook (`learnFromStory`). The person's card reads
 * `person:<id>:view`.
 *
 * The truth stays in the views engine's records (`views:people:<id>` for the
 * lean, `views:stances:<id>:<topic>` for a question); the key holds the ids of
 * the records it was learned from, and its source is the story that taught it.
 * Nothing here decides what anyone believes: it only moves what the views
 * engine already holds into what the player knows.
 */
import { VIEWS_MODULE_ID, stanceRow } from "../core2/modules/views";
import { LETTER, printedStoryOf } from "../core2/modules/press";
import type { CoreAPI, PersonId } from "../core2/types";
import type { Story } from "../core2/modules/news";

/** The knowledge key under which someone learns where a person stands. */
export const viewKey = (personId: string) => `person:${personId}:view`;

/** The views engine's record of a person's lean, by the id the records cite. */
export const viewRecordId = (personId: string) =>
  `${VIEWS_MODULE_ID}:people:${personId}`;

/** The views engine's record of a person's stance on a question. */
export const stanceRecordId = (personId: string, topic: string) =>
  `${VIEWS_MODULE_ID}:stances:${personId}:${topic}`;

/**
 * The listener learns where a person stands: one key, once. The value cites
 * the records it comes from; the source is the talk or the story that told it.
 */
export function learnView(
  api: CoreAPI,
  learnerId: PersonId,
  aboutId: PersonId,
  recordIds: readonly string[],
  sourceId: string,
): boolean {
  if (api.knows(learnerId, viewKey(aboutId))) return false;
  api.observe(learnerId, {
    key: viewKey(aboutId),
    value: recordIds.join(" "),
    learnedAt: api.state.date,
    sourceId,
    access: "told",
  });
  return true;
}

/**
 * The news route. A letter to the editor is a resident taking a public stand
 * on a question, in print; the player who reads it (or is told it by someone
 * who did) learns where that resident stands. The story's facts name the
 * writer and the question; the record cited is the writer's stance row.
 */
export function learnFromStory(
  api: CoreAPI,
  personId: PersonId,
  story: Story,
): void {
  if (personId !== api.state.playerId) return;
  const writerId = story.facts.personId;
  const topic = story.facts.topic;
  // The writer may be the player: a letter the player wrote is read back to
  // them like any other, and the key says they know where its writer stands.
  if (!writerId || !topic) return;
  if (printedStoryOf(api, story.id)?.kind !== LETTER) return;
  if (!api.state.people.has(writerId)) return;
  learnView(
    api,
    personId,
    writerId as PersonId,
    [
      viewRecordId(writerId),
      ...(stanceRow(api, writerId as PersonId, topic)
        ? [stanceRecordId(writerId, topic)]
        : []),
    ],
    story.id,
  );
}
