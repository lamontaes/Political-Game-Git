/* global setTimeout */
// Writing a bill (owner, Oct 14: "bills follow the real form, and the player
// edits only the terms"). A list of everything the body may write a bill
// about, grouped by law area, each row with what is in force today; beside
// it, the chosen subject's page: what is in force, the one term the player
// sets, and Draft. Built from the pick list and the strip sections every
// list-beside-its-page screen uses; the screen hands it the body's issue
// groups already in words, and nothing here computes.
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { numberBox, select } from "./fields.mjs";
import { datePicker } from "./date-picker.mjs";
import { MONTH_NAMES } from "../../english/plain-words.mjs";
import { rosterScreen } from "./roster-screen.mjs";
import { rosterTitle, stripSection } from "./strips.mjs";

/**
 * `groups`: [{ name, items: [{ value, label, today, aside, unit, cents, note, blocked }] }]; `aside` is the short note on the list row (else `today`); `say(typed)` is the words a typed amount reads as, shown under the box;
 * `words`: { title, issue, today, newAmount, draft, none, risePerYear, risePercent,
 * riseYears, riseFirstDate, riseBack, riseNeedsAmount, risePercentNeeded, riseYearsNeeded, riseDateNeeded };
 * `today`: the game's day (YYYY-MM-DD), so every date picked is after it; `onDraft(item, typed, steps, rise)` drafts the bill (`rise` is
 * the percent a year, its years and its first day, in place of a value or steps). Returns the screen's node.
 */
