/* global URLSearchParams */
// Moved out of src/bench/play.mjs by scripts/screens/split-client.mjs: campaignParts takes the page's context first.
import { numberBox } from "./fields.mjs";
import { bold, line } from "./text.mjs";
import { makeButton, buttonRow } from "./button.mjs";
import {
  stripBoard,
  stripSection,
  stripSectionBare,
  dotRows,
  nameLink,
} from "./strips.mjs";
import { moneyWords, dateWords } from "../../english/plain-words.mjs";
import { actButton, debateCard } from "./campaign-acts.mjs";
import {
  standsSet,
  standWords,
  whereIStandPage,
} from "./where-i-stand-screen.mjs";
import { giveSpeechPage } from "./give-speech-screen.mjs";
import { pager } from "./pager.mjs";
import { factRow } from "./list-row.mjs";
import { campaignPage } from "./campaign-head.mjs";

/** What the Ad button spends. */
const AD_MINOR = 5000;
/** The player's own stands the board lists at once; the rest are on Where I stand. */
const STANDS_ON_BOARD = 2;

/** Where the race stands: the voters each candidate has reached and moved, and the last poll, as labels and numbers. */
function standingRows(ctx, { causes, filingCloses, poll }) {
  const words = ctx.controls.raceStanding;
  const mine = causes.find((who) => who.you);
  const others = causes.filter((who) => !who.you);
  return [
    { label: words.reached, value: String(mine?.reached ?? 0) },
    { label: words.warmer, value: String(mine?.warmer ?? 0) },
    { label: words.cooler, value: String(mine?.cooler ?? 0) },
    ...others.map((who) => ({
      label: nameLink(who.name, () => {
        ctx.closeSheet();
        ctx.showPerson({ personId: who.candidateId });
      }),
      value: ctx.controls.campaignResults.reached.replace("{n}", who.reached),
    })),
    ...(filingCloses
      ? [{ label: words.closes, value: dateWords(filingCloses) }]
      : []),
    ...(poll
      ? [
          {
            label: words.poll,
            value: `${dateWords(poll.date)} · ${words.asked.replace("{n}", poll.contacted)}`,
          },
          ...causes
            .filter((who) => poll.answers[who.candidateId] !== undefined)
            .map((who) => ({
              label: who.name,
              value: String(poll.answers[who.candidateId]),
            })),
        ]
      : []),
  ];
}

