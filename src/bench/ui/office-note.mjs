// What the player's office came to since they last looked, picked for the note: a few lines, the
// ones that cost the most first. Your office holds the rest ("What you have done").

/** What became of a duty, in the order the note tells it (office-told.ts `came`). */
const ORDER = ["missed", "passed", "decided", "done"];
const LINES_SHOWN = 5;

/**
 * The lines the note shows, and how many it leaves out. A duty let go by that came round again is
 * told as it stands now: done, or let go by once more.
 */
export function noteLines(rows) {
  const about = new Set();
  const said = new Set();
  const newest = [...rows]
    .sort((a, b) => b.date.localeCompare(a.date))
    .filter((row) => {
      const again =
        said.has(row.line) || (row.came === "passed" && about.has(row.about));
      about.add(row.about);
      said.add(row.line);
      return !again;
    })
    .sort((a, b) => ORDER.indexOf(a.came) - ORDER.indexOf(b.came));
  return {
    lines: newest.slice(0, LINES_SHOWN).map((row) => row.line),
    more: Math.max(0, newest.length - LINES_SHOWN),
  };
}
