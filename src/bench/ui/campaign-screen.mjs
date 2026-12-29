/* global URLSearchParams, window */
// Moved out of src/bench/play.mjs by scripts/screens/split-client.mjs: campaignParts takes the page's context first.
import { officeHeading } from "./find-a-race-screen.mjs";
import { line } from "./text.mjs";
import { makeButton } from "./button.mjs";
import { amountPage, everyonePage } from "./campaign-ask-screen.mjs";
import { phoneWho } from "./phone-who-screen.mjs";
import { dotRows } from "./strips.mjs";
import { campaignRow } from "./campaign-rows.mjs";
import { personCard } from "./person-card.mjs";
import {
  moneyWords,
  dateWords,
  monthName,
  capitalized,
} from "../../english/plain-words.mjs";
import { actButton, actRow, datedRows, dollars } from "./campaign-acts.mjs";
import {
  standsSet,
  standWords,
  whereIStandPage,
} from "./where-i-stand-screen.mjs";
import { giveSpeechPage } from "./give-speech-screen.mjs";
import { pager } from "./pager.mjs";
import { el } from "./dom.mjs";

/** How many faces a row has room for; the rest are one press away. */
const SHOWN = 3;
/** The lines Coming up has room for, election day last. */
const AHEAD = 4;
/** The player's own stands the board lists at once; the rest are on Where I stand. */
const STANDS_ON_BOARD = 3;

