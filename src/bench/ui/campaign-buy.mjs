/* global URLSearchParams */
import { moneyWords, dateWords } from "../../english/plain-words.mjs";
import { makeButton, buttonRow } from "./button.mjs";
import { stripSection } from "./strips.mjs";
import { factRow } from "./list-row.mjs";
import { line } from "./text.mjs";
import { pager } from "./pager.mjs";

export function campaignBuy(ctx, filing, contest, causes, receipts) {
  const titles = ctx.controls.campaignActs;
  const T = ctx.controls.campaignBuy;
  const home = () => ctx.openSheet("campaign");
  function button(textContent, onclick, primary = false) {
    return makeButton({
      className: primary ? "action primary" : "action",
      textContent,
      onclick,
    });
  }
  const counts = (answers) =>
    Object.entries(answers ?? {})
      .map(([id, n]) => {
        const label =
          causes?.find((c) => c.candidateId === id)?.name ??
          T.answers[id] ??
          T.answers.other;
        return label + " · " + n;
      })
      .join("   ");
  const reach = (kind, n) =>
    kind === "ad"
      ? n === 1
        ? T.reachedOne
        : T.reached.replace("{n}", n)
      : n === 1
        ? T.interviewsOne
        : T.interviews.replace("{n}", n);
  function show(title, ...nodes) {
    const panel = stripSection(1, title, ...nodes);
    ctx.trailView({ trail: [panel] });
    return panel;
  }
  async function review(kind) {
    const title = titles[kind];
    const loading = show(
      title,
      line(T.checking),
      buttonRow(button(T.cancel, home)),
    );
    let q;
    try {
      q = await ctx.api(
        "/api/campaign/quote?" +
          new URLSearchParams({ filingId: filing.id, kind }),
      );
    } catch {
      if (loading.isConnected)
        show(title, line(T.unconfirmed), buttonRow(button(T.back, home)));
      return;
    }
    if (!loading.isConnected) return;
    const facts = [
      factRow(T.office, contest.title),
      factRow(T.date, dateWords(q.date)),
      factRow(T.funds, moneyWords(q.availableMinor)),
    ];
    if (!q.reach || !q.costMinor) {
      show(
        title,
        ...facts,
        line(reach(kind, 0)),
        buttonRow(button(T.back, home)),
      );
      return;
    }
    let pending = false;
    const purchase = button(
      T.confirm.replace("{price}", moneyWords(q.costMinor)),
      async () => {
        if (pending) return;
        pending = true;
        purchase.disabled = true;
        cancel.disabled = true;
        try {
          const receipt = await ctx.post(
            "/api/campaign/act?" +
              new URLSearchParams({
                filingId: filing.id,
                kind,
                quote: q.quote,
              }),
          );
          if (!purchase.isConnected) return;
          const cost = receipt.costMinor ?? receipt.spentMinor;
          show(
            title,
            factRow(T.office, contest.title),
            factRow(T.date, dateWords(q.date)),
            factRow(T.paid, moneyWords(cost)),
            line(reach(kind, receipt.contacted ?? receipt.audience)),
            ...(receipt.answers ? [line(counts(receipt.answers))] : []),
            buttonRow(button(T.back, home, true)),
          );
        } catch {
          if (purchase.isConnected)
            show(title, line(T.unconfirmed), buttonRow(button(T.back, home)));
        }
      },
      true,
    );
    const cancel = button(T.cancel, home);
    show(
      title,
      ...facts,
      line(reach(kind, q.reach)),
      buttonRow(purchase, cancel),
    );
  }
  const history = () =>
    show(
      T.receipts,
      pager({
        items: receipts.map((r) => ({
          label: dateWords(r.date) + " · " + titles[r.kind],
          value: [
            moneyWords(r.costMinor),
            reach(r.kind, r.reach),
            counts(r.answers),
          ]
            .filter(Boolean)
            .join(" · "),
        })),
        rows: 5,
        columns: 1,
        growRows: true,
        render: (r) => factRow(r.label, r.value),
        className: "campaign-log",
      }),
      buttonRow(button(T.back, home)),
    );
  return { review, history };
}
