import { P } from "../core2/parameters";
import { pageAt } from "./pages/spots";
import { pendingRequest } from "./pages/endorsement";
import { offeredCall } from "./pages/a004";
/**
 * What a scene the director picked opens with: the writers' page for that
 * moment, or a speech as its record kept it. This is the one place that says
 * whether a scene has anything to say. The director asks it before a scene can
 * stop the day, and the screen plays what it answers, so a scene nobody has
 * written never opens.
 */
import type { CoreState, PersonId } from "../core2/types";
import { playerNowV1 } from "../core2/player-stops-v1";
import { addressPartsOf } from "./address-render";
import type { Director } from "./ledger";
import { ADDRESS_FACT } from "./opening-facts";
import { nextInvitation } from "./pages/next-invitation";
import type { PageMoment } from "./pages/page-world";
import type { SceneBinding, ScheduleEntry } from "./scheduling";
import type { Moment } from "./types";

export interface WrittenLine {
  readonly speakerId: PersonId;
  readonly text: string;
  /** The page and the paragraph it's from. */
  readonly page: { readonly code: string; readonly at: number };
}

export interface WrittenScene {
  readonly offer?: ReturnType<typeof offeredCall>;
  readonly binding: SceneBinding;
  /** What a page has them say, in order. */
  readonly lines: readonly WrittenLine[];
  /** A speech given, in the parts its record keeps. */
  readonly speech?: {
    readonly recordId: string;
    readonly speakerId: PersonId;
    readonly parts: readonly string[];
    readonly office: string;
  };
}

/** The page's lines for one situation, by its key; none where its page has nothing for this moment. */
const PAGES: Readonly<
  Record<
    string,
    (moment: PageMoment, themId: PersonId) => readonly WrittenLine[]
  >
> = {
  "party-meeting-invite": (moment, speakerId) => {
    const line = moment.byPhone && nextInvitation(moment);
    return line
      ? [{ speakerId, text: line.text, page: { code: "B009b", at: line.at } }]
      : [];
  },
};

/** The President's own address, as the writer wrote it and the record kept it. */
function addressOf(
  core: Readonly<CoreState>,
  binding: SceneBinding,
  causeId: string,
): WrittenScene["speech"] {
  const record = core.durableLog.get(causeId);
  const speakerId = record?.facts?.[ADDRESS_FACT.president] as
    PersonId | undefined;
  const parts = addressPartsOf(record?.facts);
  return binding.said && speakerId && parts.length
    ? { recordId: causeId, speakerId, parts, office: "president" }
    : undefined;
}

/** The scene a picked moment plays, or nothing where nobody has written it. */
export function writtenScene(
  core: Readonly<CoreState>,
  director: Director,
  personId: PersonId,
  entry: ScheduleEntry,
  options: { moment?: Moment | undefined; minuteOfDay?: number } = {},
): WrittenScene | undefined {
  const moment =
    options.moment ??
    director.ledger.people.get(personId)?.momentsById.get(entry.momentId);
  if (!moment) return undefined;
  for (const binding of entry.bindings) {
    const speech = addressOf(core, binding, moment.causeId);
    if (speech) return { binding, lines: [], speech };
    const themId = binding.roles
      .find((row) => row.role === binding.opener)
      ?.personIds.find((id) => id !== personId);
    if (!themId || !core.people.get(themId)?.alive) continue;
    if (
      binding.typeKey === "job-offer" &&
      !entry.answered?.includes(binding.typeKey) &&
      !entry.passed?.[binding.typeKey]
    ) {
      const offer = offeredCall(core, moment.causeId, personId, themId);
      if (offer)
        return {
          binding,
          offer,
          lines: [
            {
              speakerId: themId,
              text: offer.opening[P.zero]!.text,
              page: { code: offer.page, at: offer.opening[P.zero]!.n },
            },
          ],
        };
    }
    const now = playerNowV1(core as CoreState, personId);
    if (
      binding.typeKey === "endorsement-ask" &&
      binding.setting.kind === "home" &&
      binding.setting.recordId
    ) {
      const contestId = core.durableLog.get(moment.causeId)?.facts?.contestId;
      if (typeof contestId !== "string") continue;
      const request = {
        core,
        playerId: personId,
        themId,
        recordId: moment.causeId,
        contestId,
        byPhone: false,
        at: {
          date: core.date,
          minuteOfDay: options.minuteOfDay ?? now.minuteOfDay,
          outing: false,
          roomId: binding.setting.recordId,
        },
      };
      const page =
        pendingRequest(request) && pageAt(request, "endorsement-ask");
      if (
        page &&
        page !== "none" &&
        page.spot.page === "B001b" &&
        page.view.opens.lines.length
      )
        return {
          binding,
          lines: page.view.opens.lines.map((line) => ({
            speakerId: themId,
            text: line.text,
            page: { code: page.spot.page, at: line.at },
          })),
        };
    }
    const lines =
      PAGES[binding.typeKey]?.(
        {
          core,
          playerId: personId,
          themId,
          recordId: moment.causeId,
          byPhone: binding.setting.kind === "phone",
          at: {
            date: core.date,
            minuteOfDay: options.minuteOfDay ?? now.minuteOfDay,
            outing: false,
          },
        },
        themId,
      ) ?? [];
    if (lines.length) return { binding, lines };
  }
  return undefined;
}

/** Whether a moment already on the player's ledger has a scene to open now. */
export function momentOpens(
  core: Readonly<CoreState>,
  director: Director,
  personId: PersonId,
  momentId: string,
): boolean {
  const entry = director.ledger.people
    .get(personId)
    ?.schedule.find((row) => row.momentId === momentId);
  return !!entry && !!writtenScene(core, director, personId, entry);
}
