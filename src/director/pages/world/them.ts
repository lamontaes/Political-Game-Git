import { familyFactsOf } from "../../../core2/closeness";
import { heardSpeech } from "./speech";
import type { PageMoment, ReaderGroup } from "../page-world";
import { ageOnDate } from "../../../core2/kernel/dates";
import { P } from "../../../core2/parameters";
function livesWith({ core, playerId, themId }: PageMoment) {
  const you = core.people.get(playerId),
    them = themId && core.people.get(themId);
  if (!you || !them) return undefined;
  const home = core.households.get(you.householdId);
  return (
    home &&
    them.householdId === you.householdId &&
    home.memberIds.includes(them.id) &&
    home.memberIds.includes(playerId)
  );
}
function watched({ core, recordId, themId }: PageMoment) {
  if (!recordId || !themId) return undefined;
  return core.durableLog.get(recordId)?.witnessIds?.includes(themId);
}
export const them: ReaderGroup = {
  facts: {
    "them.heard": (m) => (heardSpeech(m) ? true : undefined),
    "them.warmer": (m) => {
      const c = heardSpeech(m)?.cause;
      return c && c.warmthAfter > c.warmthBefore;
    },
    "them.has-sister": ({ core, themId }) => {
      const person = themId && core.people.get(themId);
      if (!person) return;
      for (const [id, fact] of familyFactsOf(person)) {
        const relative = core.people.get(id);
        if (
          fact.relation === "sibling" &&
          relative?.alive &&
          relative.looks?.gender === "female"
        )
          return true;
      }
      // An incomplete family record cannot establish the opposite.
      return undefined;
    },
    "them.lives-with": livesWith,
    "them.saw-address": watched,
    "them.watched-with-you": (m) =>
      livesWith(m) &&
      watched(m) &&
      m.core.durableLog.get(m.recordId!)?.witnessIds?.includes(m.playerId),
    "them.grown": (m) => {
      const p = m.themId && m.core.people.get(m.themId);
      return p ? ageOnDate(p.birthDate, m.at.date) >= P.votingAge : undefined;
    },
  },
  fills: {},
};
