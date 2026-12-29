import { goOnAtFundraiser, sayAtFundraiser } from "../fundraiser";
import { handedIn } from "../filing-night";
import { donorMeetingToday } from "../../core2/modules/campaigns";
import { coreAPI } from "../../core2/state";
import { playerNowV1 } from "../../core2/player-stops-v1";
import { keepVoice } from "../../director/speaker-voice";
import { afterSpeech, atSquare, writtenFirstSpeech } from "../square-reaction";
// The campaign screen's routes of the play server, moved from handler.ts by scripts/screens/split-routes.mjs.
import {
  answerCall,
  lastCall,
  callSittingSoFar,
  nextCall,
  noteDecline,
} from "../donor-call";
import {
  campaignView,
  outingScene,
  runningMatePicked,
  runningMateAsked,
  playerRecord,
  donationAsksView,
  answerAsk,
  campaignAct,
  setPlatform,
  speechGive,
  campaignDay,
  partyOuting,
  campaignDayHours,
  debateAnswer,
  debateAccept,
} from "../campaign";
import type { PersonId } from "../../core2/types";
import {
  counterVisit,
  counterOpening,
  fileAtCounter,
  leftAfterReply,
} from "../filing";
import { openingArrivalMinute } from "../../director/opening-evening";
import { makeIsoDate } from "../../core2/kernel/dates";
import { parameter } from "../../core2/parameters";
import { joinPartyAs, announceForOffice, fileForOffice } from "../government";
import type { Route } from "../session-state";
import {
  goOutWith,
  namesFor,
  requireCore,
  shownMinute,
  sitDown,
  state,
  withTalkable,
} from "../session-state";

import { recordCounterReceipt } from "../counter-receipt";
import { managerOffer, answerManager } from "../manager-offer";
import { answerPlayerAsk, playerAsks } from "../player-asks";
import { whoToCall } from "../who-to-call";

