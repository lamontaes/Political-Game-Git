import { stableHash } from "./kernel/ids";

/**
 * Assign one rounded turnout across the choices and any unmarked ballots
 * in a modeled block. Exact individual ballots never come through here.
 * Several seats allow several marks, so those keep their separate counts.
 */
export function roundBallots(
  votes: Record<string, number>,
  turnout: number,
  seats: number,
  block: string,
  scale = 1,
): number {
  const cast = Math.round(turnout * scale);
  const ids = Object.keys(votes);
  if (seats > 1 || !cast) {
    for (const id of ids)
      votes[id] = seats > 1 ? Math.round(votes[id]! * scale) : 0;
    return cast;
  }

  // A shortfall in the raw marks is a blank. Normalise away any tiny
  // floating-point overshoot before distributing the largest remainders.
  // Sum in a fixed order so a rounding error in the inferred blank share
  // cannot change who gets the last ballot when filing order changes.
  ids.sort();
  const marked = ids.reduce((sum, id) => sum + votes[id]!, 0);
  const total = Math.max(turnout, marked);
  const parts: { id: string | null; remainder: number }[] = [];
  let left = cast;
  function assign(id: string | null, weight: number) {
    const quota = (cast * weight) / total;
    const whole = Math.floor(quota);
    if (id !== null) votes[id] = whole;
    left -= whole;
    if (quota > whole) parts.push({ id, remainder: quota - whole });
  }
  for (const id of ids) assign(id, votes[id]!);
  if (marked < turnout) assign(null, turnout - marked);
  // Equal fractions compete only for an indivisible ballot. Use the
  // block and choice, independent of filing order. A tie on final votes
  // still goes to the election's own tie law.
  parts.sort((a, b) => {
    if (a.remainder !== b.remainder) return b.remainder - a.remainder;
    const key = (id: string | null) => JSON.stringify([id, block]);
    const x = key(a.id),
      y = key(b.id);
    const first = stableHash(x),
      second = stableHash(y);
    return first === second
      ? x < y
        ? -1
        : x > y
          ? 1
          : 0
      : first < second
        ? -1
        : 1;
  });
  for (let i = 0; i < left; i++) {
    const id = parts[i]!.id;
    if (id !== null) votes[id]! += 1;
  }
  return cast;
}
