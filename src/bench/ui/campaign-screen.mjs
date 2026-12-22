/* global URLSearchParams */
// Moved out of src/bench/play.mjs by scripts/screens/split-client.mjs: campaignParts takes the page's context first.
import { select, numberBox } from "./fields.mjs";
import { travelScreen } from "./travel-screen.mjs";
import { giveReason } from "./hover-reason.mjs";
import { line } from "./text.mjs";
import { makeButton, buttonRow } from "./button.mjs";
import {
  stripBoard,
  stripSection,
  dotRows,
  introText,
  nameLink,
  deskBill,
} from "./strips.mjs";
import { moneyWords, dateWords } from "../../english/plain-words.mjs";
import { speechCard, debateCard, platformCard } from "./campaign-acts.mjs";
import { pager } from "./pager.mjs";
import { factRow } from "./list-row.mjs";
import { campaignPage } from "./campaign-head.mjs";

/**
 * A sentence with each candidate's name in it opening their card (owner, Dec 1, P40: "it won't let
 * me click his name"). A candidate said again by first name opens the card too, unless two share it.
 */
export function namesOpening(text, candidates, open) {
  candidates = candidates.filter((c) => !c.you);
  const firsts = candidates.map((c) => c.name.split(" ")[0]);
  const found = new Map();
  for (const [at, c] of candidates.entries()) {
    found.set(c.name, c.candidateId);
    if (firsts.filter((f) => f === firsts[at]).length === 1)
      found.set(firsts[at], c.candidateId);
  }
  const names = [...found.keys()].sort((a, b) => b.length - a.length);
  if (!names.length) return [text];
  // Whole words only: a short first name never links the start of "Board".
  const pattern = new RegExp(
    `(?<![\\p{L}])(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}])`,
    "u",
  );
  return text
    .split(pattern)
    .map((part) =>
      found.has(part) ? nameLink(part, () => open(found.get(part))) : part,
    );
}