export const campaignRoutes: readonly Route[] = [
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/campaign/callees",
    run: async ({ url, send }) => {
      send(
        200,
        whoToCall(
          requireCore(),
          state.player!.personId!,
          url.searchParams.get("filingId") ?? "",
        ),
      );
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/campaign/manager",
    run: async ({ url, send }) => {
      const answered = answerManager(url.searchParams);
      send(answered ? 200 : 409, { answered });
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/campaign",
    run: async ({ url, send }) => {
      const id = url.searchParams.get("id") ?? "";
      const view = campaignView(requireCore(), id);
      // No outing is on offer until election morning is answered: the
      // morning's own screen has the last doors to knock on.
      const held =
        state.player?.personId === id && state.player.electionMorningOpen;
      send(200, {
        ...view,
        campaigns: view.campaigns.map((row) => ({
          ...row,
          // A first speech is offered only where its words are written.
          firstSpeech: writtenFirstSpeech(
            requireCore(),
            id as PersonId,
            row.filing.contestId,
            row.campaign.platform,
            view.venues,
          ),
          manager:
            state.player?.personId === id
              ? managerOffer(row.filing.id)
              : undefined,
          outings: held
            ? row.outings.map((outing) => ({
                ...outing,
                available: false,
              }))
            : row.outings,
        })),
      });
      return;
    },
  },
  // A player running for governor takes "Choose for me": the strongest of the people offered
  // who would say yes is named, with no scene (asking someone is /api/campaign/running-mate/ask).
  {
    match: ({ request, url }) =>
      request.method === "POST" &&
      url.pathname === "/api/campaign/running-mate",
    run: async ({ url, send }) => {
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      send(
        200,
        runningMatePicked(
          requireCore(),
          state.player.personId,
          url.searchParams.get("filingId") ?? "",
        ),
      );
      return;
    },
  },
  // A player running for governor asks one of the people offered to be their running mate:
  // the ask plays as a scene on the clock, and only its ending names anyone (brief J).
  {
    match: ({ request, url }) =>
      request.method === "POST" &&
      url.pathname === "/api/campaign/running-mate/ask",
    run: async ({ url, send }) => {
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      const asked = runningMateAsked(
        requireCore(),
        state.player.personId,
        url.searchParams.get("filingId") ?? "",
        url.searchParams.get("personId") ?? "",
      );
      send(200, sitDown(state.player.personId as PersonId, asked));
      return;
    },
  },
  // The player's record in office, as voters read it: what the Campaigns screen plans a re-run from.
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/campaign/record",
    run: async ({ url, send }) => {
      send(200, playerRecord(requireCore(), url.searchParams.get("id") ?? ""));
      return;
    },
  },
  // A party's invitation and a campaign's ask for evenings: each waits on the player's own press.
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/asks",
    run: async ({ send }) => {
      send(200, playerAsks());
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/asks/answer",
    run: async ({ url, send }) => {
      if (answerPlayerAsk(url.searchParams)) send(200, playerAsks());
      else send(400, { error: "Nothing is waiting on that answer." });
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/campaign/asks",
    run: async ({ send }) => {
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      send(200, donationAsksView(requireCore(), state.player.personId));
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/campaign/asks/answer",
    run: async ({ url, send }) => {
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      send(
        200,
        answerAsk(requireCore(), state.player.personId, {
          askId: url.searchParams.get("askId") ?? "",
          answer: url.searchParams.get("answer") ?? "",
          amountMinor: Number(url.searchParams.get("amountMinor")) || undefined,
        }),
      );
      return;
    },
  },
  // One stand on the player's platform, set or taken off (Where I stand).
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/campaign/platform",
    run: async ({ url, send }) => {
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      send(
        200,
        setPlatform(requireCore(), state.player.personId, {
          filingId: url.searchParams.get("filingId") ?? "",
          question: url.searchParams.get("question") ?? "",
          position: Number(url.searchParams.get("position")),
        }),
      );
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/campaign/act",
    run: async ({ url, send }) => {
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      const number = (key: string) =>
        Number(url.searchParams.get(key)) || undefined;
      send(
        200,
        campaignAct(requireCore(), state.player.personId, {
          filingId: url.searchParams.get("filingId") ?? "",
          kind: url.searchParams.get("kind") ?? "",
          amountMinor: number("amountMinor"),
          sampleSize: number("sampleSize"),
        }),
      );
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/campaign/speech",
    run: async ({ url, send }) => {
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      const core = requireCore();
      const id = state.player.personId;
      const input = {
        filingId: url.searchParams.get("filingId") ?? "",
        question: url.searchParams.get("question") ?? "",
        venue: url.searchParams.get("venue") ?? "",
      };
      const result = speechGive(core, id, input, shownMinute());
      // A saved speech from before the page has no spoken steps.
      const page = url.searchParams.get("page");
      const written =
        page === "B008c-square" ||
        page === "B008c-square-v2" ||
        page === "B008c-square-v3"
          ? page
          : null;
      const scene = withTalkable(core, id, result.scene);
      const reaction = afterSpeech(core, id, input, scene, written);
      if (written) {
        // Private campaign changes are not the speaker's account of the room.
        return send(200, {
          reached: result.reached,
          scene,
          reaction,
        });
      }
      send(200, { ...result, scene, ...(reaction ? { reaction } : {}) });
    },
  },
  {
    match: ({ request, url }) =>
      (request.method === "GET" || request.method === "POST") &&
      url.pathname === "/api/campaign/square",
    run: async ({ request, url, send }) => {
      const id = state.player?.personId;
      if (!id) throw new Error("Choose a resident first.");
      const post = request.method === "POST";
      const response = atSquare(
        requireCore(),
        id,
        post ? url.searchParams : undefined,
      );
      if (post && !response) return send(409, { stale: true });
      send(200, response);
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/campaign/reply",
    run: async ({ url, send }) => {
      const id = state.player?.personId;
      if (!id) throw new Error("Choose a resident first.");
      const answer = answerCall(requireCore(), id, url.searchParams);
      send(answer ? 200 : 409, answer);
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/campaign/day",
    run: async ({ url, send }) => {
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      if (state.player.electionMorningOpen)
        throw new Error("Answer election morning first.");
      // The day is lived to its morning first, so what is done is kept under
      // the day it is done on, never the evening before it.
      const hours = campaignDayHours(
        requireCore(),
        state.player.personId,
        url.searchParams.get("filingId") ?? "",
        url.searchParams.get("kind") ?? "",
      );
      const oneCall =
        url.searchParams.get("kind") === "raise-money" &&
        url.searchParams.get("oneCall") === "1";
      const expected = oneCall ? url.searchParams.get("callIndex") : null;
      const callFiling = url.searchParams.get("filingId") ?? "";
      if (
        expected !== null &&
        expected !== String(nextCall(requireCore(), callFiling))
      )
        return send(409, { stale: true });
      if (
        oneCall &&
        (!hours ||
          (state.player.packet && state.player.packet.kind !== "complete") ||
          state.player.pollingPlace)
      ) {
        send(200, { paused: true, packet: state.player.packet });
        return;
      }
      const began = hours
        ? state.player.beginDay(oneCall ? 0 : hours)
        : undefined;
      if (oneCall && began?.packet && began.packet.kind !== "complete") {
        send(200, {
          paused: true,
          packet: began.packet,
          names: namesFor(began.packet),
        });
        return;
      }
      if (
        oneCall &&
        began &&
        !campaignDayHours(
          requireCore(),
          state.player.personId,
          url.searchParams.get("filingId") ?? "",
          "raise-money",
        )
      ) {
        send(200, {
          paused: true,
          packet: began.packet,
          names: namesFor(began.packet),
        });
        return;
      }
      const today = state.player.packet?.at.date;
      if (hours && today !== requireCore().date)
        throw new Error("The day this is done on has not begun.");
      // The night came first: someone who died in it goes out to nobody.
      if (began && !requireCore().people.get(state.player.personId)?.alive) {
        send(200, { packet: began.packet, names: namesFor(began.packet) });
        return;
      }
      // beginDay may have crossed midnight. Keep this start through spend and reopen.
      const startMinute = shownMinute();
      const { met, ...day } = campaignDay(
        requireCore(),
        state.player.personId,
        {
          filingId: url.searchParams.get("filingId") ?? "",
          kind: url.searchParams.get("kind") ?? "",
          outletId: url.searchParams.get("outletId") ?? undefined,
          oneCall,
          minute: state.player.packet?.at.minuteOfDay,
          askPersonId: url.searchParams.get("personId") ?? undefined,
        },
      );
      // The doors that opened and the donors on the phone have their scenes
      // now, while the player is out with them.
      const id = state.player.personId as PersonId;
      if (day.kind === "canvass") state.director?.stageDoors(requireCore(), id);
      if (expected !== null && day.calls.length === 1)
        noteDecline(requireCore(), callFiling, Number(expected));
      const dialogue =
        oneCall && day.calls.length
          ? lastCall(requireCore(), url.searchParams.get("filingId")!)
          : null;
      if (day.kind === "raise-money" && !oneCall)
        state.director?.stageCalls(requireCore(), id, met);
      const sitting =
        oneCall && day.calls.length
          ? callSittingSoFar(
              requireCore(),
              url.searchParams.get("filingId")!,
              url.searchParams.has("sitting")
                ? Number(url.searchParams.get("sitting"))
                : undefined,
            )
          : null;
      // The outing's hours come off the same clock the packet reports.
      const spent = state.player.spend(day.hours) ?? began;
      send(200, {
        ...day,
        ...(dialogue ? { dialogue } : {}),
        ...(sitting ? { sitting } : {}),
        ...(met.length
          ? {
              scene: goOutWith(requireCore(), id, {
                kind: day.kind,
                met,
                startMinute,
              }),
            }
          : oneCall && day.calls.length
            ? {
                scene: outingScene(
                  requireCore(),
                  id,
                  { kind: day.kind, met: [], startMinute },
                  new Set(),
                ),
              }
            : {}),
        ...(spent
          ? { packet: spent.packet, names: namesFor(spent.packet) }
          : {}),
      });
      return;
    },
  },
  // The player's own moves at their donor meeting: into the room, out of it,
  // back again, and the ask, once a meeting.
  {
    match: ({ request, url }) =>
      request.method === "POST" &&
      url.pathname.startsWith("/api/campaign/party/"),
    run: async ({ url, send }) => {
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      const core = requireCore();
      const api = coreAPI(core);
      const id = state.player.personId;
      const meeting = donorMeetingToday(api, id);
      if (!meeting || meeting.id !== url.searchParams.get("meetingId"))
        throw new Error("That evening is over.");
      const move = url.pathname.slice("/api/campaign/party/".length);
      if (move === "room") goOnAtFundraiser(core, meeting.id);
      else if (move === "say")
        sayAtFundraiser(
          core,
          meeting.id,
          url.searchParams.get("choiceId") ?? "",
        );
      else if (move === "leave") state.outing = undefined;
      else if (move === "return") {
        state.visit = undefined;
        state.outing = {
          ...partyOuting(core, id)!,
          date: playerNowV1(core, id).date,
        };
      } else throw new Error("No such move.");
      send(200, {});
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/campaign/debate",
    run: async ({ url, send }) => {
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      const answers = JSON.parse(url.searchParams.get("answers") ?? "[]") as {
        question: string;
        position: number | null;
      }[];
      send(
        200,
        debateAnswer(
          requireCore(),
          state.player.personId,
          url.searchParams.get("debateId") ?? "",
          answers,
        ),
      );
      return;
    },
  },
  // The player accepts a debate's invitation; the director stages the sitting.
  {
    match: ({ request, url }) =>
      request.method === "POST" &&
      url.pathname === "/api/campaign/debate/accept",
    run: async ({ url, send }) => {
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      send(
        200,
        debateAccept(
          requireCore(),
          state.player.personId,
          url.searchParams.get("debateId") ?? "",
        ),
      );
      return;
    },
  },
  // When the office that takes these filings is next open (its clerk's own
  // hours); `opens` is absent while it is open now.
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/filing/hours",
    run: async ({ url, send }) => {
      const current = requireCore();
      const opens = counterOpening(
        current,
        url.searchParams.get("filedWith") ?? "",
        state.player?.packet?.at ?? {
          date: current.date,
          minuteOfDay:
            state.director?.ledger.opening?.date === current.date
              ? openingArrivalMinute(current, state.player?.personId ?? "")
              : 12 * 60,
        },
      );
      send(200, opens ? { opens } : {});
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" &&
      [
        "/api/filing/open",
        "/api/filing/leave",
        "/api/filing/hand",
        "/api/filing/file",
      ].includes(url.pathname),
    run: async ({ url, send, options }) => {
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      const filedWith = url.searchParams.get("filedWith") ?? "";
      const current = requireCore();
      const id = url.searchParams.get("contestId") ?? "";
      const player = state.player;
      const legacy = url.pathname === "/api/filing/file";
      if (legacy && !options.replaying) throw Error("No filing decision.");
      const pending = visits.get(player);
      visits.delete(player);
      if (url.pathname === "/api/filing/leave") {
        if (
          pending?.replies.includes(url.searchParams.get("reply") ?? "") &&
          pending.clerk &&
          pending.id === id &&
          pending.filedWith === filedWith &&
          pending.packet === player.packet
        )
          leftAfterReply(
            current,
            player.personId!,
            pending.clerk,
            id,
            filedWith,
            url.searchParams.get("reply"),
          );
        send(200, {});
        return;
      }
      const hand = url.pathname === "/api/filing/hand";
      if (!legacy) {
        const visit = counterVisit(current, id, filedWith);
        if (visit.refusal) {
          send(200, visit);
          return;
        }
        if (
          hand &&
          (!pending ||
            pending.packet !== player.packet ||
            pending.id !== id ||
            pending.party !== visit.party ||
            pending.clerk !== visit.clerk?.id)
        )
          throw Error("No filing decision.");
      }
      // The office keeps its clerk's hours: papers for a closed one go in at
      // its next opening, the clock moving there (owner, Nov 1:
      // "it should have started the next day").
      const now = state.player.packet?.at ?? {
        date: current.date,
        minuteOfDay:
          state.director?.ledger.opening?.date === current.date
            ? openingArrivalMinute(current, state.player.personId)
            : 12 * 60,
      };
      const opens = counterOpening(current, filedWith, now);
      if (hand && opens) throw Error("The office is closed.");
      if (opens) {
        const reachedOpening = () => {
          const at = state.player?.packet?.at;
          return (
            !!at &&
            (at.date > opens.date ||
              (at.date === opens.date && at.minuteOfDay >= opens.minuteOfDay))
          );
        };
        // A fresh clock first lives to the morning's start; the wait goes on
        // from there until it stands at the opening.
        let waited: ReturnType<typeof state.player.waitUntil> | undefined;
        for (let tries = 0; tries < 3 && !reachedOpening(); tries += 1) {
          waited = state.player.waitUntil({
            date: makeIsoDate(opens.date),
            minuteOfDay: opens.minuteOfDay,
          });
          if (!waited || state.player.packet?.kind !== "complete") break;
        }
        // Something came up on the way: it is lived first, the counter
        // waits for the next try.
        const reached = state.player.packet?.at;
        if (
          !waited ||
          state.player.packet?.kind !== "complete" ||
          !reached ||
          !reachedOpening()
        ) {
          send(200, { waiting: true, packet: state.player.packet });
          return;
        }
      }
      if (!legacy && !hand) {
        const packet = player.packet;
        const visit = counterVisit(current, id, filedWith, packet?.at ?? now);
        if (
          !visit.refusal &&
          !counterOpening(current, filedWith, packet?.at ?? now)
        )
          visits.set(player, {
            packet,
            id,
            party: visit.party,
            clerk: visit.clerk?.id,
            filedWith,
            replies:
              !visit.clerk?.speech || visit.clerk.speech.familiar
                ? []
                : (visit.clerk.speech.closing?.picks.map((p) => p.at) ?? [
                    "10",
                    "12",
                    "13",
                  ]),
          });
        else if (!visit.refusal) {
          send(200, { waiting: true, packet });
          return;
        }
        if (visit.clerk?.speech) keepVoice(current, visit.clerk.id);
        send(200, {
          ...visit,
          ...(opens && packet ? { packet, names: namesFor(packet) } : {}),
        });
        return;
      }
      const result = fileAtCounter(
        current,
        state.player.personId,
        url.searchParams.get("contestId") ?? "",
      );
      if (hand)
        recordCounterReceipt(
          current,
          state.player.personId,
          pending?.clerk,
          result,
        );
      if (
        hand &&
        "filing" in result &&
        (result.status === "on-ballot" || result.status === "petitioning")
      )
        handedIn(current, result.filing.id, pending?.clerk);
      // Filing takes the afternoon at the counter: taking out the petition,
      // the clerk's questions, the wait. The hours come off the same clock
      // the packet reports.
      const spent =
        result.status === "refused"
          ? undefined
          : state.player.spend(
              parameter("filingVisitHours", current.data.parameters),
            );
      const packet = spent?.packet ?? (opens ? state.player.packet : undefined);
      send(200, {
        result,
        ...(packet ? { packet, names: namesFor(packet) } : {}),
      });
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/party/join",
    run: async ({ url, send, options }) => {
      // Only old saved requests joined directly, before there was a question.
      if (!options.replaying) throw Error("No party decision.");
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      send(
        200,
        joinPartyAs(
          requireCore(),
          state.player.personId,
          url.searchParams.get("partyId") ?? "",
        ),
      );
      return;
    },
  },
  // Announce for a race whose filing opens later (owner, Nov 17: "Run now,
  // file on the date").
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/announce",
    run: async ({ url, send }) => {
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      send(
        200,
        announceForOffice(
          requireCore(),
          state.player.personId,
          url.searchParams.get("contestId") ?? "",
        ),
      );
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/file",
    run: async ({ url, send, options }) => {
      if (!options.replaying && !options.developer)
        throw Error("No filing decision.");
      if (!state.player?.personId) throw new Error("Choose a resident first.");
      send(
        200,
        fileForOffice(
          requireCore(),
          state.player.personId,
          url.searchParams.get("contestId") ?? "",
        ),
      );
      return;
    },
  },
];

// The counter belongs to this life. Moving on, leaving or handing in invalidates it.
const visits = new WeakMap<
  object,
  {
    packet: unknown;
    id: string;
    party: string | null | undefined;
    clerk: string | undefined;
    filedWith: string;
    replies: string[];
  }
>();
