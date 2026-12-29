/* global URLSearchParams */
// Your office as drawn: one band for each thing that waits on the officeholder
// (what it is and by when, who and why, the answers), with To do, Staff, My
// record and Stop me for along the bottom. A band shows only when the office
// has that thing today or in the week ahead, and a button only when the engine
// takes that answer now. It lays out what the office views hand it.
import { writeSignature } from "./signature.mjs";
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { face } from "./face.mjs";
import { pager } from "./pager.mjs";
import { line } from "./text.mjs";
import { dateWords, moneyWords } from "../../english/plain-words.mjs";

/** The tab of Your office the player last used, and who they had picked in each row. */
let shownTab = "todo";
const picked = new Map();
/** The most faces a vote shows before it is told as counts. */
const VOTE_FACES = 9;

const fill = (text, values) =>
  Object.entries(values).reduce(
    (out, [key, value]) => out.replaceAll(`{${key}}`, String(value)),
    text,
  );
const words = (className, text) => el("div", { className, textContent: text });

/** A button that posts once however often it is pressed. */
function button(text, onclick, testid) {
  let busy = false;
  const node = makeButton({
    className: "yo-bt",
    textContent: text,
    onclick: async () => {
      if (busy) return;
      busy = true;
      try {
        await onclick();
      } finally {
        busy = false;
      }
    },
  });
  if (testid) node.dataset.testid = testid;
  return node;
}

const band = (kind, label, by, middle, buttons) =>
  el(
    "section",
    { className: `yo-band yo-${kind}` },
    el(
      "div",
      { className: "yo-what" },
      words("yo-label", label),
      ...(by ? [words("yo-by", by)] : []),
    ),
    el("div", { className: "yo-middle" }, ...middle),
    el("div", { className: "yo-answers" }, ...buttons),
  );

const small = (person) =>
  el(
    "span",
    { className: "yo-face" },
    face(person.face, { shape: "bust-small" }),
  );

/** A person: their face, their name and up to two facts. */
const person = (who, facts) =>
  el(
    "span",
    { className: "yo-person" },
    small(who),
    el(
      "span",
      { className: "yo-person-words" },
      el("b", { textContent: who.name }),
      ...facts.filter(Boolean).map((f) => el("span", { textContent: f })),
    ),
  );

/** People side by side, three to a page. */
const three = (nodes, rowHeight) =>
  pager({
    items: nodes,
    render: (node) => node,
    rows: 1,
    columns: 3,
    rowHeight,
    gap: 8,
    // A long problem wraps: the row grows with it, so no line leaves the highlight.
    growRows: true,
    className: "yo-pager",
  });

/** People to choose among: a press picks one, and the answers act on them. */
function choice(rowKey, people, facts) {
  const open = people.filter((p) => p.mayAsk !== false);
  if (!open.some((p) => p.personId === picked.get(rowKey)))
    picked.set(rowKey, open[0]?.personId);
  const nodes = people.map((who) => {
    const node = makeButton({ className: "yo-pick" });
    node.append(person(who, facts(who)));
    node.disabled = who.mayAsk === false;
    node.setAttribute(
      "aria-pressed",
      String(who.personId === picked.get(rowKey)),
    );
    node.addEventListener("click", () => {
      picked.set(rowKey, who.personId);
      for (const other of nodes)
        other.setAttribute("aria-pressed", String(other === node));
    });
    return node;
  });
  return { node: three(nodes, 104), chosen: () => picked.get(rowKey) };
}

/** A column of figures, each under its name. */
const figures = (rows) =>
  el(
    "div",
    { className: "yo-figures" },
    ...rows.map(([label, value]) =>
      el("div", {}, words("yo-figure-name", label), words("yo-figure", value)),
    ),
  );

/**
 * The To do bands. `data` holds what the office views returned: `facts`
 * (/api/office/facts), `orders`, `nominations`, `floor`, `budget`.
 */
