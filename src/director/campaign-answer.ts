/**
 * A person's own spoken yes or no to the player's campaign ask (volunteer,
 * endorse), in the one scene word maker (`wordSceneMove`): the line the
 * speaker's traits lean to, a friend's or a rival's where their tie with the
 * player is on record (`tieSide`), never narration of themselves
 * (words-campaign-asks-spoken-by-trait). The answer itself is the ask's own
 * recorded answer; this only words it, with what that answer weighed as
 * facts (CTO, Dec 11, on the owner's Dec 10 words about "Not this time." and
 * "Sorry, I can't."): the race it is for (its office, the other candidate,
 * the speaker's town) and the one reason that carried this person's answer,
 * read from the same parts the campaign engine decided by.
 *
 * The facts a line may fill or require:
 * - `name`: the player's given name, the one asking.
 * - `office`: the race's office as people say it; `opponent`: the other
 *   candidate standing, by full name; `place`: the speaker's town.
 * - Volunteer, the part that carried the answer (`volunteerWeighing`):
 *   `reason-family`, `reason-close` or `reason-liked` for a yes, each filled
 *   with the player's given name; `reason-work` for a no their job's hours
 *   outweigh, filled with those hours ("40 hours a week"), with `employer`
 *   and `workplace` beside it; `reason-cooled` (they think less of the player
 *   than they did) or `reason-distant` (nothing carries them), each filled
 *   with the player's given name.
 * - Endorse, the kept answer's own reason (`EndorsementRow.reason`):
 *   `agrees-on` (the question they agree with the platform on most, said as
 *   in talk; `agrees`, with the player's given name, where that question has
 *   no spoken name), `reason-close` (they back a friend whatever the
 *   platform), `disagrees-on` (the platform question they disagree with
 *   most; `disagrees` likewise), `backs`
 *   (the other candidate they back instead, by full name), or
 *   `reason-declines` (they put their name on no one; the player's given
 *   name).
 */
import {
  campaignFor,
  CAMPAIGNS_MODULE_ID,
  endorsementsOf,
  endorsementWeighing,
  volunteerWeighing,
} from "../core2/modules/campaigns";
import {
  ELECTIONS_MODULE_ID,
  filingOf,
  filingsInContest,
} from "../core2/modules/elections";
import { P } from "../core2/parameters";
import { corePlaceByJurisdictionId } from "../core2/place-lookup";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import { questionSaid } from "../english/question-names";
import { fullName } from "../english/said-as";
import { wordSceneMove, type Fact } from "../english/scene-talk-words";
import { workplaceSaid } from "../english/workplace-words";
import { officeSaid } from "./cause-facts";
import { tieSide } from "./relation-facts";
import { employerWords, spoken } from "./words";

export type CampaignAsk = "volunteer" | "endorse";

type Facts = Record<string, Fact>;

interface AnswerInput {
  speakerId: PersonId;
  playerId: PersonId;
  ask: CampaignAsk;
  yes: boolean;
  /** The player's filing the ask is for: the race and the answer's reason become facts. */
  filingId?: string;
}

export function campaignAnswer(
  core: Readonly<CoreState>,
  input: AnswerInput & { momentKey: string },
): {
  text: string;
  pieceKey: string;
  sourceRecordIds: string[];
  facts: Readonly<Facts>;
} | null {
  const speaker = core.people.get(input.speakerId);
  if (!speaker) return null;
  const facts = campaignAnswerFacts(core, input);
  const line = wordSceneMove({
    move: {
      step: "reply",
      move: input.yes ? "agree" : "decline",
      role: "asked",
      purpose: "campaign-answer",
      key: input.ask,
    },
    facts,
    seed: core.seed,
    speakerId: input.speakerId,
    traits: speaker.traits ?? {},
    momentKey: input.momentKey,
    said: new Set(),
  });
  if (!line || "unused" in line) return null;
  const cited = new Set(
    Object.values(facts).flatMap((fact) => [...fact.sourceRecordIds]),
  );
  return {
    text: line.text,
    pieceKey: line.pieceKey,
    sourceRecordIds: [input.speakerId, ...cited],
    facts,
  };
}

/** Every fact the answer may say: the tie, the race and the reason that carried it. */
export function campaignAnswerFacts(
  core: Readonly<CoreState>,
  input: AnswerInput,
): Facts {
  const speaker = core.people.get(input.speakerId);
  if (!speaker) return {};
  const facts: Facts = {};
  const side = tieSide(core, input.speakerId, input.playerId);
  if (side)
    facts[`tie-${side.side}`] = {
      text: speaker.givenName,
      sourceRecordIds: [side.tieId],
    };
  const player = core.people.get(input.playerId);
  if (player)
    facts.name = { text: player.givenName, sourceRecordIds: [player.id] };
  const town = corePlaceByJurisdictionId(speaker.placeId as never);
  if (town)
    facts.place = { text: spoken(town), sourceRecordIds: [speaker.placeId] };
  if (!input.filingId) return facts;
  Object.assign(facts, raceFacts(core, input.filingId, input.playerId));
  Object.assign(
    facts,
    input.ask === "volunteer"
      ? volunteerFacts(core, input.filingId, input.speakerId, input.yes)
      : endorseFacts(core, input.filingId, input.speakerId),
  );
  return facts;
}

