// The writing desk uses the seat catalog and the same inputs the server accepts.
import { face } from "./face.mjs";
import { wholeRowsWithin } from "./pager.mjs";
import { el } from "./dom.mjs";
import { signature } from "./signature.mjs";
import { makeButton } from "./button.mjs";
import { numberBox } from "./fields.mjs";
import { datePicker } from "./date-picker.mjs";
import { MONTH_NAMES } from "../../english/plain-words.mjs";
/**
 * `groups`: [{ name, items: [{ value, label, today, aside, unit, cents, note, blocked }] }]; `aside` is the short note on the list row (else `today`); `say(typed)` is the words a typed amount reads as, shown under the box;
 * `words`: { title, issue, today, newAmount, draft, none, risePerYear, risePercent,
 * riseYears, riseFirstDate, riseBack, riseNeedsAmount, risePercentNeeded, riseYearsNeeded, riseDateNeeded };
 * `today`: the game's day (YYYY-MM-DD), so every date picked is after it; `onDraft(item, typed, steps, rise)` drafts the bill (`rise` is
 * the percent a year, its years and its first day, in place of a value or steps). Returns the screen's node.
 */
export function draftCard({
  selected,
  groups,
  words,
  body,
  sponsor,
  sponsorId,
  bill,
  roster,
  subjects,
  preview,
  yes,
  no,
  today = "",
  onDraft,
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
  const text = (tag, className, textContent) =>
    el(tag, { className, textContent });
  const box = (className, ...children) =>
    el("section", { className }, ...children);
  const heading = (t) => text("h3", "writing-heading", t);
  const figure = (label, value) =>
    el(
      "div",
      { className: "writing-figure" },
      text("span", "", label),
      el("i"),
      value,
    );
  const page = (item) => {
    const policy = item.value.startsWith("question:");
    const budget = item.value.startsWith("line:");
    const typed = numberBox({
      value: budget && Number.isFinite(item.current) ? item.current / 100 : 0,
      step: item.cents ? 0.01 : 1,
      label: words.newAmount,
    });
    if (policy) {
      typed.value = "";
      typed.max = "1";
      typed.min = "0";
    }
    const directions = el("div", { className: "writing-directions" });
    if (policy) {
      typed.hidden = true;
      for (const [n, label] of [
        [1, yes],
        [0, no],
      ]) {
        const pick = makeButton({ className: "action", textContent: label });
        pick.disabled = Boolean(item.blocked || (n === 0 && !item.canRepeal));
        pick.setAttribute("aria-pressed", String(typed.value === String(n)));
        pick.addEventListener("click", () => {
          typed.value = String(n);
          for (const b of directions.children)
            b.setAttribute("aria-pressed", String(b === pick));
          update();
        });
        directions.append(pick);
      }
    }
    const draft = makeButton({
      className: "action primary",
      textContent: words.draft,
    });
    draft.disabled = Boolean(item.blocked);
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
        ...(policy
          ? [typed, directions]
          : item.unit === "$"
            ? [unitOf(item), typed]
            : [typed, unitOf(item)]),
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
      update();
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
    const rise = el(
      "div",
      { className: "draft-rise" },
      riseRow(
        el("span", { className: "draft-entry" }, percent),
        el("span", {
          className: "draft-when",
          textContent: words.risePercent ?? "",
        }),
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
    const checkRise = () => {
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
        draft.disabled = Boolean(item.blocked || missing);
        return;
      }
      const missing = !(Number(percent.value) > 0)
        ? words.risePercentNeeded
        : !(Number(years.value) >= 2)
          ? words.riseYearsNeeded
          : !after(riseDate.value, today)
            ? words.riseDateNeeded
            : "";
      riseNeeds.textContent = missing ?? "";
      riseNeeds.hidden = !missing;
      draft.disabled = Boolean(item.blocked || missing);
    };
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
    draft.addEventListener("click", async () => {
      draft.disabled = true;
      try {
        await (rise.hidden
          ? onDraft(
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
          : onDraft(item, typed.value, [], {
              percent: percent.value,
              years: years.value,
              firstDate: riseDate.value,
            }));
      } finally {
        checkRise();
        update();
      }
    });

    const proposal = text("strong", "", "");
    const caption = text("h2", "writing-title", item.label);
    const clause = el("p", { className: "writing-summary" });
    const lead = text("span", "", ""),
      tail = text("span", "", "");
    const amount = makeButton({ className: "writing-value", textContent: "" });
    const closing = text("p", "writing-closing", "");
    const short = text("p", "writing-short", "");
    const inline = el(
      "span",
      { className: "writing-inline" },
      lead,
      amount,
      tail,
    );
    const entry = firstRow.querySelector(".draft-entry");
    // One field moves into the section. Editing never changes the sheet or files a bill.
    let previous = typed.value,
      generation = 0,
      template,
      editing = false;
    const finish = () => {
      if (!editing) return;
      if (!typed.value || !Number.isFinite(Number(typed.value)))
        typed.value = previous;
      editing = false;
      entry.replaceWith(amount);
      firstRow.prepend(entry);
      update();
    };
    amount.addEventListener("click", () => {
      previous = typed.value;
      editing = true;
      amount.replaceWith(entry);
      typed.focus();
      typed.select();
    });
    typed.addEventListener("blur", finish);
    typed.addEventListener("keydown", (e) => {
      if (!editing || !["Escape", "Enter"].includes(e.key)) return;
      e.stopPropagation();
      e.preventDefault();
      if (e.key === "Escape") typed.value = previous;
      finish();
      amount.focus();
    });
    const render = (wordsOnPaper, next) => {
      if (editing) return;
      const phased = !rise.hidden || firstDate;
      const linked = wordsOnPaper?.left != null && !phased;
      firstRow.hidden = !rise.hidden || linked;
      caption.textContent =
        wordsOnPaper?.titles?.[Math.sign(next - (item.current ?? 0)) + 1] ??
        wordsOnPaper?.title ??
        item.label;
      short.textContent = wordsOnPaper?.shortTitle ?? "";
      closing.textContent = phased ? "" : (wordsOnPaper?.effective ?? "");
      when.hidden = Boolean(closing.textContent);
      if (linked) {
        lead.textContent = wordsOnPaper.left;
        tail.textContent = wordsOnPaper.right;
        amount.textContent = wordsOnPaper.token ?? item.display(next);
        clause.replaceChildren(inline);
      } else clause.textContent = phased ? "" : (wordsOnPaper?.section ?? "");
    };
    const refresh = (next) => {
      const stamp = ++generation;
      if (editing) return;
      if (template || !rise.hidden || firstDate || typed.value === "") {
        render(template, next);
        return;
      }
      preview(item.value, next)
        .then((copy) => {
          if (stamp !== generation) return;
          if (budget) template = copy;
          render(copy, next);
        })
        .catch(() => {
          if (stamp === generation) render(null, next);
        });
    };
    const change = text("strong", "", "");
    const current =
      item.value.startsWith("line:") && Number.isFinite(item.current)
        ? item.display(item.current)
        : (item.today ?? words.none);
    const update = () => {
      const n = Number(typed.value);
      const next = item.cents ? Math.round(n * 100) : n;
      if (rise.hidden && !firstDate)
        draft.disabled = Boolean(
          item.blocked ||
          typed.value === "" ||
          !Number.isFinite(n) ||
          (policy && n === 0 && !item.canRepeal),
        );

      proposal.textContent = !rise.hidden
        ? percent.value + "% × " + years.value
        : firstDate
          ? words.firstStep + " · " + item.display(next)
          : typed.value === ""
            ? words.none
            : item.display(next);
      refresh(next);
      change.textContent =
        typed.value === ""
          ? words.none
          : next === item.current
            ? bill.unchanged
            : (next > item.current ? "+" : "−") +
              item.display(Math.abs(next - item.current));
    };
    for (const input of [typed, percent, years])
      input.addEventListener("input", update);
    for (const button of [riseToggle, addStep])
      button.addEventListener("click", update);
    update();
    const amountFields = box(
      "writing-editor",
      short,
      clause,
      closing,
      firstRow,
      ...(live ? [live] : []),
      steps,
      ...(item.value.startsWith("series:")
        ? [addStep, riseToggle, riseWhy, rise, riseNeeds]
        : []),
    );
    const note = item.note ? text("p", "draft-note", item.note) : null;
    const byline = box(
      "writing-author",
      signature({ id: sponsorId, name: sponsor }, `${sponsor}, ${body.title}`),
    );
    const paper = box(
      "writing-paper",
      box("writing-copy", amountFields, ...(note ? [note] : [])),
    );
    const head = box("writing-head", caption);
    const actions = el("div", { className: "writing-actions" }, draft);
    if (!root.classList.contains("draft-listed")) {
      const list = makeButton({ className: "action", textContent: subjects });
      list.addEventListener("click", () => {
        root.classList.add("draft-listed");
        for (const n of root.querySelectorAll(".draft-subjects")) n.remove();
      });
      list.classList.add("draft-subjects");
      actions.append(list);
    }
    if (!body.byRequest) actions.append(byline);
    const estimate = box(
      "writing-estimate",
      heading(bill.estimate),
      figure(bill.before, text("strong", "draft-today", current)),
      figure(bill.afterLaw, proposal),
      ...(item.value.startsWith("line:") && Number.isFinite(item.current)
        ? [figure(bill.totalChange, change)]
        : []),
    );
    return [head, paper, estimate, actions];
  };
  const list = box("writing-list");
  const subjectsButton = makeButton({
    className: "action",
    textContent: subjects,
  });
  const areas = box("writing-areas");
  areas.hidden = true;
  const browse = box("writing-browse", list, areas, subjectsButton);
  const showAreas = (on) => {
    list.hidden = on;
    areas.hidden = !on;
    subjectsButton.setAttribute("aria-pressed", String(on));
  };
  subjectsButton.addEventListener("click", () => showAreas(areas.hidden));
  const memberTitle = heading(body.title);
  const memberRows = body.members.map((m) =>
    el(
      "div",
      { className: "writing-person" },
      el(
        "div",
        {},
        text("strong", "", m.name),
        ...(m.party ? [text("span", "", m.party)] : []),
      ),
    ),
  );
  const members = box("writing-members", memberTitle, ...memberRows);
  // The government roster is optional. Never infer support from membership.
  roster?.()
    .then((view) => {
      if (!view) return;
      memberTitle.textContent = view.name;
      const byId = new Map(view.members.map((m) => [m.cardId, m]));
      body.members.forEach((m, i) => {
        const record = byId.get(m.key);
        if (record?.face) memberRows[i].prepend(face(record.face));
      });
    })
    .catch(() => {
      /* Keep the seat roster if the optional portraits are unavailable. */
    });
  const root = el("div", { className: "draft-card" }, browse, members);
  // Arriving with no subject chosen, the list of subjects stands beside the paper.
  if (selected == null) root.classList.add("draft-listed");
  // Clip the scrollable list at a whole row, including when the UI scale changes.
  const observe = new globalThis.ResizeObserver((entries) => {
    for (const { target } of entries) fit(target);
  });
  function fit(node) {
    const height = node.getBoundingClientRect().height;
    if (!height) return;
    const end = wholeRowsWithin(node, height).height;
    node.style.clipPath =
      end > 0 && end < height - 1
        ? "inset(0 0 " + (100 * (height - end)) / height + "% 0)"
        : "";
  }
  for (const node of [list, areas]) {
    observe.observe(node);
    node.addEventListener("scroll", () => fit(node));
  }
  const choices = [];
  let active = [];
  for (const group of groups) {
    if (!group.items.length) continue;
    const groupTitle = heading(group.name);
    list.append(groupTitle);
    const jump = makeButton({ className: "pick", textContent: group.name });
    jump.addEventListener("click", () => {
      showAreas(false);
      groupTitle.scrollIntoView({ block: "start" });
      groupTitle.nextElementSibling?.focus({ preventScroll: true });
    });
    areas.append(jump);
    for (const item of group.items) {
      const button = makeButton({ className: "pick", textContent: item.label });
      button.dataset.value = item.value;
      if (item.blocked) button.dataset.blocked = "true";
      const choose = () => {
        if (button.getAttribute("aria-pressed") === "true") return;
        for (const pick of choices)
          pick.setAttribute("aria-pressed", String(pick === button));
        for (const section of active) section.remove();
        active = page(item);
        root.append(...active);
        if (root.isConnected) {
          groupTitle.scrollIntoView({ block: "start" });
          button.scrollIntoView({ block: "nearest" });
        }
      };
      button.addEventListener("click", choose);
      choices.push(button);
      list.append(button);
    }
  }
  (selected == null
    ? choices[0]
    : choices.find((b) => b.dataset.value === selected)
  )?.click();
  return root;
}
