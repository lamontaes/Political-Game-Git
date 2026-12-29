import { P } from "../../../core2/parameters";
import type { PageMoment, ReaderGroup } from "../page-world";
import { delivery, heardSpeech, progress } from "./speech";
function crowd(m: PageMoment) {
  const present = delivery(m)?.event.witnessIds;
  return present && [...new Set(present)].filter((id) => id !== m.playerId);
}
export const audience: ReaderGroup = {
  facts: {
    "audience.any": (m) => {
      const ids = crowd(m);
      return ids && ids.length > P.zero;
    },
    "audience.two": (m) => {
      const ids = crowd(m);
      return ids && ids.length === P.two;
    },
    "audience.more-than-one": (m) => {
      const ids = crowd(m);
      return (
        ids &&
        ids.length > P.one &&
        ids.every((id) => {
          const p = m.core.people.get(id);
          return !!p?.givenName && !!p.familyName;
        })
      );
    },
    "audience.others": (m) =>
      heardSpeech(m) && crowd(m)?.some((id) => id !== m.themId),
    "audience.others-against": (m) => {
      const ids = crowd(m);
      if (!ids || (m.themId && !ids.includes(m.themId))) return;
      // A private opinion cannot put a nod or a protest into the scene.
      if (
        progress(m)?.responses.some(
          (r) =>
            r.record === m.recordId &&
            r.kind === "opposed" &&
            r.who !== m.themId &&
            ids.includes(r.who),
        )
      )
        return true;
      if (!ids.some((id) => id !== m.themId)) return false;
      return undefined;
    },
  },
  fills: {},
};