/** The office and the other candidate of the filing a campaign ask is made for. */
function raceFacts(
  core: Readonly<CoreState>,
  filingId: string,
  playerId: PersonId,
): Facts {
  if (!core.modules.has(ELECTIONS_MODULE_ID)) return {};
  const api = coreAPI(core as CoreState);
  const filing = filingOf(api, filingId);
  if (!filing) return {};
  const facts: Facts = {};
  const office = officeSaid(core, { contestId: filing.contestId });
  if (office)
    facts.office = {
      text: office.text,
      sourceRecordIds: [filing.id, filing.contestId],
    };
  const [rival] = filingsInContest(api, filing.contestId)
    .filter(
      (row) =>
        row.personId !== playerId &&
        row.status !== "withdrawn" &&
        row.status !== "short",
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  const person = rival ? core.people.get(rival.personId as PersonId) : null;
  if (rival && person)
    facts.opponent = {
      text: fullName(person),
      sourceRecordIds: [filing.contestId, rival.id, person.id],
    };
  return facts;
}

/**
 * The part of a volunteer's reasons that carried their answer, as the
 * campaign engine weighed it (`volunteerWeighing`): for a yes, family, else
 * the larger of closeness and liking; for a no, what `volunteerLapseReason`
 * names by the same test, their work's hours, a candidate they think less
 * of, or nothing to carry them.
 */
function volunteerFacts(
  core: Readonly<CoreState>,
  filingId: string,
  speakerId: PersonId,
  yes: boolean,
): Facts {
  if (!core.modules.has(CAMPAIGNS_MODULE_ID)) return {};
  const api = coreAPI(core as CoreState);
  const campaign = campaignFor(api, filingId);
  const person = core.people.get(speakerId);
  const player = core.people.get(campaign.candidateId as PersonId);
  if (!person || !player) return {};
  const w = volunteerWeighing(api, campaign, person);
  const named = (key: string): Facts => ({
    [key]: { text: player.givenName, sourceRecordIds: [person.id, player.id] },
  });
  if (yes) {
    if (w.family) return named("reason-family");
    return named(w.closeness >= w.warmth ? "reason-close" : "reason-liked");
  }
  if (w.workLoad >= Math.max(P.zero, -w.warmth) && w.workLoad >= w.closeness) {
    const hours = Math.round(w.mainJobMinutes / P.minutesPerHour);
    if (w.mainJobId && hours > P.zero)
      return {
        "reason-work": {
          text: `${hours} hours a week`,
          sourceRecordIds: [w.mainJobId],
        },
        ...workFacts(core, w.mainJobId),
      };
  }
  return named(w.warmth < P.zero ? "reason-cooled" : "reason-distant");
}

/** The employer and the kind of place of a job, from the jobs engine's books. */
function workFacts(core: Readonly<CoreState>, jobId: string): Facts {
  const job = core.jobs.get(jobId as never);
  const org = job ? core.organizations.get(job.organizationId) : undefined;
  const employer = org ? employerWords(org) : null;
  if (!job || !org || !employer) return {};
  return {
    employer: { text: employer, sourceRecordIds: [job.id, org.id] },
    workplace: {
      text: workplaceSaid(org.classification),
      sourceRecordIds: [job.id, org.id],
    },
  };
}

/** The kept endorsement answer's own reason, as facts. */
function endorseFacts(
  core: Readonly<CoreState>,
  filingId: string,
  speakerId: PersonId,
): Facts {
  if (!core.modules.has(CAMPAIGNS_MODULE_ID)) return {};
  const api = coreAPI(core as CoreState);
  const row = endorsementsOf(api, filingId).find(
    (r) => r.speakerId === speakerId && r.organizationId === null,
  );
  const player = row ? core.people.get(row.candidateId as PersonId) : undefined;
  if (!row || !player) return {};
  const named = (key: string): Facts => ({
    [key]: { text: player.givenName, sourceRecordIds: [row.id, player.id] },
  });
  // A question with no spoken name is said as the side alone ("agrees",
  // "disagrees"), filled with the player's given name.
  const said = (key: string, question: string | null | undefined): Facts => {
    const text = question ? questionSaid(question) : null;
    return text
      ? { [`${key}-on`]: { text, sourceRecordIds: [row.id] } }
      : named(key);
  };
  switch (row.reason) {
    case "agrees": {
      const person = core.people.get(speakerId);
      return person
        ? said(
            "agrees",
            endorsementWeighing(api, campaignFor(api, filingId), person)
              .agreesOn?.question,
          )
        : named("agrees");
    }
    case "close-tie":
      return named("reason-close");
    case "disagrees":
      return said("disagrees", row.issue);
    case "prefers-rival": {
      const filing = row.rivalFilingId
        ? filingOf(api, row.rivalFilingId)
        : undefined;
      const person = filing
        ? core.people.get(filing.personId as PersonId)
        : undefined;
      return filing && person
        ? {
            backs: {
              text: fullName(person),
              sourceRecordIds: [row.id, filing.id, person.id],
            },
          }
        : named("reason-declines");
    }
    default:
      return named("reason-declines");
  }
}