function bands(ctx, data) {
  const t = ctx.controls.yourOffice;
  const today = String(ctx.today()).slice(0, 10);
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);
  // A day this year is said without its year.
  const day = (date) => dateWords(date).replace(`, ${today.slice(0, 4)}`, "");
  const when = (date) =>
    date === today ? t.today : date === tomorrow ? t.tomorrow : day(date);
  const by = (date) =>
    fill(t.by, {
      date: date === tomorrow ? t.tomorrow.toLowerCase() : day(date),
    });
  const reopen = () => ctx.openSheet("office");
  const post = async (path, params) => {
    const out = await ctx.post(`${path}?${new URLSearchParams(params)}`);
    // Naming someone to a post asks them: the sit-down plays with nothing over it.
    if (out && !Array.isArray(out) && (out.packet || out.story)) {
      if (out.packet) ctx.renderPacket(out.packet);
      const moment = ctx.storyStop(out.packet);
      ctx.closeSheet();
      if (out.story) await ctx.showStory(out.story);
      else if (moment) await ctx.showStory(moment.recordId);
      else await reopen();
      return;
    }
    await reopen();
  };
  const read = (billId) =>
    button(t.readIt, () =>
      ctx.openBillPaper(
        billId,
        (...nodes) => ctx.$("sheet-body").replaceChildren(...nodes),
        reopen,
      ),
    );
  const billWords = (bill, extra = []) =>
    el(
      "div",
      { className: "yo-bill" },
      words("yo-title", bill.does),
      words("yo-line", bill.number),
      ...extra,
    );
  // The answers to a duty waiting today, taken off the list so it isn't drawn twice.
  const orders = new Map(data.orders.map((row) => [row.entryId, row]));
  const take = (id) => {
    const row = orders.get(id);
    orders.delete(id);
    return row;
  };
  const answer = (row, how, extra = {}) =>
    post("/api/orders", { entryId: row.entryId, how, ...extra });
  const of = (kind) => data.facts.filter((row) => row.kind === kind);

  const clemency = of("clemency").map((plea) => {
    const row = take(plea.entryId);
    const served = Math.floor(plea.servedDays / 30.44);
    const span = (months) =>
      [
        Math.floor(months / 12) &&
          fill(t.years, { n: Math.floor(months / 12) }),
        months % 12 && fill(t.months, { n: months % 12 }),
      ]
        .filter(Boolean)
        .join(", ");
    return band(
      "clemency",
      t.clemency,
      when(plea.date),
      [
        el("span", { className: "yo-prisoner" }, small(plea)),
        el(
          "div",
          { className: "yo-bill" },
          words("yo-title", `${plea.name}, ${plea.age}`),
          ...(plea.pleadedGuilty ? [words("yo-line", t.pleaded)] : []),
        ),
        figures([
          [t.sentence, span(plea.sentenceMonths)],
          [t.served, span(served) || fill(t.months, { n: 0 })],
        ]),
        figures([
          [t.fine, moneyWords(plea.fineMinor, { rounded: true })],
          [t.getsOut, day(plea.release)],
        ]),
      ],
      row
        ? [
            button(fill(t.letOut, { them: plea.object }), () =>
              answer(row, "issue"),
            ),
            button(t.turnDown, () => answer(row, "decline")),
          ]
        : [],
    );
  });

  const chaired = [];
  const others = [];
  // Only each committee's next sitting: a week of them would say each name again.
  const next = new Map();
  for (const sitting of of("committee").sort((x, y) =>
    x.date.localeCompare(y.date),
  )) {
    if (next.has(sitting.heading)) take(sitting.entryId);
    else next.set(sitting.heading, sitting);
  }
  const nearest = [...next.values()].find(
    (sitting) =>
      sitting.bills.length && !sitting.bills.some((bill) => bill.hearing),
  )?.date;
  for (const sitting of next.values()) {
    const row = take(sitting.entryId);
    const mine = sitting.bills.filter((bill) => bill.hearing);
    if (!sitting.bills.length) continue;
    if (!mine.length && sitting.date !== nearest) continue;
    if (mine.length)
      chaired.push(
        band(
          "chair",
          sitting.heading,
          t.chair,
          mine.map((bill) => {
            const hear = (yes) =>
              post("/api/office/hearing", {
                billId: bill.billId,
                hear: yes ? "yes" : "no",
              });
            const hearIt = button(t.hearIt, () => hear(true));
            const holdIt = button(t.holdIt, () => hear(false));
            hearIt.setAttribute("aria-pressed", String(bill.hearing.heard));
            holdIt.setAttribute("aria-pressed", String(!bill.hearing.heard));
            return el(
              "div",
              { className: "yo-hearing" },
              billWords(bill),
              person(bill.sponsor, []),
              hearIt,
              holdIt,
            );
          }),
          [],
        ),
      );
    else others.push({ sitting, row });
  }
  const otherBand = others.length
    ? [
        band(
          "others",
          t.otherCommittees,
          when(others[0].sitting.date),
          [
            el(
              "div",
              { className: "yo-committees" },
              ...others.map(({ sitting }) => {
                const bill = sitting.bills[0];
                return el(
                  "span",
                  { className: "yo-person" },
                  ...(bill ? [small(bill.sponsor)] : []),
                  el(
                    "span",
                    { className: "yo-person-words" },
                    el("b", { textContent: sitting.heading }),
                    ...(bill
                      ? [
                          el("span", {
                            textContent: `${bill.does}, ${bill.sponsor.name}`,
                          }),
                        ]
                      : []),
                  ),
                );
              }),
            ),
          ],
          others.some((o) => o.row)
            ? [
                button(t.goThese, async () => {
                  for (const { row } of others)
                    if (row)
                      await ctx.post(
                        `/api/orders?${new URLSearchParams({ entryId: row.entryId, how: "issue" })}`,
                      );
                  await reopen();
                }),
                button(t.skipThem, async () => {
                  for (const { row } of others)
                    if (row)
                      await ctx.post(
                        `/api/orders?${new URLSearchParams({ entryId: row.entryId, how: "decline" })}`,
                      );
                  await reopen();
                }),
              ]
            : [],
        ),
      ]
    : [];

  const sign = of("bill-to-sign").map((bill) => {
    const side = (vote) => bill.votes.filter((v) => v.vote === vote);
    let tally;
    if (bill.votes.length <= VOTE_FACES)
      tally = [
        ["yes", t.yesCount],
        ["no", t.noCount],
      ].map(([vote, label]) =>
        el(
          "div",
          { className: "yo-side" },
          words("yo-figure-name", fill(label, { n: side(vote).length })),
          el("div", { className: "yo-faces" }, ...side(vote).map(small)),
        ),
      );
    else
      tally = [
        figures(
          [...new Set(bill.votes.map((v) => v.chamber))].map((chamber) => {
            const n = (vote) =>
              side(vote).filter((v) => v.chamber === chamber).length;
            return [chamber, fill(t.tally, { yes: n("yes"), no: n("no") })];
          }),
        ),
      ];
    const node = band(
      "sign",
      t.signOrVeto,
      by(bill.lastDay),
      [
        billWords(bill, [
          words("yo-line", fill(t.from, { name: bill.sponsor.name })),
        ]),
        ...tally,
      ],
      [],
    );
    const answers = node.querySelector(".yo-answers");
    const desk = (how, reason) =>
      post("/api/desk", {
        billId: bill.billId,
        how,
        ...(reason ? { reason } : {}),
      });
    const veto = button(t.vetoIt, async () => {
      // A veto is given with a reason the record supports, or none.
      const waiting = (await ctx.api("/api/desk")).find(
        (row) => row.billId === bill.billId,
      );
      const reasons = waiting?.vetoReasons ?? [];
      if (!reasons.length) return desk("veto");
      const why = ctx.controls.desk;
      answers.replaceChildren(
        line(why.vetoWhy),
        ...reasons.map((reason) =>
          button(why.reasons?.[reason] ?? "", () => desk("veto", reason)),
        ),
        button(why.back, reopen),
      );
    });
    answers.append(
      button(t.signIt, async () => {
        await writeSignature(answers, {
          id: ctx.me.id,
          name: ctx.me.names[ctx.me.id],
        });
        await desk("sign");
      }),
      veto,
      read(bill.billId),
    );
    return node;
  });

  const votes = of("vote").map((bill) => {
    const told = (side) => bill.told.filter((row) => row.side === side);
    // The floor takes a vote only when it holds the clock.
    const open = data.floor.some((row) => row.billId === bill.billId);
    // Where the floor holds the clock the vote is cast there; before that the
    // member's own choice is taken ahead of the day, as the bill's page does.
    const cast = (how) =>
      open
        ? post("/api/floor", { billId: bill.billId, how })
        : post("/api/bill/vote", { billId: bill.billId, vote: how });
    const choices =
      open || bill.mayChoose
        ? [
            ["yes", t.voteYes],
            ["no", t.voteNo],
            ["abstain", t.abstain],
          ].map(([how, label]) => {
            const node = button(label, () => cast(how));
            node.setAttribute("aria-pressed", String(bill.chosen === how));
            return node;
          })
        : [];
    return band(
      "vote",
      t.floorVote,
      when(bill.date),
      [
        billWords(bill),
        ...[
          ["for", t.toldYes],
          ["against", t.toldNo],
        ]
          .filter(([key]) => told(key).length)
          .map(([key, label]) =>
            el(
              "div",
              { className: "yo-side" },
              words("yo-figure-name", label),
              el("div", { className: "yo-faces" }, ...told(key).map(small)),
            ),
          ),
      ],
      [...choices, read(bill.billId)],
    );
  });

  const caseWords = ctx.controls.officeCases;
  const numberSaid = (who) =>
    who.problem === "rent-notice"
      ? fill(t.owes, { amount: moneyWords(who.owedMinor, { rounded: true }) })
      : who.problem === "looking-for-work"
        ? who.monthsOfSavings > 0
          ? fill(t.savings, { n: who.monthsOfSavings })
          : t.noSavings
        : who.problem === "paid-under-minimum-wage"
          ? fill(t.hourly, { amount: moneyWords(who.hourlyMinor) })
          : who.relative.name;
  const hours = of("office-hours").map((row) => {
    const pick = choice("hours", row.people, (who) => [
      caseWords.problems?.[who.problem] ?? t.inCustody,
      numberSaid(who),
    ]);
    const decide = (decision) => {
      const chosen = row.people.find((p) => p.personId === pick.chosen());
      return post("/api/office/case", { caseId: chosen.caseId, decision });
    };
    return band(
      "hours",
      ctx.controls.officeScreen.officeHours,
      by(row.people[0].answerBy),
      [pick.node],
      [
        button(caseWords.help, () => decide("help")),
        button(caseWords.decline, () => decide("decline")),
      ],
    );
  });

  const workSaid = (who) =>
    who.work === "none" || !who.work
      ? []
      : typeof who.work === "string"
        ? [who.work]
        : [
            who.work.title,
            who.work.employer === "out of town"
              ? t.outOfTown
              : who.work.employer,
          ];
  const posts = of("job-to-fill").map((job) => {
    const entry = [...orders.values()].find(
      (row) => row.kind === "post" && row.order === job.post,
    );
    if (entry) take(entry.entryId);
    const pick = choice(job.post, job.candidates, workSaid);
    return band(
      "job",
      t.openPosition,
      job.title,
      [pick.node],
      [
        ...(pick.chosen()
          ? [
              button(t.offerIt, () =>
                entry
                  ? answer(entry, "issue", { nomineeId: pick.chosen() })
                  : post("/api/office/ask-head", {
                      post: job.post,
                      nomineeId: pick.chosen(),
                    }),
              ),
            ]
          : []),
        ...(entry ? [button(t.leaveOpen, () => answer(entry, "pass"))] : []),
      ],
    );
  });
  const nominations = data.nominations.map((job) => {
    const pick = choice(
      job.post,
      job.candidates.map((c) => ({ ...c, personId: c.id })),
      (who) => (who.job ? [who.job] : []),
    );
    return band(
      "job",
      t.openPosition,
      job.title,
      [pick.node],
      [
        ...(pick.chosen()
          ? [
              button(t.nominate, () =>
                post("/api/nominations", {
                  post: job.post,
                  nomineeId: pick.chosen(),
                }),
              ),
            ]
          : []),
        button(t.leaveOpen, () =>
          post("/api/nominations", { post: job.post, how: "leave" }),
        ),
      ],
    );
  });

  const budget = [];
  const executive = [];
  const rest = [];
  const openBudget = (row) =>
    button(t.openIt, () => {
      ctx.budgetGovernment = row.governmentId;
      return ctx.openSheet("budgets");
    });
  for (const row of orders.values()) {
    if (row.kind === "budget") {
      const books = data.budget?.governments.find(
        (g) => g.id === row.governmentId,
      )?.latest?.totals;
      const sum = (part) => moneyWords(part.minor, { rounded: true });
      budget.push(
        band(
          "budget",
          t.budgetProposal,
          t.today,
          books
            ? [
                figures([[t.comingIn, sum(books.revenue)]]),
                figures([[t.goingOut, sum(books.spending)]]),
                figures([[t.leftOver, sum(books.balance)]]),
              ]
            : [words("yo-title", row.title)],
          [openBudget(row), button(t.sendIt, () => answer(row, "issue"))],
        ),
      );
    } else if (row.kind === "order")
      executive.push(
        band(
          "order",
          t.executiveOrder,
          t.today,
          [
            el(
              "div",
              { className: "yo-bill" },
              words("yo-title", row.name ?? row.title),
              ...(row.name ? [words("yo-line", row.title)] : []),
            ),
          ],
          [
            button(t.signIt, () => answer(row, "issue")),
            button(t.setAside, () => answer(row, "decline")),
          ],
        ),
      );
    else {
      const pick = row.candidates
        ? choice(
            row.entryId,
            row.candidates.map((c) => ({ ...c, personId: c.id })),
            (who) => (who.job ? [who.job] : []),
          )
        : null;
      rest.push(
        band(
          "duty",
          t.today,
          "",
          [
            words("yo-title", row.name ?? row.title),
            ...(pick ? [pick.node] : []),
          ],
          [
            ...row.answers.map(({ how, label }) =>
              button(label, () =>
                answer(
                  row,
                  how,
                  pick?.chosen() ? { nomineeId: pick.chosen() } : {},
                ),
              ),
            ),
            ...(row.governmentId ? [openBudget(row)] : []),
          ],
        ),
      );
    }
  }
  return [
    ...clemency,
    ...chaired,
    ...otherBand,
    ...sign,
    ...votes,
    ...hours,
    ...posts,
    ...nominations,
    ...budget,
    ...executive,
    ...rest,
  ];
}

