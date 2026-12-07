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

/** A story's headline as every news surface says it: its headline, else its lede, else the newscast's first line. */
export const storyHeadline = (story) =>
  story.headline ?? story.lede ?? story.broadcast?.[0]?.text ?? "";

/**
 * The lines a story's page holds, whatever the record kept: its printed paragraphs; else the words
 * spoken on the air (a newscast); else its lede when that is not the headline again; else the worded
 * reason it has none (`none`). The page prints the story's headline (`storyHeadline`) above this
 * text, so a first line that only repeats it is left out of the printed paragraphs and of the
 * broadcast. Never throws on a bare story.
 */
export function storyText(story, none) {
  const headed = storyHeadline(story);
  const later = (lines) =>
    lines.filter((text, index) => !(index === 0 && text === headed));
  const printed = later(story.paragraphs ?? []);
  if (printed.length) return printed;
  const spoken = later((story.broadcast ?? []).map((line) => line.text));
  if (spoken.length) return spoken;
  if (story.lede && story.lede !== story.headline) return [story.lede];
  return none ? [none] : [];
}
