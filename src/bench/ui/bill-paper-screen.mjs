/* global URLSearchParams */
// Moved out of src/bench/play.mjs by scripts/screens/split-client.mjs: openBillPaper takes the page's context first.
import { face } from "./face.mjs";
import { el } from "./dom.mjs";
import { line } from "./text.mjs";
import { stripSection } from "./strips.mjs";
import { makeButton } from "./button.mjs";
import { billStageSections } from "./bill-stage.mjs";
import { billPaper } from "./bill-paper.mjs";
import { billFigures } from "./bill-figures.mjs";
import { dateWords, moneyWords } from "../../english/plain-words.mjs";
import { devModeOn } from "./dev-setting.mjs";
import { devBillCard } from "./dev-bill-card.mjs";
import { devTraceVote } from "./dev-trace-vote.mjs";

export async function openBillPaper(ctx, billId, show, back, backLabel) {
  // Only the newest draw of a page is shown. Two acts close together (a vote,
  // then calling the question) each redraw the page; the earlier redraw can
  // finish its reads last, and must not put its older page over the newer one.
  const mine = (show.draws = (show.draws ?? 0) + 1);
  const paper = await ctx.api(`/api/bill?billId=${encodeURIComponent(billId)}`);
  const stage = await ctx.api(
    `/api/bill/stage?billId=${encodeURIComponent(billId)}`,
  );
  const view = await ctx.api(
    `/api/bill/page?billId=${encodeURIComponent(billId)}`,
  );
  const words = ctx.controls.bill ?? {};
  const pageWords = ctx.controls.billPage ?? {};
  // A bill that has become law is read as law: what it did, with the amount before beside the one in
  // force now, not "what it would do" and "in force today".
  const law = ["signed", "enacted", "overridden"].includes(stage.status);
  // The bill's number and its body's name over the room that body works in (the government
  // screen's own room picture for that body); none when the body has no picture.
  const portraits = new Map();
  const band = await ctx
    .api(
      `/api/government/bodies?${new URLSearchParams({
        id: ctx.me.id,
        level:
          view.level === "state" || view.level === "federal"
            ? view.level
            : "local",
        state:
          /^office:(US-[A-Z]{2}):/.exec(paper.bodyOfficeId ?? "")?.[1] ?? "",
      })}`,
    )
    .then((bodies) => {
      const rows = [...bodies.legislative, ...bodies.executive];
      for (const row of rows)
        for (const m of row.members ?? [])
          if (m.cardId && m.face) portraits.set(m.cardId, m.face);
      // A federal bill names its chamber by kind ("federal:us-house"); the list names the
      // viewer's own state's seats of it ("office:US-WA:us-house", or the delegate's).
      const kind = /^federal:(.+)$/.exec(paper.bodyOfficeId ?? "")?.[1];
      const body =
        rows.find((row) => row.officeId === paper.bodyOfficeId) ??
        (kind &&
          (rows.find((row) => row.level === "federal" && row.kind === kind) ??
            rows.find(
              (row) => row.level === "federal" && row.kind.startsWith(kind),
            )));
      return body?.picture
        ? { picture: body.picture, title: `${paper.spoken} · ${body.name}` }
        : null;
    })
    .catch(() => null);
  const floor = ctx.controls.floor ?? {};
  const paid = view.highwayReceipts;
  const receipts = paid
    ? [
        stripSection(
          2,
          ctx.controls.politics.paidOut + " · " + moneyWords(paid.amountMinor),
          line(
            paid.from === paid.through
              ? dateWords(paid.from)
              : dateWords(paid.from) + " – " + dateWords(paid.through),
          ),
          ...paid.recipients.map(({ name, amountMinor }) =>
            line(name + " · " + moneyWords(amountMinor)),
          ),
        ),
      ]
    : [];
  // A bill opened inside the meeting or the desk returns to it; a menu has no Back
  // (owner, Oct 29: "continue and back needs to be removed from every single menu"):
  // a menu's bill closes with the menu's tabs and close control.
  const backButton = backLabel
    ? makeButton({ className: "action", textContent: backLabel })
    : null;
  backButton?.addEventListener("click", back);
  // Where the bill is: the committee's record, what members told you, the floor and
  // the override, each member by name (ui/bill-stage.mjs). They stand in the
  // bill's own board, under Where it is.
  const stageNodes = billStageSections(
    stage,
    ctx.controls.billStage ?? {},
    (person) => ctx.showPerson({ personId: person.personId }),
    async (how) => {
      await ctx.api(
        `/api/bill/vote?${new URLSearchParams({ billId, vote: how })}`,
        "POST",
      );
      await openBillPaper(ctx, billId, show, back, backLabel);
    },
    {
      onMove: async (index, direction) => {
        await ctx.api(
          `/api/bill/amend?${new URLSearchParams({ billId, index, direction })}`,
          "POST",
        );
        await openBillPaper(ctx, billId, show, back, backLabel);
      },
      onCall: async (item) => {
        await ctx.api(
          `/api/bill/amendment-vote?${new URLSearchParams({ amendmentId: item.id })}`,
          "POST",
        );
        await openBillPaper(ctx, billId, show, back, backLabel);
      },
      estimate: (item) =>
        [
          item.estimateAfter.workersRaised > 0
            ? `${item.estimateAfter.workersRaised} ${words.workers ?? ""}`
            : null,
          item.estimateAfter.annualPayMinor > 0
            ? moneyWords(item.estimateAfter.annualPayMinor)
            : null,
        ]
          .filter(Boolean)
          .join(" · "),
    },
    {
      onDecide: async (how) => {
        await ctx.api(
          `/api/desk?${new URLSearchParams({ billId, how })}`,
          "POST",
        );
        await openBillPaper(ctx, billId, show, back, backLabel);
      },
    },
    {
      onAsk: (index) =>
        ctx.api(`/api/bill/redraft?${new URLSearchParams({ billId, index })}`),
      onKeep: async (index) => {
        await ctx.api(
          `/api/bill/redraft?${new URLSearchParams({ billId, index })}`,
          "POST",
        );
        await openBillPaper(ctx, billId, show, back, backLabel);
      },
      estimate: (redraft) =>
        [
          redraft.estimateAfter.workersRaised > 0
            ? `${redraft.estimateAfter.workersRaised} ${ctx.controls.bill?.workers ?? ""}`
            : null,
          redraft.estimateAfter.annualPayMinor > 0
            ? moneyWords(redraft.estimateAfter.annualPayMinor)
            : null,
        ]
          .filter(Boolean)
          .join(" · "),
    },
    {
      onVote: async (how) => {
        await ctx.api(
          `/api/bill/override?${new URLSearchParams({ billId, vote: how })}`,
          "POST",
        );
        await openBillPaper(ctx, billId, show, back, backLabel);
      },
      onCall: async () => {
        await ctx.api(
          `/api/bill/override-call?${new URLSearchParams({ billId })}`,
          "POST",
        );
        await openBillPaper(ctx, billId, show, back, backLabel);
      },
    },
  );
  if (show.draws !== mine) return;
  const billSteps = () => {
    const committee = view.where.committee
      ? ctx.keyWords(view.where.committee)
      : null;
    const steps = [
      view.where.filedOn && {
        name: pageWords.filedOn,
        details: [dateWords(view.where.filedOn), view.where.filedBy?.name],
      },
      committee && {
        name: committee,
        details: [
          view.where.reachedChamberOn && dateWords(view.where.reachedChamberOn),
        ],
      },
      ...[...stage.floor, ...stage.override].map((entry) => ({
        name: entry.chamberTitle,
        details: [entry.result],
      })),
      !stage.floor.length && {
        name: view.where.bodyTitle,
        details: [
          paper.floorDate &&
            `${floor.takenUp ?? ""} ${dateWords(paper.floorDate)}`,
        ],
      },
      paper.decision && {
        name: floor.status?.[paper.decision.status] ?? "",
        details: [
          paper.decision.decidedOn && dateWords(paper.decision.decidedOn),
        ],
      },
    ].filter((step) => step && step.name);
    return steps.map((step, at) => ({
      name: step.name,
      details: step.details.filter(Boolean),
      now: at === steps.length - 1 && !paper.decision,
    }));
  };
  show(
    ...(backButton ? [backButton] : []),
    billPaper({
      spoken: paper.spoken,
      title: paper.title,
      sponsor: `${words.sponsor ?? ""} ${paper.sponsor}`,
      sectionsLabel: words.sections ?? "",
      whereLabel: pageWords.status ?? "",
      billLabel: words.bill ?? "",
      voteLabel: words.vote ?? "",
      band,
      stage: [...receipts, ...stageNodes],
      people: (view.yourMembers ?? []).map((m) => {
        const f = portraits.get(m.memberId),
          w = ctx.controls.billStage;
        const v = m.vote
          ? w[m.vote]
          : { for: w.toldFor, against: w.toldAgainst, open: w.toldOpen }[
              m.told
            ];
        return el(
          "div",
          { className: "bill-member" },
          ...(f ? [face(f)] : []),
          el(
            "div",
            {},
            el("b", { textContent: m.name }),
            el("small", {
              textContent: [m.title, v].filter(Boolean).join(" · "),
            }),
          ),
        );
      }),
      peopleLabel: pageWords.yourMembers,
      estimateLabel: (law ? words.estimateDone : words.estimate) ?? "",
      // The budget lines the bill sets, this year beside last year's.
      extra: billFigures({
        view,
        textOf: (index) => paper.sections[index]?.text ?? paper.title,
        money: ctx.roundedMoney,
        percent: (value) =>
          new Intl.NumberFormat("en-US", {
            style: "percent",
            maximumFractionDigits: 1,
          }).format(value / 100),
        words,
      }),
      // Who has it, step by step: filing, the committee, the floor and the decision,
      // from the page view's records.
      where: { steps: billSteps() },
      views: { clean: pageWords.clean, compare: pageWords.compare },
      amendsLabel: words.amends ?? "",
      // A phase-in's later steps: what stands until the step takes effect.
      untilLabel: words.untilThen ?? "",
      // Each chamber's result as the English engine words it, from the stage view, then the floor's
      // vote by party and those who cast none, from the page view.
      votes: [...stage.floor, ...stage.override].map((entry) => {
        const round = stage.override.includes(entry) ? "override" : "floor";
        const tally = view.tallies.find(
          (t) => t.stage === round && t.chamber === entry.chamber,
        );
        return {
          big: entry.result,
          text: entry.chamberTitle,
          rows: [
            ...(tally?.byParty ?? []).map((row) => ({
              label: row.party ? ctx.keyWords(row.party) : pageWords.noParty,
              value: `${row.yes} ${pageWords.to} ${row.no}`,
            })),
            ...(tally?.notVoting
              ? [{ label: pageWords.notVoting, value: String(tally.notVoting) }]
              : []),
          ],
          // The player's own members in this chamber and the vote each cast
          // (the page view's yourMembers): a name, then the vote.
          members: (() => {
            const votes = new Map(
              [...entry.yes, ...entry.no, ...entry.other].map((cast) => [
                cast.memberId,
                cast.vote,
              ]),
            );
            const mine = (view.yourMembers ?? [])
              .filter(
                (m) => m.chamber === entry.chamber && votes.has(m.memberId),
              )
              .map((m) => ({ ...m, vote: votes.get(m.memberId) }));
            return {
              label: mine.length > 1 ? pageWords.yourMembers : pageWords.yours,
              rows: mine.map((m) => ({
                label: m.name,
                value: ctx.controls.billStage?.[m.vote] ?? "",
              })),
            };
          })(),
        };
      }),
      blank: ctx.billEstimate(paper, { estimate: {} }, law),
      sections: paper.sections.map((section) => ({
        text: section.text ?? paper.title,
        estimate: ctx.billEstimate(paper, section, law),
        inserted: view.sections[section.index]?.inserted ?? null,
        struck: view.sections[section.index]?.struck ?? null,
        amends: view.sections[section.index]?.amends?.citation ?? null,
      })),
      lines: [paper.authorityWarning, paper.effective],
    }),
    // Dev mode: where to introduce it, how each member votes, the margin, then act (fr-dev-bill).
    ...(devModeOn()
      ? [
          await devBillCard({
            paper,
            labels: ctx.controls.devBill,
            traceLabel: ctx.controls.devTrace.trace,
            onTrace: async () => {
              const drawTrace = async (chosen) => {
                const traced = await ctx.api(
                  `/api/bill/stage?billId=${encodeURIComponent(billId)}`,
                );
                show(
                  backButton,
                  devTraceVote({
                    stage: traced,
                    paper,
                    labels: ctx.controls.devTrace,
                    words: ctx.controls.billStage,
                    floor: ctx.controls.floor,
                    chosen,
                    onPick: drawTrace,
                  }),
                );
              };
              await drawTrace(null);
            },
            onDone: () => openBillPaper(ctx, billId, show, back, backLabel),
          }),
        ].filter(Boolean)
      : []),
  );
}