/** What the office views hold today. */
export async function officeToDo(ctx) {
  const [facts, orders, nominations, floor] = await Promise.all(
    ["/api/office/facts", "/api/orders", "/api/nominations", "/api/floor"].map(
      (path) => ctx.api(path),
    ),
  );
  const budget = orders.some((row) => row.kind === "budget")
    ? await ctx.api(`/api/budget?id=${encodeURIComponent(ctx.me.id)}`)
    : null;
  return bands(ctx, { facts, orders, nominations, floor, budget });
}

/**
 * The page: the chosen tab's part over the row of tabs. `tabs` maps each tab to
 * its nodes; `end` stands at the right of the row.
 */
export function yourOffice(ctx, tabs, end) {
  const t = ctx.controls.yourOffice;
  const holder = el("div", { className: "office-board yo" });
  const draw = (key, chosen = true) => {
    if (chosen) shownTab = key;
    const bar = el(
      "nav",
      { className: "yo-tabs" },
      ...Object.keys(tabs).map((tab) => {
        const node = makeButton({
          className: "yo-tab",
          textContent: t.tabs[tab],
          onclick: () => draw(tab),
        });
        node.dataset.testid = `office-tab-${tab}`;
        node.setAttribute("aria-pressed", String(tab === key));
        return node;
      }),
      ...end,
    );
    holder.replaceChildren(
      el("div", { className: `yo-list yo-list-${key}` }, ...tabs[key]),
      bar,
    );
  };
  // With nothing waiting, the office opens on who works there instead of an empty list.
  if (shownTab === "todo" && !tabs.todo.length) draw("staff", false);
  else draw(shownTab);
  return [holder];
}
