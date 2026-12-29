import { el, viewHeight } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { tabBar } from "./tab.mjs";
import { pager } from "./pager.mjs";

export function billsList(ctx, items) {
  const c = ctx.controls,
    w = c.billStage;
  const join = (...a) => a.filter(Boolean).join(" · ");
  const group = (b) =>
    ({
      "in-committee": w.committee,
      "on-the-floor": w.floor,
      "on-the-desk": w.desk,
    })[b.stage] ||
    c.floor.status[b.status] ||
    c.titles.bills;
  const box = (className, ...nodes) => el("div", { className }, ...nodes);
  const root = box("roster-screen bills bill-index");

  function read(b) {
    return ctx.openInsidePage({
      title: b.title,
      aside: join(b.number, b.body, b.session),
      back: () => ctx.openSheet("bills"),
      async build() {
        const page = box("roster-page");
        await ctx.openBillPaper(
          b.id,
          (...nodes) => page.replaceChildren(...nodes),
          () => {},
        );
        page.dataset.key = b.id;
        return [box("roster-screen bills bill-reading", page)];
      },
    });
  }

  function row({ b, label }) {
    const latest = b.floor.at(-1);
    const btn = makeButton(
      {
        className: "roster-row",
        onclick: () => read(b),
      },
      el("strong", { textContent: label }),
      el(
        "span",
        {},
        el("b", { textContent: b.title }),
        el("small", { textContent: join(b.number, b.session) }),
      ),
      el("span", { textContent: b.sponsor }),
      el(
        "span",
        {},
        b.body,
        el("small", {
          textContent: join(latest?.chamberTitle, latest?.result),
        }),
      ),
      el(
        "span",
        {},
        ...b.mine
          .filter(
            (v) =>
              v.memberId &&
              w[v.vote] &&
              b.mine.filter(
                (u) =>
                  u.memberId === v.memberId &&
                  u.chamberTitle === v.chamberTitle,
              ).length === 1,
          )
          .map((v) =>
            el("small", {
              textContent: join(v.name, v.chamberTitle, w[v.vote]),
            }),
          ),
      ),
    );
    btn.dataset.key = b.id;
    return btn;
  }

  function draw(body) {
    const rows = items.filter((b) => !body || b.body === body);
    const entries = [...new Set(rows.map(group))].flatMap((g) =>
      rows
        .filter((b) => group(b) === g)
        .map((b, i) => ({ b, label: i ? "" : g })),
    );
    root.replaceChildren(
      pager({
        items: entries,
        render: row,
        columns: 1,
        rows: Math.max(2, Math.floor((viewHeight() - 270) / 68)),
        gap: 4,
        rowHeight: 64,
        growRows: true,
        wholeRows: true,
      }),
    );
    const bodies = [...new Set(items.map((b) => b.body).filter(Boolean))];
    if (bodies.length > 1)
      root.append(
        tabBar({
          attr: "billBody",
          active: body,
          tabs: ["", ...bodies].map((key) => ({
            key,
            label: key || c.politics.issueFilter.all,
            onSelect: () => draw(key),
          })),
        }),
      );
  }
  draw("");
  return [root];
}