export function draftCard({
  groups,
  words,
  limits,
  today = "",
  onDraft,
  onPreview,
}) {
  // The first day a date may name: the game's day after today.
  const tomorrow = (() => {
    if (!today) return "";
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  })();
  const unitOf = (item) =>
    el("span", { className: "draft-unit", textContent: item.unit ?? "" });
  const page = (item) => {
    const draft = makeButton({
      className: "action primary",
      textContent: words.draft,
    });
    draft.disabled = Boolean(item.blocked);
    const preview = el("div", { className: "draft-preview bill-doc ink" });
    let sequence = 0;
    const review = (...args) => {
      if (!onPreview) return;
      const ticket = ++sequence;
      preview.replaceChildren();
      if (draft.disabled) return;
      draft.disabled = true;
      setTimeout(async () => {
        if (sequence !== ticket || !preview.isConnected) return;
        // A failed request throws as a page error, and Draft stays dark.
        const { lines, blocked } = await onPreview(...args);
        if (ticket !== sequence) return;
        preview.replaceChildren(
          ...lines.map((textContent) =>
            el("p", { className: "bill-clause", textContent }),
          ),
        );
        draft.disabled = blocked;
      }, limits.previewDelayMs);
    };
    const todayStrip = stripSection(
      1,
      words.today,
      el("strong", {
        className: "draft-today",
        textContent: item.today ?? words.none,
      }),
    );
    if (item.value.startsWith("question:")) {
      const next =
        item.nextAnswer === undefined
          ? item.current === 1
            ? 0
            : 1
          : item.nextAnswer;
      draft.disabled = Boolean(item.blocked || next == null);
      draft.addEventListener("click", () => {
        draft.disabled = true;
        onDraft(item, String(next));
      });
      review(item, String(next));
      return [
        rosterTitle(item.label),
        todayStrip,
        stripSection(
          2,
          words.proposed,
          el("strong", {
            textContent:
              next == null ? words.none : next ? words.yes : words.no,
          }),
          preview,
          ...(item.note
            ? [el("p", { className: "draft-note", textContent: item.note })]
            : []),
          el("div", { className: "acts" }, draft),
        ),
      ];
    }
    const typed = numberBox({
      value: item.current == null ? 0 : item.current / (item.cents ? 100 : 1),
      step: "any",
      label: words.newAmount,
    });
    // A phase-in: the amount typed is its first step and each added step has its own
    // amount; every step names the day it takes effect, after today and after the step
    // before it, and Draft stays dark until they do. Only a law amount can be phased in.
    const steps = el("div", { className: "draft-steps" });
    const rows = [];
    const when = el("span", {
      className: "draft-when",
      textContent: words.firstStep ?? "",
    });
    const firstRow = el(
      "div",
      { className: "draft-step" },
      el(
        "span",
        { className: "draft-entry" },
        ...(item.unit === "$" ? [unitOf(item), typed] : [typed, unitOf(item)]),
      ),
      when,
    );
    // Where the item can say what a typed amount reads as (a fee's level), it does so under the box.
    const live = item.say
      ? el("p", { className: "draft-live", textContent: item.say(typed.value) })
      : null;
    if (live)
      typed.addEventListener("input", () => {
        live.textContent = item.say(typed.value);
      });
    let firstDate = null;
    const dateField = () => {
      const field = datePicker({
        labels: words.datePicker,
        monthNames: MONTH_NAMES,
        empty: words.datePicker.pick,
        // The years from the day after today on.
        yearsFor: async () =>
          Array.from({ length: 31 }, (_, i) => {
            const year = Number((tomorrow || today || "2025").slice(0, 4)) + i;
            return { year, label: String(year) };
          }),
      });
      field.classList.add("draft-step-date");
      field.addEventListener("input", () => checkRise());
      return field;
    };
    const addStep = makeButton({
      className: "action small draft-add-step",
      textContent: words.addStep ?? "",
    });
    addStep.addEventListener("click", () => {
      // The first amount gets its own day the moment there is more than one.
      if (!firstDate) {
        firstDate = dateField();
        when.textContent = words.stepDate ?? "";
        firstRow.append(firstDate);
      }
      const amount = numberBox({ value: 0, label: words.newAmount });
      const date = dateField();
      amount.addEventListener("input", checkRise);
      rows.push({ amount, date });
      checkRise();
      // Every row reads the same way: the amount with its unit, then when it takes effect.
      steps.append(
        el(
          "div",
          { className: "draft-step" },
          el(
            "span",
            { className: "draft-entry" },
            ...(item.unit === "$"
              ? [unitOf(item), amount]
              : [amount, unitOf(item)]),
          ),
          el("span", {
            className: "draft-when",
            textContent: words.stepDate ?? "",
          }),
          date,
        ),
      );
    });
    // A phase-in by a percent a year (the owner's ruling, Sept 12: dated steps or a percent a
    // year): the percent, the years it runs and the day of the first increase. The amount in force
    // is what it rises from, so the typed amount and the added steps give way to it.
    const percent = numberBox({
      value: 0,
      step: "any",
      label: words.risePercent,
    });
    const years = numberBox({ value: 2, min: 2, label: words.riseYears });
    const riseDate = dateField();
    const riseRow = (...children) =>
      el("div", { className: "draft-rise-row" }, ...children);
    // Percent or amount: the unit beside the box and the box's spoken name follow the choice.
    const mode = select({
      options: [
        { value: "percent", label: words.byPercent },
        { value: "amount", label: words.byAmount },
      ],
      value: "percent",
      label: words.risePerYear,
      onChange: () => {
        const byAmount = mode.value === "amount";
        unit.textContent = byAmount ? item.unit : words.percent;
        percent.ariaLabel = byAmount ? words.byAmount : words.risePercent;
        checkRise();
      },
    });
    const unit = el("span", {
      className: "draft-when",
      textContent: words.percent,
    });
    const rise = el(
      "div",
      { className: "draft-rise" },
      riseRow(mode),
      riseRow(
        el("span", { textContent: words.raiseBy }),
        el("span", { className: "draft-entry" }, percent),
        unit,
      ),
      riseRow(
        el("span", { className: "draft-entry" }, years),
        el("span", {
          className: "draft-when",
          textContent: words.riseYears ?? "",
        }),
      ),
      riseRow(
        riseDate,
        el("span", {
          className: "draft-when",
          textContent: words.riseFirstDate ?? "",
        }),
      ),
    );
    rise.hidden = true;
    const riseToggle = makeButton({
      className: "action small draft-rise-toggle",
      textContent: words.risePerYear ?? "",
    });
    // With nothing in force there is nothing to raise by a percent: the button stays dark and
    // a line beside it says why. Open, the button says that pressing it goes back to one amount.
    riseToggle.disabled = !item.raisable;
    const riseWhy = el("p", {
      className: "draft-note",
      textContent: words.riseNeedsAmount ?? "",
    });
    riseWhy.hidden = Boolean(item.raisable);
    // Open, Draft stays dark until the percent is above zero and the years are two or more,
    // and the line beside it says which is missing.
    const riseNeeds = el("p", { className: "draft-note draft-rise-needs" });
    riseNeeds.hidden = true;
    const validate = () => {
      // Closed, Draft is as the subject allows: dark where the body may not write on it.
      // Closed with dated steps, each day is after today and after the step before it.
      const after = (date, last) => Boolean(date) && date > last;
      if (rise.hidden) {
        const dates = firstDate
          ? [firstDate.value, ...rows.map((row) => row.date.value)]
          : [];
        const inOrder = dates.every((date, i) =>
          after(date, i ? dates[i - 1] : today),
        );
        const missing = inOrder ? "" : words.riseDateNeeded;
        riseNeeds.textContent = missing ?? "";
        riseNeeds.hidden = !missing;
        draft.disabled = Boolean(
          item.blocked ||
          missing ||
          typed.value === "" ||
          rows.some((r) => !r.amount.value),
        );
        return;
      }
      const count = Number(years.value);
      const missing = !(Number(percent.value) > 0)
        ? words.risePercentNeeded
        : !Number.isInteger(count) || count < 2 || count > limits.riseYearsMax
          ? words.riseYearsNeeded.replace("{max}", limits.riseYearsMax)
          : !after(riseDate.value, today)
            ? words.riseDateNeeded
            : "";
      riseNeeds.textContent = missing ?? "";
      riseNeeds.hidden = !missing;
      draft.disabled = Boolean(item.blocked || missing);
    };
    const submit = (send) =>
      rise.hidden
        ? send(
            item,
            typed.value,
            firstDate
              ? [
                  { amount: typed.value, date: firstDate.value },
                  ...rows.map((row) => ({
                    amount: row.amount.value,
                    date: row.date.value,
                  })),
                ]
              : [],
          )
        : mode.value === "amount"
          ? send(
              item,
              typed.value,
              Array.from({ length: Number(years.value) }, (_, i) => {
                const amount = item.cents
                  ? (item.current +
                      Math.round(Number(percent.value) * 100) * (i + 1)) /
                    100
                  : Number(
                      (item.current + Number(percent.value) * (i + 1)).toFixed(
                        4,
                      ),
                    );
                return {
                  amount,
                  date:
                    String(Number(riseDate.value.slice(0, 4)) + i) +
                    riseDate.value.slice(4),
                };
              }),
            )
          : send(item, typed.value, [], {
              percent: percent.value,
              years: years.value,
              firstDate: riseDate.value,
            });
    const checkRise = () => {
      validate();
      if (draft.disabled) {
        sequence++;
        preview.replaceChildren();
        return;
      }
      submit(review);
    };
    typed.addEventListener("input", checkRise);
    percent.addEventListener("input", checkRise);
    years.addEventListener("input", checkRise);
    riseToggle.addEventListener("click", () => {
      rise.hidden = !rise.hidden;
      riseToggle.textContent = rise.hidden
        ? (words.risePerYear ?? "")
        : (words.riseBack ?? "");
      checkRise();
      firstRow.hidden = steps.hidden = addStep.hidden = !rise.hidden;
    });
    draft.addEventListener("click", () => {
      draft.disabled = true;
      submit(onDraft);
    });
    checkRise();
    return [
      rosterTitle(item.label),
      todayStrip,
      stripSection(
        2,
        words.newAmount,
        el(
          "div",
          { className: "bill-doc ink" },
          preview,
          ...(item.value.startsWith("series:") ? [riseToggle] : []),
        ),
        firstRow,
        ...(live ? [live] : []),
        steps,
        ...(item.value.startsWith("series:")
          ? [addStep, riseWhy, rise, riseNeeds]
          : []),
        ...(item.note
          ? [el("p", { className: "draft-note", textContent: item.note })]
          : []),
        el("div", { className: "acts" }, draft),
      ),
    ];
  };
  return el(
    "div",
    { className: "draft-card" },
    ...rosterScreen({
      title: words.issue,
      className: "draft-screen",
      groups: groups.map((group) => ({
        title: group.name,
        entries: group.items.map((item) => ({
          key: item.value,
          label: item.label,
          aside: item.aside ?? item.today ?? "",
          // A subject this body may not write a bill about is listed dimmed.
          data: {
            value: item.value,
            ...(item.blocked ? { blocked: "true" } : {}),
          },
          item,
        })),
      })),
      render: (entry) => page(entry.item),
    }),
  );
}
