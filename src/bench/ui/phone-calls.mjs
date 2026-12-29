// One sitting of calls for money. Each press makes one call; a call with no
// written talk ends the sitting with its total, and nothing asks again. The
// screen parts are handed in: `offer` shows the ask to press, `talk` a written
// call, `tell` lines with nothing to press, `end` the total and a Continue.
export function callSitting({
  labels,
  money,
  ask,
  dial,
  offer,
  talk,
  tell,
  end,
  leave,
  once,
}) {
  // The sitting's total so far, as the last call came back with it.
  let sitting;
  const totalWords = (count, minor) =>
    (count === 1 ? labels.callsOne : labels.calls.replace("{n}", count)) +
    " · " +
    labels.raised.replace("{amount}", money(minor));
  const ready = (lines) =>
    offer(lines, ask, async () => {
      const r = await dial(sitting?.from);
      const donor = r.calls?.[0];
      // No call was made (the day is over, or something came up).
      if (!donor) return leave();
      sitting = r.sitting;
      if (!r.dialogue) {
        end([totalWords(sitting.calls, sitting.raisedMinor)]);
        return;
      }
      talk(r, () => {
        const words = [totalWords(1, donor.givenMinor)];
        // A call to one picked person is over when it is over: its total,
        // then Continue back to Campaign.
        if (once) end(words);
        else if (r.packet?.kind === "complete") ready(words);
        else tell(words);
      });
    });
  return ready;
}
