// What a paper prints on a story's page in the News menu: the edition's date and the story's
// text. The News screen itself is `news-board.mjs`.

/**
 * The date a paper's masthead prints: the edition's own, the day of its newest story
 * (each row's `date`, the day it ran), not the day the player opens it. A paper read on a
 * later day prints the day it last ran; one with no dated story prints the day it is read.
 */
export function editionDate(stories, today) {
  const days = (stories ?? [])
    .map((story) => story?.date)
    .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day ?? ""));
  return days.length ? days.reduce((a, b) => (a > b ? a : b)) : today;
}

/** A story's headline as every news surface says it; empty when the record has no page yet. */
export const storyHeadline = (story) => story.headline ?? "";

/** The lines a story's page holds under its headline. */
export const storyText = (story) => story.paragraphs ?? [];
