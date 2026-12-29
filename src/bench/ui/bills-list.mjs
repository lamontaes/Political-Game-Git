/* global requestAnimationFrame */
import { el, viewHeight } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { tabBar } from "./tab.mjs";
import { pager } from "./pager.mjs";
import { personCard } from "./person-card.mjs";
<<<<<<< HEAD
import { dateWords } from "../../english/plain-words.mjs";
=======
import { capitalized, dateWords } from "../../english/plain-words.mjs";
>>>>>>> origin/codex/mac-playtest

/**
 * Politics, Bills, as drawn (bills-list): each stage named once beside its own
 * bills, the places along the foot, and New bill for somebody who can file one.
 */
export function billsList(ctx, items, { places = {}, onNew = null } = {}) {
  const c = ctx.controls,
    w = c.billStage;
  const join = (...a) => a.filter(Boolean).join(" · ");
  const words = c.billList;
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
      title: b.short ?? b.title,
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

<<<<<<< HEAD
  const sentence = (text) => text.charAt(0).toUpperCase() + text.slice(1);
=======
>>>>>>> origin/codex/mac-playtest
  const role = (seat) =>
    seat === "us-senate" || /upper|unicameral/.test(seat)
      ? words.mySenator
      : seat === "us-house" ||
          seat === "us-house-delegate" ||
          /lower/.test(seat)
        ? words.myRepresentative
        : null;

  // One vote of each of my members: the last one they cast on the bill.
  const myVotes = (b) =>
    [...new Map(b.mine.map((v) => [v.memberId, v])).values()]
      .filter((v) => w[v.vote])
      .slice(0, 1);

  function row(b) {
    const latest = b.floor.at(-1);
    const btn = makeButton(
      { className: "roster-row", onclick: () => read(b) },
      box(
        "bill-what",
        el("b", { textContent: b.short ?? b.title }),
<<<<<<< HEAD
        ...(b.about ? [el("span", { textContent: sentence(b.about) })] : []),
=======
        ...(b.about ? [el("span", { textContent: capitalized(b.about) })] : []),
>>>>>>> origin/codex/mac-playtest
      ),
      box(
        "bill-sponsor",
        ...(b.sponsorFace
          ? [
              personCard(
                { name: b.sponsor, face: b.sponsorFace },
                { layout: "day", named: false },
              ),
            ]
          : []),
        el("span", { textContent: b.sponsor }),
      ),
      box(
        "bill-where",
        el("span", { textContent: b.body }),
        el("span", {
          textContent:
            latest?.result ??
            words.filed.replace("{date}", dateWords(b.filed, { year: false })),
        }),
      ),
      box(
        "bill-mine",
        ...myVotes(b).flatMap((v) => [
          el("span", { textContent: role(v.seat) ?? v.name }),
          el("span", { textContent: w[v.vote] }),
        ]),
      ),
    );
    btn.dataset.key = b.id;
    return btn;
  }

  // The stage nearest a vote leads, as drawn.
  const ORDER = ["on-the-floor", "in-committee", "on-the-desk"];
  const rank = (b) => {
    const at = ORDER.indexOf(b.stage);
    return at < 0 ? ORDER.length : at;
  };
  const areas = ["town", "county", "state", "us", "other"].filter(
    (key) =>
      (key !== "county" || places.county) &&
      (key !== "other" || items.some((b) => b.area === "other")),
  );
  // Opens on the state, as drawn, or on the first place with a bill before it.
  let area = items.some((b) => b.area === "state")
    ? "state"
    : (areas.find((key) => items.some((b) => b.area === key)) ?? "state");
  let only = "";
  // How many rows the window holds, taken down by measure until nothing is cut.
  let room = 0;
  const fit = () =>
    requestAnimationFrame(() => {
      const body = root.closest("#sheet-body");
      if (!body || body.scrollHeight <= body.clientHeight + 1 || room <= 1)
        return;
      room -= 1;
      draw();
    });
  const reset = () => {
    room = Math.max(3, Math.floor((viewHeight() - 260) / 60));
  };

  function draw() {
    const rows = items
      .filter((b) => b.area === area)
      .toSorted((a, b) => rank(a) - rank(b));
    const groups = [...Map.groupBy(rows, group)];
    // Two bills to a stage, as drawn, and as many stages as the window holds.
    let left = room;
    const shown = groups.map(([name, bills]) => {
      const n = Math.min(2, bills.length, Math.max(1, left));
      left -= n;
      return [name, bills, n];
    });
    const block = (name, bills, list, all) =>
      box(
        "bill-group",
        box(
          "bill-stage-name",
          el("strong", { textContent: name }),
          ...(all || bills.length > list.length
            ? [
                makeButton({
                  className: "bill-see",
                  textContent: all
                    ? words.fewer
                    : words.seeAll.replace("{count}", String(bills.length)),
                  onclick: () => {
                    only = all ? "" : name;
                    reset();
                    draw();
                  },
                }),
              ]
            : []),
        ),
        box(
          "bill-rows",
          all
            ? pager({
                items: list,
                render: row,
                columns: 1,
                rows: room,
                gap: 2,
                rowHeight: 56,
              })
            : box("bill-set", ...list.map(row)),
        ),
      );
    const chosen = shown.find(([name]) => name === only);
    const body = !rows.length
      ? [el("p", { className: "bill-none", textContent: words.none })]
      : chosen
        ? [block(chosen[0], chosen[1], chosen[1], true)]
        : shown
            .filter((_, at) => at < room)
            .map(([name, bills, n]) =>
              block(name, bills, bills.slice(0, n), false),
            );
    const label = {
      // The town without its state, as drawn.
      town: places.town?.split(",")[0],
      county: places.county,
      state: places.state,
      us: c.metrics.nation,
      other: words.anotherState,
    };
    const foot = box(
      "bill-foot",
      tabBar({
        attr: "billArea",
        active: area,
        tabs: areas.map((key) => ({
          key,
          label: label[key],
          onSelect: () => {
            area = key;
            only = "";
            reset();
            draw();
          },
        })),
      }),
      ...(onNew
        ? [
            makeButton({
              className: "action primary bill-new",
              textContent: words.newBill,
              onclick: onNew,
            }),
          ]
        : []),
    );
    root.replaceChildren(box("bill-list-board", ...body), foot);
    fit();
  }
  reset();
  draw();
  return [root];
}
