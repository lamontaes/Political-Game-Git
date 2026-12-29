/** The hour the player is having this talk. */
import { dayParts } from "../../day-part";
import type { PageMoment, ReaderGroup } from "../page-world";

const PARTS = ["morning", "afternoon", "evening"];
const part = ({ at }: PageMoment) =>
  dayParts(at.minuteOfDay).find((mark) => PARTS.includes(mark));

export const time: ReaderGroup = {
  facts: { "time.morning": (moment) => part(moment) === "morning" },
  fills: { "time.part-said": part },
};
