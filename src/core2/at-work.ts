/** When a work commitment has its holder at work, read from its own repeating schedule: the same for a full person and one still in the counts. */
export type WorkTimes = Readonly<{
  anchorDate: string;
  periodDays: number;
  slots: readonly {
    offsetDays: number;
    startMinute: number;
    minutes: number;
  }[];
  startsAt: string;
  endsAt?: string;
}>;

/** Which day of its repeating schedule a work commitment is on, or null on a day it is not in force. */
export function scheduleDay(
  commitment: WorkTimes,
  date: string,
): number | null {
  if (commitment.startsAt > date) return null;
  if (commitment.endsAt !== undefined && commitment.endsAt <= date) return null;
  const days = Math.round(
    (Date.parse(`${date}T00:00:00Z`) -
      Date.parse(`${commitment.anchorDate}T00:00:00Z`)) /
      86_400_000,
  );
  return (
    ((days % commitment.periodDays) + commitment.periodDays) %
    commitment.periodDays
  );
}

/** Whether a work commitment has its holder at a shift at this minute of this day. */
export function atWork(
  commitment: WorkTimes,
  date: string,
  minute: number,
): boolean {
  const day = scheduleDay(commitment, date);
  return (
    day !== null &&
    commitment.slots.some(
      (slot) =>
        slot.offsetDays === day &&
        minute >= slot.startMinute &&
        minute < slot.startMinute + slot.minutes,
    )
  );
}
