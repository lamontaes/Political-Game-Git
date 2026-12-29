import { alone, motherDead, watched } from "../household-record";
import type { ReaderGroup } from "../page-world";
import { activeRace } from "./race";
import { servingTermsOf } from "../../../core2/modules/offices";
import { addressesGivenBy } from "../../../core2/modules/speech";
import { promisesOf } from "../../../core2/modules/record";
import { statementSpeechId } from "../../../core2/modules/campaigns";
import { delivery } from "./speech";
import { personalBallot } from "../home-record";
export const you: ReaderGroup = {
  facts: {
    "you.lives-alone": alone,
    "you.mother-dead": motherDead,
    "you.saw-address": (m) => watched(m, m.playerId),
    "you.hold-office": (m) => {
      const r = activeRace(m);
      return (
        r &&
        servingTermsOf(r.api, m.playerId).some(
          (t) => t.officeId === r.contest.officeId && t.startDate <= m.at.date,
        )
      );
    },
    "you.gave-speech-before": (m) => {
      const r = activeRace(m);
      if (!r) return;
      const now = m.recordId ? delivery(m) : undefined;
      if (m.recordId && !now) return;
      const ids = new Set(addressesGivenBy(r.api, m.playerId));
      return promisesOf(r.api, m.playerId).some(({ promise: p }) => {
        if (
          p.date > m.at.date ||
          p.candidateId !== m.playerId ||
          p.id !==
            `promise:${m.playerId}:${p.date}:speech:${p.venue}:${p.stance.question}`
        )
          return false;
        const key = statementSpeechId(m.playerId, p.date, {
          act: "speech",
          venue: p.venue,
        });
        return key !== now?.id && ids.has(key);
      });
    },
    "you.voted-for-president": (m) => personalBallot(m, m.playerId)?.winner,
  },
  fills: {
    "you.name": ({ core, playerId }) => {
      const p = core.people.get(playerId);
      return p?.givenName && p.familyName
        ? p.givenName + " " + p.familyName
        : undefined;
    },
  },
};
