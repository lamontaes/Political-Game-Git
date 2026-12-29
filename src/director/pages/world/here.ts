/** The place the player is in. */
import { P } from "../../../core2/parameters";
import type { PageMoment, ReaderGroup } from "../page-world";

/** The kinds of place nobody walks around in by themselves. */
const NOT_ALONE = new Set([
  "service:school",
  "service:private-school",
  "service:clinic",
]);
const place = ({ core, at }: PageMoment) =>
  at.roomId ? core.organizations.get(at.roomId) : undefined;

export const here: ReaderGroup = {
  facts: {
    "here.more-than-one-works": (moment) => {
      const here = place(moment);
      if (!here) return undefined;
      let working = P.zero;
      for (const job of moment.core.jobs.values())
        if (job.organizationId === here.id && !job.endsAt) working += P.one;
      return working > P.one;
    },
    "here.no-walking-around": (moment) => {
      const kind = place(moment)?.classification;
      return kind ? NOT_ALONE.has(kind) : undefined;
    },
  },
  fills: {},
};
