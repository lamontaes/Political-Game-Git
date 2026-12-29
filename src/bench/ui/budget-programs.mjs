import { dateWords } from "../../english/plain-words.mjs";
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { budgetMoney } from "./budget-money.mjs";

/** Keep selected department IDs stable when another fiscal year or government is opened. */
export function budgetDepartments(gov, controls) {
  const groups = gov.departmentGroups;
  if (!groups) return [];
  const rows = new Map(gov.latest.spending.map((row) => [row.line, row]));
  const departments = groups.departments.map((id) => rows.get(id));
  if (groups.remaining.length) {
    departments.push({
      line: "__otherPrograms",
      name: controls.politics.everythingElse,
      minor: groups.minor,
      priorMinor: groups.priorMinor,
      changeMinor: groups.changeMinor,
      programs: true,
      subtitle: controls.budgetStrips.andMore.replace(
        "{names}",
        groups.remaining
          .slice(0, 2)
          .map((id) => rows.get(id).name)
          .join(", "),
      ),
    });
  }
  return departments;
}

/** Draw the middle section of the town-more sheet from the adopted lines and receipts. */
export function renderOtherPrograms(gov, openLine, controls) {
  const groups = gov.departmentGroups;
  const byLine = new Map(gov.latest.spending.map((row) => [row.line, row]));
  const amount = (minor) => budgetMoney(minor, gov.level);
  const section = el("section", { className: "budget-programs" });
  section.append(
    el("h2", { textContent: controls.politics.everythingElse }),
    el("strong", {
      className: "budget-programs-total",
      textContent: amount(groups.minor),
    }),
  );
  if (groups.priorMinor !== undefined) {
    section.append(
      el("p", {
        className: "budget-programs-prior",
        textContent:
          groups.changeMinor === 0
            ? controls.bill.unchanged
            : (groups.changeMinor > 0
                ? controls.bill.increased
                : controls.bill.decreased
              )
                .replace(" ({pct})", "")
                .replace("{amount}", amount(Math.abs(groups.changeMinor))) +
              " " +
              controls.metrics.since,
      }),
    );
  }
  const list = el("div", { className: "budget-programs-list" });
  for (const key of groups.remaining) {
    const record = byLine.get(key);
    const row = makeButton(
      { className: "budget-programs-line", onclick: () => openLine(key) },
      el("span", { textContent: record.name }),
      el("i", { className: "budget-programs-leader" }),
      el("b", { textContent: amount(record.minor) }),
    );
    list.append(row);
  }
  section.append(list);
  const payments = groups.remaining.flatMap(
    (line) => gov.transactionsByLine[line] ?? [],
  );
  if (payments.length) {
    const details = el(
      "details",
      { className: "budget-programs-receipts" },
      el("summary", { textContent: controls.politics.paidOut }),
    );
    details.addEventListener("toggle", () => {
      if (!details.open || details.children.length > 1) return;
      for (const payment of payments) {
        details.append(
          el(
            "div",
            { className: "budget-programs-payment" },
            el("span", {
              textContent:
                byLine.get(payment.line).name + " · " + payment.payeeName,
            }),
            el("time", {
              dateTime: payment.date,
              textContent: dateWords(payment.date),
            }),
            el("b", {
              textContent: budgetMoney(payment.amountMinor, gov.level, {
                entry: true,
              }),
            }),
          ),
        );
      }
    });
    section.append(details);
  }
  return section;
}