export async function campaignParts(ctx, keep = null) {
  const v = await ctx.api(`/api/campaign?id=${encodeURIComponent(ctx.me.id)}`);
  const parts = [];
  for (const {
    filing,
    contest,
    campaign,
    stands,
    pollSample,
    pollPrice,
    petition,
    outings,
    standing,
    causes,
    debates,
    team,
    log,
    pictures,
    runningMate,
    ownCashMinor,
  } of v.campaigns) {
    const goOut = async (outing, outletId) => {
      const kindOf = {
        doors: "canvass",
        calls: "raise-money",
        event: "event",
        forum: "forum",
        interview: "interview",
        party: "donor-meeting",
      };
      const result = await ctx.post(
        `/api/campaign/day?${new URLSearchParams({ filingId: filing.id, kind: kindOf[outing], ...(outletId ? { outletId } : {}) })}`,
      );
      // The outing's hours moved the clock: the card shows the new time.
      if (result.packet) ctx.renderPacket(result.packet);
      ctx.campaignLines = (result.calls ?? []).map((call) => call.line);
      // An evening of calls is a scene (owner: every campaign act is a scene):
      // the player at the phones, one call per Continue, each person heard by
      // name with what they gave or why not, then the night's total.
      if (outing === "calls" && result.callsLine) {
        ctx.campaignResult = result.callsLine;
        ctx.playAsks({
          asked: result.calls ?? [],
          summary: result.callsLine,
          scene: result.scene,
        });
        return;
      }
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
        result.raisedMinor ? moneyWords(result.raisedMinor) : "",
      ]
        .filter(Boolean)
        .join(" · ");
      // An outlet that said no says why, in the words the trail already has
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
      // A donor meeting is seen in the host's home, told by what the room gave.
      if (outing === "party" && result.callsLine)
        ctx.campaignResult = result.callsLine;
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
      if (!result.scene && !moment)
        ctx.reopenTrail(filing.id, ctx.controls.campaignOutings[outing]);
    };
    const act = async (kind, extra = {}) => {
      ctx.campaignLines = [];
      const result = await ctx.post(
        `/api/campaign/act?${new URLSearchParams({ filingId: filing.id, kind, ...extra })}`,
      );
      const ownIn = result.answers?.[0]?.givenMinor ?? 0;
      ctx.campaignResult =
        kind === "contribute"
          ? ownIn
            ? ctx.controls.campaignContribute.went.replace(
                "{amount}",
                moneyWords(ownIn),
              )
            : ctx.controls.campaignContribute.nothing
          : typeof result.line === "string" &&
              result.setAsideMinor !== undefined
            ? result.line
            : result.volunteers !== undefined
              ? ctx.volunteerCount(result.volunteers)
              : result.endorsements !== undefined
                ? ctx.endorsementCount(result.endorsements)
                : result.contacted !== undefined
                  ? `${ctx.controls.campaignActs[kind] ?? ""}: ${result.contacted} · ${Object.entries(
                      result.answers,
                    )
                      .map(([k, n]) => `${ctx.plain(k) ?? ""} ${n}`)
                      .join(" · ")}`
                  : result.reached !== undefined
                    ? `${ctx.controls.campaignActs[kind] ?? ""}: ${result.reached} · +${result.warmer} · −${result.cooler}`
                    : `${ctx.controls.campaignActs[kind] ?? ""}: ${result.answers.filter((a) => a.yes || a.givenMinor > 0).length} / ${result.answers.length}${result.answers.some((a) => a.givenMinor) ? ` · ${moneyWords(result.answers.reduce((t, a) => t + (a.givenMinor ?? 0), 0))}` : ""}`;
      // A volunteer shift is a scene: each person asked is the next Continue.
      if (kind === "ad" && result.scene) {
        ctx.playAsks({ asked: [], summary: result.line, scene: result.scene });
        return;
      }
      if (
        (kind === "volunteer" || kind === "endorsement") &&
        result.answers?.length
      ) {
        ctx.playAsks({
          asked: result.answers,
          summary: ctx.campaignResult,
          scene: result.scene,
          said: result.answers.map((a) => a.said).filter(Boolean),
        });
        return;
      }
      // A speech is seen where it was given, with the people it reached.
      if (result.scene) {
        ctx.closeSheet();
        ctx.setBackdrop(result.scene.backdrop);
        ctx.drawHere(result.scene);
        return;
      }
      ctx.reopenTrail(
        filing.id,
        kind === "contribute"
          ? ctx.controls.campaignContribute.give
          : ctx.controls.campaignActs[kind],
      );
    };
    const venue = select({
      options: (v.venues ?? []).map((place) => ({
        value: place,
        label: ctx.controls.venues?.[place] ?? "",
      })),
    });
    const button = (label, kind, extra) => {
      const b = makeButton({ textContent: label });
      b.addEventListener("click", () =>
        act(kind, typeof extra === "function" ? extra() : extra),
      );
      return b;
    };
    // The acts are scenes you go to: each is a place on the trail (the mock's pl-trail), its
    // hours and why it is out of reach, and Go. Money, the speech and debates open their own
    // controls beside the list.
    const T = ctx.controls.campaignBoard;
    const go = (onClick) => ({ label: T.go, onClick });
    // Why an outing is out of reach today, in the words the trail already has.
    const whyWords = (choice) =>
      choice.why
        ? (ctx.controls.campaignUnavailable[choice.why.key] ?? "")
            .replace("{price}", moneyWords(choice.why.priceMinor ?? 0))
            .replace("{cash}", moneyWords(choice.why.cashMinor ?? 0))
        : "";
    const entries = [
      ...(outings ?? []).map((choice) => {
        const why = whyWords(choice);
        return {
          group: T.groupOut,
          title: ctx.controls.campaignOutings[choice.outing],
          picture: choice.picture,
          load: async () => ({
            facts: [
              {
                label: T.howLong,
                value: `${choice.hours} ${ctx.controls.campaignOutings.hours}`,
              },
              // What the hall costs, before the event or forum is booked.
              ...(choice.hallMinor !== undefined
                ? [{ label: T.hall, value: moneyWords(choice.hallMinor) }]
                : []),
              // What the doors ask for now: signatures while the petition is
              // short of its target, votes after it and in a race with none.
              ...(choice.outing === "doors"
                ? [
                    {
                      label: T.asking,
                      value: petition?.asksAtDoors
                        ? T.askingSignatures
                        : T.askingVotes,
                    },
                  ]
                : []),
            ],
            does: why
              ? [why]
              : choice.outing === "doors" && petition?.gatherTarget
                ? [
                    petition.asksAtDoors
                      ? T.askingWhySignatures
                      : T.askingWhyVotes,
                  ]
                : [],
          }),
          ...(choice.available
            ? { go: go(() => goOut(choice.outing, choice.outletId)) }
            : {}),
        };
      }),
      ...[
        ["volunteer", undefined],
        ["endorsement", undefined],
        ["ad", { amountMinor: "5000" }],
        ["poll", { sampleSize: String(pollSample) }],
      ].map(([kind, extra]) => ({
        group: T.groupAsk,
        title: ctx.controls.campaignActs[kind],
        picture: pictures?.[kind],
        // A poll's price is said where it is bought, not among where the race stands.
        load: async () =>
          kind === "poll" && pollPrice ? { nodes: [line(pollPrice)] } : {},
        // stopgapId: SG-PLAY-campaign-acts-buttons
        go: go(() => act(kind, extra)),
      })),
      {
        group: T.groupMoney,
        title: ctx.controls.campaignActs.mail,
        picture: pictures?.mail,
        load: async () => {
          const dollarsOut = numberBox({
            value: 50,
            min: 0,
            step: 1,
            label: ctx.controls.campaignContribute.dollars,
          });
          const send = button(ctx.controls.campaignActs.mail, "mail", () => ({
            amountMinor: String(Math.round(Number(dollarsOut.value) * 100)),
          }));
          send.dataset.testid = "campaign-mail";
          return { nodes: [buttonRow(dollarsOut, send)] };
        },
      },
      // Paid circulators gather the signatures a county, district or
      // statewide race needs outside the town while its petition circulates.
      ...(petition?.outside
        ? [
            {
              group: T.groupMoney,
              title: ctx.controls.campaignActs.circulators,
              picture: pictures?.circulators,
              load: async () => {
                const dollarsOut = numberBox({
                  value: 500,
                  min: 0,
                  step: 1,
                  label: ctx.controls.campaignContribute.dollars,
                });
                const hire = button(
                  ctx.controls.campaignActs.circulators,
                  "circulators",
                  () => ({
                    amountMinor: String(
                      Math.round(Number(dollarsOut.value) * 100),
                    ),
                  }),
                );
                hire.dataset.testid = "campaign-circulators";
                return { nodes: [buttonRow(dollarsOut, hire)] };
              },
            },
          ]
        : []),
      {
        group: T.groupMoney,
        title: ctx.controls.campaignContribute.give,
        picture: pictures?.contribute,
        // What the player holds is what can go in; with nothing, the tile says so in place of the box.
        load: async () => {
          const facts = [
            {
              label: ctx.controls.campaignContribute.have,
              value: moneyWords(ownCashMinor),
            },
          ];
          const mostIn = Math.floor(ownCashMinor / 100);
          if (mostIn < 1)
            return {
              facts,
              nodes: [line(ctx.controls.campaignContribute.nothing)],
            };
          const dollarsIn = numberBox({
            value: 0,
            min: 0,
            max: mostIn,
            step: 1,
            label: ctx.controls.campaignContribute.dollars,
          });
          const give = makeButton({
            textContent: ctx.controls.campaignContribute.give,
          });
          give.addEventListener("click", () =>
            act("contribute", {
              amountMinor: String(Math.round(Number(dollarsIn.value) * 100)),
            }),
          );
          const ready = () => {
            give.disabled = !(Number(dollarsIn.value) >= 1);
            giveReason(
              give,
              give.disabled ? ctx.controls.campaignContribute.amount : "",
            );
          };
          dollarsIn.addEventListener("input", ready);
          ready();
          return { facts, nodes: [buttonRow(dollarsIn, give)] };
        },
      },
      {
        group: T.groupSpeak,
        title: T.speech,
        picture: pictures?.speech,
        load: async () => ({
          nodes: [
            speechCard({
              words: ctx.controls.speech,
              state: ctx.speechState,
              venue,
              onBegin: async () => {
                ctx.speechState = await ctx.post("/api/campaign/speech/begin");
                ctx.reopenTrail(filing.id, T.speech);
              },
              onPick: async (choice) => {
                ctx.speechState = await ctx.post(
                  `/api/campaign/speech/pick?${new URLSearchParams({ key: choice.key })}`,
                );
                ctx.reopenTrail(filing.id, T.speech);
              },
              onGive: async () => {
                const result = await ctx.post(
                  `/api/campaign/speech/give?${new URLSearchParams({ filingId: filing.id, venue: venue.value })}`,
                );
                ctx.speechState = null;
                ctx.campaignResult = `${result.reached} · +${result.warmer} · −${result.cooler} · ${result.retold} ${ctx.controls.speech.retold}`;
                // A speech is seen where it was given, with the people it reached.
                ctx.closeSheet();
                ctx.setBackdrop(result.scene.backdrop);
                ctx.drawHere(result.scene);
              },
            }),
          ],
        }),
      },
      // The player's own platform (owner, Dec 1): each question the seat takes up, for or
      // against, set here and nowhere else; pressing the side already taken takes it off.
      {
        group: T.groupSpeak,
        title: T.platform,
        picture: pictures?.speech,
        load: async () => ({
          nodes: [platformCard({ ctx, filing, campaign, stands })],
        }),
      },
      // A debate the outlet invited the candidates to: one position (or a pass) on each question it asks.
      ...(debates ?? []).map((debate) => ({
        group: T.groupSpeak,
        title: ctx.controls.debate.title ?? T.debate,
        picture: pictures?.debate,
        load: async () => ({
          nodes: [
            debateCard({
              words: ctx.controls.debate,
              // The day in words ("October 20, 2026"), never the record's digits.
              debate: { ...debate, date: dateWords(debate.date) },
              // Yes: the sitting goes on the record, and the director stages it.
              onAccept: async () => {
                await ctx.post(
                  `/api/campaign/debate/accept?${new URLSearchParams({
                    debateId: debate.id,
                  })}`,
                );
                ctx.reopenTrail(
                  filing.id,
                  ctx.controls.debate.title ?? T.debate,
                );
              },
              // No: the debate is held without the player's answers.
              onDecline: async () => {
                await ctx.post(
                  `/api/campaign/debate?${new URLSearchParams({
                    debateId: debate.id,
                    answers: "[]",
                  })}`,
                );
                ctx.reopenTrail(
                  filing.id,
                  ctx.controls.debate.title ?? T.debate,
                );
              },
            }),
          ],
        }),
      })),
    ];
    const trail = [
      ...travelScreen({
        entries,
        // The act that was open stays open after a step of its own (a speech's opener, a point).
        selectedTitle: keep?.filingId === filing.id ? keep.title : undefined,
        // The only list under a trail tile is why the act is out of reach today.
        labels: { peopleOfInterest: "", whatICanDo: T.notToday },
      }),
      ...(ctx.campaignResult ? [line(ctx.campaignResult)] : []),
      ...ctx.campaignLines.map((text) => line(text)),
    ];
    // The campaign board (the mock's pl-campaign): where the race stands in sentences the
    // English engine wrote, the money, and the way out onto the trail.
    // Its card in Travel shows the street the trail starts on, as each act's tile shows its place.
    const part = { filing, contest, trail, picture: pictures?.doors };
    const labelsC = ctx.controls.campaignBoard ?? {};
    // One click per act (owner, Dec 1, P47 and P51: "I shouldn't have to click that every time"):
    // each outing and each ask is a button on the board itself, doing what its tile's Go does. An
    // outing that is out of reach today stays on the board, disabled, and says why on hover. What
    // needs a form (money in, mail, circulators) and the speech and debates stay under the one
    // "More" button, which opens the trail's tiles.
    const more = makeButton({ textContent: labelsC.trail });
    more.addEventListener("click", () => ctx.trailView(part));
    const outButtons = (outings ?? []).map((choice) => {
      const b = makeButton({
        textContent: ctx.controls.campaignOutings[choice.outing],
        disabled: !choice.available,
        reason: choice.available ? "" : whyWords(choice) || labelsC.notToday,
      });
      b.dataset.testid = `board-${choice.outing}`;
      if (choice.available)
        b.addEventListener("click", () =>
          goOut(choice.outing, choice.outletId),
        );
      return b;
    });
    const askButtons = ["volunteer", "endorsement", "ad", "poll"].map(
      (kind) => {
        const b = makeButton({ textContent: ctx.controls.campaignActs[kind] });
        b.dataset.testid = `board-${kind}`;
        b.addEventListener("click", () =>
          act(
            kind,
            kind === "ad"
              ? { amountMinor: "5000" }
              : kind === "poll"
                ? { sampleSize: String(pollSample) }
                : {},
          ),
        );
        return b;
      },
    );
    // The race across the top (the 2026-11-04 campaign board mock): its office, the day it is
    // decided and the money raised, so the board says which race it is before anything else.
    const board = stripBoard({
      className: "campaign-board",
      columns: [
        [
          stripSection(
            1,
            ctx.controls.raceStanding.title,
            ...(standing ?? []).map((text) =>
              introText(
                ...namesOpening(text, causes ?? [], (personId) => {
                  ctx.closeSheet();
                  ctx.showPerson({ personId });
                }),
              ),
            ),
          ),
          ...(runningMate ? [ctx.ticketSection(filing, runningMate)] : []),
        ],
        [
          ...(outButtons.length
            ? [stripSection(1, labelsC.groupOut, buttonRow(...outButtons))]
            : []),
          stripSection(2, labelsC.groupAsk, buttonRow(...askButtons)),
          stripSection(
            2,
            labelsC.money,
            dotRows([
              // Raised stands in the header strip, large.
              { label: labelsC.spent, value: moneyWords(campaign.spentMinor) },
              { label: labelsC.volunteers, value: String(campaign.volunteers) },
              { label: labelsC.doors, value: String(campaign.doors) },
              // The petition record: the signatures held against those the
              // law asks, and the day they are due (owner, Nov 14: the tab keeps
              // the running total). A race that asks no signatures shows none.
              ...(petition?.needed
                ? [
                    {
                      label: labelsC.signatures,
                      value: (petition.signed >= petition.needed
                        ? labelsC.signaturesEnough
                        : labelsC.signaturesHeld
                      ).replace("{date}", dateWords(petition.due)),
                    },
                  ]
                : []),
              ...(campaign.endorsements
                ? [
                    {
                      label: labelsC.endorsements,
                      value: String(campaign.endorsements),
                    },
                  ]
                : []),
            ]),
          ),
        ],
        [
          // The inbox: only requests a record holds (a debate the outlet invited you to), each
          // opening where it is answered; no heading when there is none.
          ...(debates?.length
            ? [
                stripSection(
                  3,
                  labelsC.inbox,
                  ...debates.map((debate) => {
                    const open = makeButton({ textContent: labelsC.inboxOpen });
                    open.addEventListener("click", () => ctx.trailView(part));
                    return deskBill(
                      line(ctx.controls.debate?.title ?? labelsC.debate),
                      line(dateWords(debate.date)),
                      buttonRow(open),
                    );
                  }),
                ),
              ]
            : []),
          // The team: the people on the campaign's own record, who runs it and who helps.
          ...(team?.staff.length || team?.volunteers.length
            ? [
                stripSection(
                  4,
                  labelsC.team,
                  ...team.staff.map((p) => ctx.row(p.name, labelsC.staff)),
                  ...team.volunteers.map((p) =>
                    ctx.row(p.name, labelsC.volunteer),
                  ),
                ),
              ]
            : []),
          // The log: each day's acts and what they did, from the campaign's records.
          ...(log?.length
            ? [
                stripSection(
                  5,
                  ctx.controls.campaignLog.title,
                  pager({
                    items: log.map((entry) => ({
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
                        entry.warmer
                          ? ctx.controls.campaignLog.warmer.replace(
                              "{n}",
                              entry.warmer,
                            )
                          : "",
                        entry.cooler
                          ? ctx.controls.campaignLog.cooler.replace(
                              "{n}",
                              entry.cooler,
                            )
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" \u00b7 "),
                    })),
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
          buttonRow(more),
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
      raisedLabel: labelsC.raised,
      raised: moneyWords(campaign.raisedMinor),
      board,
    });
    parts.push(part);
  }
  return parts;
}