export async function campaignParts(ctx) {
  const v = await ctx.api(`/api/campaign?id=${encodeURIComponent(ctx.me.id)}`);
  const parts = [];
  for (const race of v.campaigns) {
    const {
      filing,
      contest,
      campaign,
      pollSample,
      pollMinor,
      petition,
      outings,
      filingCloses,
      polls,
      causes,
      debates,
      team,
      log,
      runningMate,
    } = race;
    const managerAnswer = (move, label) =>
      makeButton({
        textContent: label,
        onclick: async () => {
          await ctx.post(
            `/api/campaign/manager?${new URLSearchParams({ filingId: filing.id, offer: race.manager.id, move })}`,
          );
          await ctx.backToCampaign(filing.id);
        },
      });
    const goOut = async (outing, outletId) => {
      ctx.campaignFrom = filing.id;
      const kindOf = {
        doors: "canvass",
        calls: "raise-money",
        event: "event",
        forum: "forum",
        interview: "interview",
        party: "donor-meeting",
      };
      if (outing === "calls") {
        const choice = outings.find((o) => o.outing === "calls");
        if (!choice?.ask) return;
        return ctx.phoneScene({
          filingId: filing.id,
          ask: choice.ask,
          dial: () =>
            ctx.post(
              "/api/campaign/day?" +
                new URLSearchParams({
                  filingId: filing.id,
                  kind: "raise-money",
                  oneCall: "1",
                  ask: String(choice.ask.at),
                }),
            ),
        });
      }
      const result = await ctx.post(
        `/api/campaign/day?${new URLSearchParams({ filingId: filing.id, kind: kindOf[outing], ...(outletId ? { outletId } : {}) })}`,
      );
      // The outing's hours moved the clock: the card shows the new time.
      if (result.packet) ctx.renderPacket(result.packet);
      // The player didn't live to do it: there is no outing to report.
      if (!result.kind) return;
      const gave = (result.calls ?? []).filter((call) => call.givenMinor > 0);
      ctx.campaignLines = gave.map(
        (call) => `${call.name} · ${moneyWords(call.givenMinor)}`,
      );
      ctx.campaignResult = [
        ctx.controls.campaignOutings[outing],
        result.doorsKnocked
          ? ctx.controls.campaignResults.doors.replace(
              "{n}",
              result.doorsKnocked,
            )
          : "",
        // Doors that opened on a petition's outing, whether asked to sign or
        // for the vote (the Words lead, Nov 14); "reached" says the people met
        // and shows where any door asked for the vote.
        result.answered !== null && result.answered !== undefined
          ? ctx.controls.campaignResults.answered.replace(
              "{n}",
              result.answered,
            )
          : "",
        result.reached &&
        (result.votesAsked === null ||
          result.votesAsked === undefined ||
          result.votesAsked > 0)
          ? ctx.controls.campaignResults.reached.replace("{n}", result.reached)
          : "",
        result.calls?.length
          ? ctx.controls.campaignResults.gave
              .replace("{n}", gave.length)
              .replace("{asked}", result.calls.length)
          : "",
        result.raisedMinor ? moneyWords(result.raisedMinor) : "",
      ]
        .filter(Boolean)
        .join(" · ");
      // An outlet that said no says why, in the words the board already has
      // (a refusal with no label there shows the outing's name only).
      const refusal = {
        "already-interviewed": ctx.controls.campaignUnavailable.interviewed,
        "no-room": ctx.controls.campaignUnavailable.outletsFull,
      }[result.interview?.reason];
      if (
        outing === "interview" &&
        result.interview?.status === "declined" &&
        refusal
      )
        ctx.campaignResult = refusal;
      // Something that came up while out holds the clock: it is shown, as
      // after Day, so Continue never stands over an empty screen.
      const moment = ctx.storyStop(result.packet);
      // The doors and the calls are seen where they happen, with the people reached.
      if (result.scene || moment) ctx.closeSheet();
      if (result.scene) {
        ctx.setBackdrop(result.scene.backdrop);
        ctx.drawHere(result.scene, (p) => ctx.talkTo(p.personId));
      }
      if (moment) await ctx.showStory(moment.recordId);
      if (!result.scene && !moment) ctx.backToCampaign(filing.id);
    };
    const act = async (kind, extra = {}) => {
      ctx.campaignFrom = filing.id;
      ctx.campaignLines = [];
      const result = await ctx.post(
        `/api/campaign/act?${new URLSearchParams({ filingId: filing.id, kind, ...extra })}`,
      );
      ctx.campaignResult =
        result.setAsideMinor !== undefined
          ? `${ctx.controls.campaignActs[kind]}: ${moneyWords(result.setAsideMinor)}`
          : result.spentMinor !== undefined
            ? `${ctx.controls.campaignActs[kind]}: ${moneyWords(result.spentMinor)} · ${ctx.controls.campaignResults.reached.replace("{n}", result.reached)}`
            : result.volunteers !== undefined
              ? ctx.volunteerCount(result.volunteers)
              : result.endorsements !== undefined
                ? ctx.endorsementCount(result.endorsements)
                : result.contacted !== undefined
                  ? `${ctx.controls.campaignActs[kind] ?? ""}: ${result.contacted} · ${Object.entries(
                      result.answers,
                    )
                      .map(
                        ([k, n]) =>
                          `${ctx.controls.raceStanding[k] ?? ctx.plain(k) ?? ""} ${n}`,
                      )
                      .join(" · ")}`
                  : result.reached !== undefined
                    ? `${ctx.controls.campaignActs[kind] ?? ""}: ${ctx.controls.campaignResults.reached.replace("{n}", result.reached)}`
                    : `${ctx.controls.campaignActs[kind] ?? ""}: ${result.answers.filter((a) => a.yes || a.givenMinor > 0).length} / ${result.answers.length}${result.answers.some((a) => a.givenMinor) ? ` · ${moneyWords(result.answers.reduce((t, a) => t + (a.givenMinor ?? 0), 0))}` : ""}`;
      // Who said yes, by name.
      if (kind === "volunteer" || kind === "endorsement")
        ctx.campaignLines = result.answers
          .filter((a) => a.yes)
          .map((a) => a.name);
      // It's done where it happens; what came of it shows on the board, over that room.
      if (result.scene) ctx.setBackdrop(result.scene.backdrop);
      ctx.backToCampaign(filing.id);
    };
    const T = ctx.controls.campaignBoard;
    // Why an outing is out of reach today, in the words the board already has.
    const whyWords = (choice) =>
      choice.why
        ? (ctx.controls.campaignUnavailable[choice.why.key] ?? "")
            .replace("{price}", moneyWords(choice.why.priceMinor ?? 0))
            .replace("{cash}", moneyWords(choice.why.cashMinor ?? 0))
        : "";
    const part = { filing, contest };
    // The race and its day, in the head of a page opened from the board.
    const aside = contest
      ? `${contest.title}, ${dateWords(contest.electionDate, { year: false })}`
      : "";
    const stood = standsSet(race);
    // The campaign board (the mock's pl-campaign): where the race stands in sentences the
    // English engine wrote, where the player stands, the money and every act.
    // One click per act (owner, Dec 1, P47 and P51: "I shouldn't have to click that every time"):
    // each outing and each ask is a button on the board itself. An outing that is out of reach
    // today stays on the board, disabled, and says why on hover.
    const outButtons = (outings ?? []).map((choice) => {
      const b = actButton({
        label: ctx.controls.campaignOutings[choice.outing],
        // Its hours, and what the hall costs before the event or forum is booked.
        takes:
          choice.outing === "calls"
            ? ctx.controls.campaignContact.minutesPerCall.replace(
                "{n}",
                choice.minutes,
              )
            : [
                choice.hours === 1
                  ? ctx.controls.campaignOutings.hour
                  : ctx.controls.campaignOutings.hours.replace(
                      "{n}",
                      choice.hours,
                    ),
                choice.hallMinor === undefined
                  ? ""
                  : moneyWords(choice.hallMinor),
              ]
                .filter(Boolean)
                .join(", "),
        testid: `board-${choice.outing}`,
        disabled: !choice.available,
        reason: choice.available ? "" : whyWords(choice) || T.notToday,
      });
      if (choice.available)
        b.addEventListener("click", () =>
          goOut(choice.outing, choice.outletId),
        );
      return b;
    });
    // stopgapId: SG-PLAY-campaign-acts-buttons
    const askButtons = ["volunteer", "endorsement", "ad", "poll"].map(
      (kind) => {
        const b = actButton({
          label: ctx.controls.campaignActs[kind],
          takes: kind === "ad" ? moneyWords(AD_MINOR) : "",
          testid: `board-${kind}`,
        });
        b.addEventListener("click", () =>
          act(
            kind,
            kind === "ad"
              ? { amountMinor: String(AD_MINOR) }
              : kind === "poll"
                ? { sampleSize: String(pollSample) }
                : {},
          ),
        );
        return b;
      },
    );
    const speech = actButton({
      label: T.speech,
      testid: "board-speech",
      disabled: !stood.length,
      reason: stood.length ? "" : ctx.controls.campaignUnavailable.noPlatform,
      onclick: () => giveSpeechPage(ctx, { race, venues: v.venues, aside }),
    });
    // What takes a sum the player types: the box and the button that spends it.
    const sums = [
      { kind: "mail", label: ctx.controls.campaignActs.mail, value: 50 },
      // Paid circulators gather the signatures a county, district or
      // statewide race needs outside the town while its petition circulates.
      ...(petition?.outside
        ? [
            {
              kind: "circulators",
              label: ctx.controls.campaignActs.circulators,
              value: 500,
            },
          ]
        : []),
      {
        kind: "contribute",
        label: ctx.controls.campaignContribute.give,
        value: 0,
      },
    ].map(({ kind, label, value }) => {
      const dollars = numberBox({
        value,
        min: 0,
        step: 1,
        label: `${label}, ${ctx.controls.campaignContribute.dollars}`,
      });
      const send = makeButton({
        textContent: label,
        onclick: () =>
          act(kind, {
            amountMinor: String(Math.round(Number(dollars.value) * 100)),
          }),
      });
      send.dataset.testid = `campaign-${kind}`;
      return buttonRow(bold("$"), dollars, send);
    });
    // What the last act from this board did.
    const did =
      ctx.campaignFrom === filing.id
        ? [ctx.campaignResult, ...ctx.campaignLines].filter(Boolean)
        : [];
    const change = makeButton({
      textContent: ctx.controls.whereIStand.change,
      onclick: () => whereIStandPage(ctx, { race, aside }),
    });
    change.dataset.testid = "board-where-i-stand";
    // The race across the top (the 2026-11-04 campaign board mock): its office, the day it is
    // decided and the money raised, so the board says which race it is before anything else.
    const board = stripBoard({
      className: "campaign-board",
      columns: [
        [
          stripSection(
            1,
            ctx.controls.raceStanding.title,
            dotRows([
              ...standingRows(ctx, {
                causes,
                filingCloses,
                poll: polls.at(-1),
              }),
              // Raised stands in the header strip, large.
              { label: T.spent, value: moneyWords(campaign.spentMinor) },
              { label: T.volunteers, value: String(campaign.volunteers) },
              { label: T.doors, value: String(campaign.doors) },
              // The petition record: the signatures held against those the
              // law asks, and the day they are due (owner, Nov 14: the tab keeps
              // the running total). A race that asks no signatures shows none.
              ...(petition?.needed
                ? [
                    {
                      label: T.signatures,
                      value: (petition.signed >= petition.needed
                        ? T.signaturesEnough
                        : T.signaturesHeld
                      ).replace("{date}", dateWords(petition.due)),
                    },
                  ]
                : []),
              // What the doors ask for now: signatures while the petition is short of its
              // target, votes after it.
              ...(petition?.gatherTarget
                ? [
                    {
                      label: T.asking,
                      value: petition.asksAtDoors
                        ? T.askingSignatures
                        : T.askingVotes,
                    },
                  ]
                : []),
              ...(campaign.endorsements
                ? [
                    {
                      label: T.endorsements,
                      value: String(campaign.endorsements),
                    },
                  ]
                : []),
            ]),
          ),
          stripSection(
            2,
            ctx.controls.whereIStand.title,
            ...(stood.length
              ? stood
                  .slice(0, STANDS_ON_BOARD)
                  .map(({ stand, position }) =>
                    line(standWords(ctx, stand, position)),
                  )
              : [line(ctx.controls.whereIStand.none)]),
            ...(stood.length > STANDS_ON_BOARD
              ? [
                  line(
                    ctx.controls.whereIStand.more.replace(
                      "{n}",
                      String(stood.length - STANDS_ON_BOARD),
                    ),
                  ),
                ]
              : []),
            buttonRow(change),
          ),
        ],
        [
          ...(did.length
            ? [stripSectionBare(1, ...did.map((text) => line(text)))]
            : []),
          stripSection(1, T.groupOut, buttonRow(...outButtons, speech)),
          stripSection(
            2,
            T.groupAsk,
            buttonRow(...askButtons),
            // A poll's price stands where it is bought.
            dotRows([
              {
                label: ctx.controls.campaignActs.poll,
                value: moneyWords(pollMinor),
              },
            ]),
          ),
          stripSection(2, T.money, ...sums),
          ...(runningMate ? [ctx.ticketSection(filing, runningMate)] : []),
        ],
        [
          // The inbox is empty until a person or an outlet actually asks.
          ...(race.manager || debates?.length
            ? [
                stripSection(
                  3,
                  T.inbox,
                  ...(race.manager
                    ? [
                        ctx.row(race.manager.name, T.manager),
                        buttonRow(
                          managerAnswer("agree", ctx.controls.debate.accept),
                          managerAnswer("decline", ctx.controls.debate.decline),
                        ),
                      ]
                    : []),
                  ...debates.map((debate) =>
                    debateCard({
                      words: ctx.controls.debate,
                      debate: { ...debate, date: dateWords(debate.date) },
                      // Yes: the sitting goes on the record, and the director stages it.
                      onAccept: async () => {
                        await ctx.post(
                          `/api/campaign/debate/accept?${new URLSearchParams({
                            debateId: debate.id,
                          })}`,
                        );
                        ctx.backToCampaign(filing.id);
                      },
                      // No: the debate is held without the player's answers.
                      onDecline: async () => {
                        await ctx.post(
                          `/api/campaign/debate?${new URLSearchParams({
                            debateId: debate.id,
                            answers: "[]",
                          })}`,
                        );
                        ctx.backToCampaign(filing.id);
                      },
                    }),
                  ),
                ),
              ]
            : []),
          // The team: the people on the campaign's own record, who runs it and who helps.
          ...(team?.staff.length || team?.volunteers.length
            ? [
                stripSection(
                  4,
                  T.team,
                  ...team.staff.map((p) => ctx.row(p.name, T.staff)),
                  ...team.volunteers.map((p) => ctx.row(p.name, T.volunteer)),
                ),
              ]
            : []),
          // The log: each day's acts and what they did, from the campaign's records.
          ...(log?.length || race.calls?.length
            ? [
                stripSection(
                  5,
                  ctx.controls.campaignLog.title,
                  pager({
                    items: [
                      ...(race.calls ?? [])
                        .slice()
                        .reverse()
                        .map((c) => ({
                          label: dateWords(c.date) + " · " + c.name,
                          value: [
                            c.givenMinor
                              ? moneyWords(c.givenMinor)
                              : ctx.controls.campaignContact.declined,
                            c.dialogue?.picks.find((p) => p.at === c.replyAt)
                              ?.text,
                            ...(c.dialogue?.reply?.lines ?? []).map(
                              (l) => l.text,
                            ),
                          ]
                            .filter(Boolean)
                            .join(" · "),
                        })),
                      ...log.map((entry) => ({
                        label: dateWords(entry.date),
                        value: [
                          ctx.controls.campaignLog.acts[entry.act] ?? "",
                          (entry.yes === undefined
                            ? ctx.controls.campaignLog.reached
                            : ctx.controls.campaignLog.asked
                          ).replace("{n}", entry.reached),
                          entry.yes === undefined
                            ? ""
                            : ctx.controls.campaignLog.yes.replace(
                                "{n}",
                                entry.yes,
                              ),
                        ]
                          .filter(Boolean)
                          .join(" \u00b7 "),
                      })),
                    ],
                    render: (entry) => dotRows([entry]),
                    rows: 5,
                    columns: 1,
                    rowHeight: 32,
                    gap: 4,
                    growRows: true,
                    wholeRows: true,
                    className: "campaign-log",
                  }),
                ),
              ]
            : []),
        ],
      ],
    });
    part.tab = campaignPage({
      title: contest?.title ?? "",
      facts: contest?.electionDate
        ? [
            factRow(
              ctx.controls.localRaces.electionDay,
              dateWords(contest.electionDate),
            ),
          ]
        : [],
      raisedLabel: T.raised,
      raised: moneyWords(campaign.raisedMinor),
      board,
    });
    parts.push(part);
  }
  return parts;
}
