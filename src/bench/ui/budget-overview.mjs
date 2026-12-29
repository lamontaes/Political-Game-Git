import { signature } from "./signature.mjs";
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { face } from "./face.mjs";
import { tabBar } from "./tab.mjs";
import { typedRow } from "./strips.mjs";
import { dateWords, moneyWords } from "../../english/plain-words.mjs";
import { budgetDepartments, renderOtherPrograms } from "./budget-programs.mjs";
import { budgetMoney } from "./budget-money.mjs";

const label = (tag, text) => el(tag, { textContent: text });
function amount(tag, minor, level) {
  return el(tag, {
    textContent: budgetMoney(minor, level),
    title: moneyWords(minor),
  });
}
const pane = (kind, ...children) =>
  el("section", { className: "budget-" + kind }, ...children);
const scenes = {
  schools: "classroom",
  education: "classroom",
  higherEducation: "college-quad",
  police: "police-station",
  highways: "road-work",
  transportation: "road-work",
  administration: "city-hall-hallway",
  fire: "fire-station",
  healthAndHospitals: "hospital-lobby",
  health: "hospital-lobby",
  housing: "apartment-public-housing",
  parks: "park",
  corrections: "prison-cellblock",
  welfareAndMedicaid: "benefits-office",
  naturalResources: "park",
};
// Money coming in has no department of its own: its picture is the seat of
// the government that takes it in.
const seats = {
  city: "city-hall-exterior",
  county: "city-hall-exterior",
  state: "capitol-hallway",
  federal: "capitol-hallway",
};
function illustrate(node, line, level) {
  const scene = level ? seats[level] : scenes[line];
  if (scene)
    node.style.setProperty(
      "--budget-scene",
      `url("/art/backdrops/${scene}__midday.jpg")`,
    );
  return node;
}
function choice(row, selected, open, level) {
  const button = makeButton({
    className: "budget-choice bsdept" + (selected ? " sel" : ""),
  });
  button.dataset.line = row.line;
  button.setAttribute("aria-pressed", String(selected));
  if (row.headRecord?.face)
    button.append(face(row.headRecord.face, { shape: "bust-small" }));
  button.append(label("b", row.name), amount("em", row.minor, level));
  const sub =
    [row.head, row.headRecord?.title].filter(Boolean).join(", ") ||
    row.subtitle;
  if (sub) button.append(label("small", sub));
  button.onclick = () => open(row.line);
  return illustrate(button, row.line);
}
function movement(row, controls, level) {
  if (row.changeMinor == null) return null;
  const words = controls.budgetStrips;
  if (row.changeMinor === 0) return words.sameAsLast;
  return (row.changeMinor > 0 ? words.upSince : words.downSince).replace(
    "{amount}",
    budgetMoney(Math.abs(row.changeMinor), level),
  );
}
function selectedProgram(gov, row, side, controls, setPriority) {
  const head = row.headRecord;
  const money = (minor) => budgetMoney(minor, gov.level);
  const hero = pane("hero");
  if (head?.face) hero.append(face(head.face, { shape: "bust-small" }));
  const facts = pane(
    "hero-facts",
    label("h3", row.name),
    amount("strong", row.minor, gov.level),
  );
  const delta = movement(row, controls, gov.level);
  if (delta) facts.append(label("small", delta));
  hero.append(facts);
  illustrate(hero, row.line, side === "revenue" ? gov.level : undefined);
  const ledger = pane("entries");
  const entry = (minor) => budgetMoney(minor, gov.level, { entry: true });
  const sheet = side === "spending" && gov.jobsByLine?.[row.line];
  if (sheet) {
    for (const job of sheet.jobs)
      ledger.append(
        typedRow(
          job.heads > 1 ? `${job.title}, ${job.heads}` : job.title,
          entry(job.minor),
        ),
      );
    ledger.append(
      typedRow(controls.politics.everythingElse, entry(sheet.restMinor)),
    );
  }
  const prior = gov.prior?.[side]?.find((item) => item.line === row.line);
  if (side === "revenue" && row.line === "chargesAndFees") {
    for (const fee of gov.serviceFees)
      ledger.append(typedRow(fee.name, money(fee.yearlyMinor)));
  }
  ledger.append(typedRow(controls.budgetStrips.total, money(row.minor)));
  if (row.askedMinor != null && row.askedMinor !== row.minor)
    ledger.append(typedRow(controls.budgetStrips.asked, money(row.askedMinor)));
  if (prior)
    ledger.append(typedRow(controls.bill.lastYear, money(prior.minor)));
  if (side === "spending" && !sheet) {
    const entries = gov.transactionsByLine?.[row.line] ?? [];
    if (entries.length) {
      const payments = el(
        "details",
        { open: true, className: "budget-payments" },
        label("summary", controls.politics.paidOut),
      );
      for (const paid of entries)
        payments.append(
          typedRow(
            paid.payeeName,
            entry(paid.amountMinor),
            dateWords(paid.date),
          ),
        );
      ledger.append(payments);
    }
  }
  if (gov.youAreExecutive && side === "spending") {
    const change = gov.priorities?.changes?.[row.line] ?? 0;
    const signed =
      change === 0
        ? controls.bill.unchanged
        : (change > 0 ? "+" : "−") + money(Math.abs(change));
    ledger.append(typedRow(controls.budgetStrips.myChange, signed));
    const step = Math.round(row.minor / 10);
    if (step) {
      const buttons = pane("steps");
      for (const sign of [-1, 1]) {
        const name =
          sign === 1 ? controls.politics.increase : controls.politics.decrease;
        const button = makeButton({
          className: "action small",
          textContent: sign === 1 ? "+" : "−",
          title: name,
        });
        button.setAttribute("aria-label", name + " " + row.name);
        button.onclick = async () => {
          for (const child of buttons.children) child.disabled = true;
          try {
            await setPriority(gov.id, row.line, change + sign * step);
          } finally {
            for (const child of buttons.children) child.disabled = false;
          }
        };
        buttons.append(button);
      }
      ledger.append(buttons);
    }
  }
  if (head) {
    // Their own hand (ui/signature.mjs), over their job.
    const signed = signature(
      { id: row.headRecord.personId, name: head.name },
      head.name,
    );
    signed.classList.add("budget-signature");
    signed.append(label("small", head.title));
    ledger.append(signed);
  }
  return pane("selected", hero, ledger);
}
function summary(gov, controls, showLeader) {
  const { latest, prior, executive, books } = gov;
  const words = controls.budgetStrips;
  const money = (minor) => budgetMoney(minor, gov.level);
  const totals = pane(
    "totals",
    label("h3", words.budgetOf[gov.level] ?? gov.name),
    label(
      "small",
      dateWords(latest.startsOn, { month: "short" }) +
        " – " +
        dateWords(latest.endsOn, { month: "short" }),
    ),
  );
  for (const [name, key] of [
    [controls.politics.spending, "spendingMinor"],
    [controls.politics.revenue, "revenueMinor"],
    [latest.balanceMinor < 0 ? words.shortfall : words.surplus, "balanceMinor"],
  ]) {
    const figure = el("div", { className: "budget-figure" }, label("b", name));
    if (prior)
      figure.append(
        label(
          "small",
          controls.bill.lastYear +
            " " +
            money(key === "balanceMinor" ? Math.abs(prior[key]) : prior[key]),
        ),
      );
    const sum = key === "balanceMinor" ? Math.abs(latest[key]) : latest[key];
    figure.append(amount("strong", sum, gov.level));
    totals.append(figure);
  }
  if (books) totals.append(typedRow(words.reserves, money(books.cashMinor)));
  if (gov.debtMinor !== undefined)
    totals.append(typedRow(words.debt, money(gov.debtMinor)));
  const side = pane("summary", totals);
  const tally = latest.adoptedBy?.tallies ?? [];
  if (executive || tally.length) {
    const author = pane("author");
    if (executive) {
      const button = makeButton({ className: "budget-leader" });
      if (executive.face)
        button.append(face(executive.face, { shape: "bust-small" }));
      button.append(
        el(
          "span",
          {},
          label("b", executive.name),
          label("small", executive.title ?? ""),
        ),
      );
      button.onclick = () => showLeader(executive.cardId);
      author.append(button);
    }
    if (tally.length) {
      for (const vote of tally)
        author.append(
          typedRow(
            // One chamber needs no name beside its vote; two do.
            tally.length === 1
              ? words.vote
              : words.bodyVote.replace("{body}", vote.title),
            words.toCount.replace("{yes}", vote.yes).replace("{no}", vote.no),
          ),
        );
      if (latest.adoptedOn)
        author.append(typedRow(words.passed, dateWords(latest.adoptedOn)));
    }
    side.append(author);
  }
  return side;
}
export function budgetOverview({
  view,
  controls,
  governmentId,
  lineId,
  side,
  openGovernment,
  openSide,
  openLine,
  showLeader,
  setPriority,
}) {
  const rank = { city: 0, county: 1, state: 2, federal: 3 };
  const available = view.governments
    .filter((g) => g.latest)
    .sort((a, b) => (rank[a.level] ?? 4) - (rank[b.level] ?? 4));
  const gov =
    available.find((g) => g.id === governmentId) ??
    available.find((g) => g.id === view.townGovernmentId) ??
    available[0];
  const board = el("div", {
    className: "budget-overview strip-screen strip-board",
  });
  if (!gov) return board;
  const lines =
    side === "spending"
      ? budgetDepartments(gov, controls).map((r) => ({
          ...r,
          name: controls.budgetStrips.shortNames?.[r.line] ?? r.name,
        }))
      : gov.latest.revenue.filter((r) => r.minor !== 0);
  const opened =
    lines.find((r) => r.line === lineId) ??
    gov.latest[side].find((r) => r.line === lineId) ??
    (side === "spending"
      ? lines.find(
          (r) =>
            r.line === (gov.level === "state" ? "corrections" : "highways"),
        )
      : undefined) ??
    lines[0];
  const nav = tabBar({
    attr: "budgetSide",
    active: side,
    tabs: ["spending", "revenue"].map((key) => ({
      key,
      label: controls.politics[key],
      onSelect: () => openSide(key),
    })),
  });
  const list = pane(
    "choices",
    ...lines.map((row) =>
      choice(
        row,
        row.line === opened?.line ||
          (row.programs &&
            gov.departmentGroups.remaining.includes(opened?.line)),
        openLine,
        gov.level,
      ),
    ),
  );
  list.classList.add("bsdepts");
  const current =
    opened?.line === "__otherPrograms"
      ? renderOtherPrograms(gov, openLine, controls)
      : opened
        ? selectedProgram(gov, opened, side, controls, setPriority)
        : pane("selected");
  board.append(
    pane(
      "columns",
      pane("menu", nav, list),
      current,
      summary(gov, controls, showLeader),
    ),
    tabBar({
      active: gov.id,
      attr: "gov",
      tabs: available.map((g) => ({
        key: g.id,
        label: g.name,
        onSelect: () => openGovernment(g.id),
      })),
    }),
  );
  return board;
}