export async function campaignParts(ctx) {
  const view = ctx.debateView;
  const replying = new Set();
  const answered = new Set();
  let posting = false;
  const once = (work) => async () => {
    if (posting) return;
    posting = true;
    try {
      return await work();
    } finally {
      posting = false;
    }
  };
  const v = await ctx.api(`/api/campaign?id=${encodeURIComponent(ctx.me.id)}`);
  const parts = [];
  for (const race of v.campaigns) {
    const {
      filing,
      contest,
      campaign,
      pollSample,
      petition,
      outings,
      causes,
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
        const labels = ctx.controls.phoneWho;
        const { people } = await ctx.api(
          `/api/campaign/callees?filingId=${encodeURIComponent(filing.id)}`,
        );
        if (!view.owns(part)) return;
        if (!people.length) return ctx.backToCampaign(filing.id);
        return ctx.openInsidePage({
          title: labels.title,
          back: () => ctx.backToCampaign(filing.id),
          build: async () =>
            phoneWho({
              title: labels.title,
              people,
              today: ctx.today(),
              labels,
              onCall: (personId) =>
                ctx.phoneScene({
                  filingId: filing.id,
                  ask: choice.ask,
                  once: true,
                  dial: (sitting) =>
                    ctx.post(
                      "/api/campaign/day?" +
                        new URLSearchParams({
                          filingId: filing.id,
                          kind: "raise-money",
                          oneCall: "1",
                          callIndex: String(race.calls?.length ?? 0),
                          personId,
                          ask: String(choice.ask.at),
                          ...(sitting === undefined ? {} : { sitting }),
                        }),
                    ),
                }),
            }),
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
      if (outing === "doors" && result.scene && !moment && view.owns(part))
        void ctx.showDoorReceipt?.(filing.id, ctx.campaignResult);
      if (result.scene || moment) ctx.closeSheet();
      if (result.scene) {
        ctx.setBackdrop(result.scene.backdrop);
        ctx.drawHere(result.scene, (p) => ctx.talkTo(p.personId));
      }
      if (moment) await ctx.showStory(moment.recordId);
      if (!result.scene && !moment) return ctx.backToCampaign(filing.id);
    };
    const act = async (kind, extra = {}) => {
      ctx.campaignFrom = filing.id;
      ctx.campaignLines = [];
      const result = await ctx.post(
        `/api/campaign/act?${new URLSearchParams({ filingId: filing.id, kind, ...extra })}`,
      );
      // The candidate paid one amount. Show what moved, not a tally of donor replies.
      if (kind === "contribute") {
        const paid = result.answers[0].givenMinor;
        ctx.campaignResult = `${ctx.controls.campaignActs.contribute}: ${moneyWords(paid)}`;
        return ctx.backToCampaign(filing.id);
      }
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
                  ? `${ctx.controls.campaignActs[kind] ?? ""}: ${result.contacted} · ${pollCost(result.contacted)} · ${Object.entries(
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
      return ctx.backToCampaign(filing.id);
    };
    const T = ctx.controls.campaignBoard;
    const say = (text, facts) =>
      Object.entries(facts).reduce(
        (out, [key, value]) => out.replace(`{${key}}`, String(value)),
        text,
      );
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
      ? `${officeHeading(contest, ctx.controls.localRaces)}, ${dateWords(contest.electionDate, { year: false })}`
      : "";
    const stood = standsSet(race);
    // What the last act from this board did.
    const did =
      ctx.campaignFrom === filing.id
        ? [ctx.campaignResult, ...ctx.campaignLines].filter(Boolean)
        : [];
    const { prices, poll, withMe, comingUp } = race;
    // Keep the requested sample unchanged. Only completed interviews are paid.
    const pollCost = (n) => dollars(n * prices.pollEachMinor);
    const pollLimit = Math.min(
      pollSample,
      Math.floor(
        (prices.cashMinor + (campaign.pollFundMinor ?? 0)) /
          prices.pollEachMinor,
      ),
    );
    const day = (date) => dateWords(date, { year: false });
    const openCard = (personId) => () => {
      ctx.closeSheet();
      ctx.showPerson({ personId });
    };
    const openAll = (title, cards) =>
      makeButton({
        className: "action small",
        textContent: ctx.controls.politics.issueFilter.all,
        onclick: () => everyonePage(ctx, { race, aside, title, cards }),
      });

    // Who is running: the player first, three to a page; after the player's own
    // poll, the number who named each.
    const running = [...causes].sort(
      (x, y) => Number(y.you ?? false) - Number(x.you ?? false),
    );
    const runners = (list) =>
      list.map((who) =>
        personCard(
          {
            face: who.face,
            name: who.name,
            onOpen: who.hasCard ? openCard(who.candidateId) : undefined,
          },
          { layout: "beside", figure: poll?.named[who.candidateId] },
        ),
      );
    const signatures = petition?.needed
      ? (petition.signed >= petition.needed
          ? T.signaturesEnough
          : T.signaturesHeld
        ).replace("{date}", day(petition.due))
      : "";
    const raceNote = poll
      ? [
          el("b", {
            textContent: say(T.myPoll, { month: monthName(poll.date) }),
          }),
          el("span", {
            textContent: [
              say(T.people, { n: poll.contacted }),
              pollCost(poll.contacted),
            ].join(" · "),
          }),
          el("span", { textContent: say(T.notSure, { n: poll.undecided }) }),
        ]
      : signatures
        ? [
            el("b", { textContent: T.signatures }),
            el("span", { textContent: signatures }),
          ]
        : [];

    // Every button says what it costs or has brought in; one that can't be
    // pressed says why in red.
    const choices = new Map((outings ?? []).map((o) => [o.outing, o]));
    const outing = (kind, takes) => {
      const choice = choices.get(kind);
      if (!choice) return null;
      return actButton({
        label: ctx.controls.campaignOutings[kind],
        takes: takes(choice),
        closed: choice.available ? "" : whyWords(choice) || T.notToday,
        testid: `board-${kind}`,
        onclick: once(() => goOut(choice.outing, choice.outletId)),
      });
    };
    const hours = ({ hours: n }) =>
      n === 1
        ? ctx.controls.campaignOutings.hour
        : say(ctx.controls.campaignOutings.hours, { n });
    const counted = (n, words, none) => (n ? say(words, { n }) : none);
    const ask = (kind, n) =>
      actButton({
        label: ctx.controls.campaignActs[kind],
        takes: counted(n, T.saidYes, T.nobodyYet),
        testid: `board-${kind}`,
        onclick: once(() => act(kind)),
      });
    const buy = ({ kind, takes, needMinor, testid, onclick }) =>
      actButton({
        label: ctx.controls.campaignActs[kind],
        takes,
        closed:
          needMinor > prices.cashMinor
            ? say(ctx.controls.campaignUnavailable.eventMoney, {
                price: dollars(needMinor),
                cash: dollars(prices.cashMinor),
              })
            : "",
        testid,
        onclick,
      });
    const amount = (kind, haveMinor, eachMinor) => () =>
      amountPage(ctx, {
        race,
        aside,
        kind,
        haveMinor,
        eachMinor,
        onSpend: (amountMinor) =>
          act(kind, { amountMinor: String(amountMinor) }),
      });
    const speech = actButton({
      label: T.speech,
      takes: T.free,
      closed: stood.length ? "" : ctx.controls.campaignUnavailable.noPlatform,
      testid: "board-speech",
      onclick: () => giveSpeechPage(ctx, { race, venues: v.venues, aside }),
    });
    const meet = [
      outing("doors", (choice) =>
        say(petition?.asksAtDoors ? T.forSignatures : T.forVotes, {
          hours: hours(choice),
        }),
      ),
      outing("event", (choice) => dollars(choice.hallMinor ?? 0)),
      outing("forum", (choice) => dollars(choice.hallMinor ?? 0)),
      speech,
    ].filter(Boolean);
    const asks = [
      outing("calls", () =>
        campaign.raisedMinor
          ? say(T.soFar, { amount: dollars(campaign.raisedMinor) })
          : T.noneYet,
      ),
      outing("party", () =>
        counted(
          (campaign.donorMeetingHostIds ?? []).length,
          T.saidYes,
          T.nobodyYet,
        ),
      ),
      ask("volunteer", campaign.volunteers),
      ask("endorsement", campaign.endorsements),
      outing("interview", () =>
        counted(
          (log ?? []).filter((entry) => entry.act === "interview").length,
          T.saidYes,
          T.noneYet,
        ),
      ),
    ].filter(Boolean);
    const buys = [
      buy({
        kind: "ad",
        takes: dollars(prices.adMinor),
        needMinor: prices.adMinor,
        testid: "board-ad",
        onclick: amount("ad", prices.cashMinor, prices.adMinor),
      }),
      buy({
        kind: "mail",
        takes: dollars(prices.mailerMinor),
        needMinor: prices.mailerMinor,
        testid: "campaign-mail",
        onclick: amount("mail", prices.cashMinor, prices.mailerMinor),
      }),
      buy({
        kind: "poll",
        takes: say(T.pollRate, {
          price: dollars(prices.pollEachMinor),
          n: pollLimit,
        }),
        needMinor: prices.pollEachMinor,
        testid: "board-poll",
        onclick: once(() => act("poll", { sampleSize: String(pollSample) })),
      }),
      // Paid circulators gather the signatures a wider race needs outside the town.
      ...(petition?.outside
        ? [
            buy({
              kind: "circulators",
              takes: dollars(prices.signatureMinor),
              needMinor: prices.signatureMinor,
              testid: "campaign-circulators",
              onclick: amount(
                "circulators",
                prices.cashMinor,
                prices.signatureMinor,
              ),
            }),
          ]
        : []),
      actButton({
        label: ctx.controls.campaignActs.contribute,
        takes: say(T.have, { amount: dollars(prices.ownMinor) }),
        closed: prices.ownMinor ? "" : say(T.have, { amount: dollars(0) }),
        testid: "campaign-contribute",
        onclick: amount("contribute", prices.ownMinor),
      }),
    ];
    const withCards = (people) =>
      people.map((person) =>
        personCard(
          {
            face: person.face,
            name: person.name,
            line: {
              manager: T.manager,
              volunteer: T.volunteer,
              supports: T.supports,
            }[person.as],
            onOpen: openCard(person.personId),
          },
          { layout: "beside" },
        ),
      );
    const change = makeButton({
      className: "action",
      textContent: ctx.controls.whereIStand.change,
      onclick: () => whereIStandPage(ctx, { race, aside }),
    });
    change.dataset.testid = "board-where-i-stand";

    // Ahead, the day first: an offer waiting for an answer, the petition's last
    // day, debates, the next meeting and the votes.
    const small = (textContent, testid, onclick) => {
      const node = makeButton({
        className: "action small",
        textContent,
        onclick,
      });
      if (testid) node.dataset.testid = testid;
      return node;
    };
    const debateAnswer = async (debate, path, params) => {
      if (!view.owns(part) || replying.has(debate)) return;
      if (answered.has(debate)) return ctx.backToCampaign(filing.id);
      replying.add(debate);
      try {
        const receipt = await ctx.post(
          path + "?" + new URLSearchParams({ debateId: debate, ...params }),
        );
        if (receipt?.accepted || receipt?.status === "held")
          answered.add(debate);
        view.refresh();
        if (view.owns(part)) await ctx.backToCampaign(filing.id);
      } finally {
        replying.delete(debate);
      }
    };
    const aheadRow = (row) => {
      if (row.kind === "petition")
        return { date: day(row.date), words: T.signatures };
      if (row.kind === "primary")
        return {
          date: day(row.date),
          words: ctx.controls.calendar.lines.primary,
        };
      if (row.kind === "election")
        return {
          date: day(row.date),
          words: ctx.controls.localRaces.electionDay,
        };
      if (row.kind === "meeting") {
        const { officeId, date, marked } = row.attend;
        return {
          date: day(row.date),
          words: row.line.replace(/\.$/, ""),
          actions: [
            small(
              marked
                ? ctx.controls.calendar.attending
                : ctx.controls.calendar.attend,
              "",
              async () => {
                await ctx.post(
                  `/api/meeting/attend?${new URLSearchParams({ officeId, date, attend: String(!marked) })}`,
                );
                ctx.backToCampaign(filing.id);
              },
            ),
          ],
        };
      }
      const outlet = row.outlet ? capitalized(row.outlet) : "";
      return {
        date: day(row.date),
        words: [outlet, ctx.controls.debate.title].filter(Boolean).join(" · "),
        actions: row.accepted
          ? [el("span", { textContent: ctx.controls.debate.accepted })]
          : [
              small(ctx.controls.debate.accept, "debate-accept", () =>
                debateAnswer(row.id, "/api/campaign/debate/accept", {}),
              ),
              small(ctx.controls.debate.decline, "debate-decline", () =>
                debateAnswer(row.id, "/api/campaign/debate", { answers: "[]" }),
              ),
            ],
      };
    };
    const election = comingUp.find((row) => row.kind === "election");
    const slots =
      AHEAD - Number(Boolean(election)) - Number(Boolean(race.manager));
    const dates = comingUp
      .filter((row) => row.kind !== "election")
      .filter(
        (row, index) =>
          index < slots || (row.kind === "debate" && !row.accepted),
      );
    const ahead = [
      ...(race.manager
        ? [
            {
              date: day(race.manager.date),
              words: [race.manager.name, T.manager].join(", "),
              actions: [
                managerAnswer("agree", ctx.controls.debate.accept),
                managerAnswer("decline", ctx.controls.debate.decline),
              ],
            },
          ]
        : []),
      ...dates.map(aheadRow),
    ];
    if (election) ahead.push(aheadRow(election));
    const log_ = log?.length || race.calls?.length;
    const mate = runningMate ? ctx.ticketSection(filing, runningMate) : null;

    part.tab = el(
      "div",
      { className: "campaign-board" },
      campaignRow(
        contest?.title ?? "",
        contest?.electionDate ? day(contest.electionDate) : "",
        el(
          "div",
          { className: "campaign-runners" },
          ...runners(running.slice(0, SHOWN)),
          ...(running.length > SHOWN
            ? [openAll(contest?.title ?? "", () => runners(running))]
            : []),
          ...(raceNote.length
            ? [el("div", { className: "campaign-note-block" }, ...raceNote)]
            : []),
        ),
      ),
      campaignRow(T.groupMeet, "", actRow(...meet)),
      campaignRow(T.groupAsk, "", actRow(...asks)),
      campaignRow(
        T.groupBuy,
        say(T.left, { amount: dollars(prices.cashMinor) }),
        actRow(...buys),
      ),
      ...(withMe.length || mate
        ? [
            campaignRow(
              T.groupWith,
              "",
              el(
                "div",
                { className: "campaign-runners" },
                ...withCards(withMe.slice(0, SHOWN)),
                ...(withMe.length > SHOWN
                  ? [openAll(T.groupWith, () => withCards(withMe))]
                  : []),
                ...(mate ? [mate] : []),
              ),
            ),
          ]
        : []),
      campaignRow(
        ctx.controls.whereIStand.title,
        "",
        el(
          "div",
          { className: "campaign-stands" },
          line(
            stood.length
              ? [
                  ...stood
                    .slice(0, STANDS_ON_BOARD)
                    .map(({ stand, position }) =>
                      standWords(ctx, stand, position),
                    ),
                  ...(stood.length > STANDS_ON_BOARD
                    ? [
                        ctx.controls.whereIStand.more.replace(
                          "{n}",
                          String(stood.length - STANDS_ON_BOARD),
                        ),
                      ]
                    : []),
                ].join(" · ")
              : ctx.controls.whereIStand.none,
          ),
          change,
        ),
      ),
      campaignRow(
        ctx.controls.calendar.upcoming,
        "",
        el("div", { className: "campaign-coming" }, datedRows(ahead)),
        el(
          "div",
          { className: "campaign-did" },
          el("h4", { textContent: ctx.controls.campaignLog.title }),
          // What the last act from this page did.
          ...(did.length ? [line(did.join(" · "))] : []),
          ...(log_
            ? [
                pager({
                  items: [
                    ...(race.calls ?? [])
                      .slice()
                      .reverse()
                      .map((c) => ({
                        date: c.date,
                        label: day(c.date) + " · " + c.name,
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
                    ...(log ?? []).map((entry) => ({
                      date: entry.date,
                      label: day(entry.date),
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
                  ].sort((a, b) => b.date.localeCompare(a.date)),
                  render: (entry) => dotRows([entry]),
                  // A short window has room for one row fewer.
                  rows: window.matchMedia("(max-height: 760px)").matches
                    ? 2
                    : 3,
                  columns: 1,
                  rowHeight: 32,
                  gap: 4,
                  growRows: true,
                  wholeRows: true,
                  className: "campaign-log",
                }),
              ]
            : []),
        ),
      ),
    );
    parts.push(part);
  }
  return parts;
}
