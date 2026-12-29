/* global URLSearchParams */
// Moved out of src/bench/play.mjs by scripts/screens/split-client.mjs: officeParts takes the page's context first.
import { stripSection, settingRow, dotRows, nameLink } from "./strips.mjs";
import { pager } from "./pager.mjs";
import { moneyWords, dateWords } from "../../english/plain-words.mjs";
import { select } from "./fields.mjs";
import { makeButton } from "./button.mjs";
import { labeled } from "./text.mjs";
import { el } from "./dom.mjs";
import { face } from "./face.mjs";

/**
 * The name of an act on "What you have done": the English bank's for the acts a mayor or a member
 * keeps (`actions`, served from the choice bank), and for a state officeholder's day the controls
 * file's phrase (`stateActs`; a town act the bank does not name, `townActs`; kept lowercase so the
 * line register counts no sentence there), said with a capital. An act with none reads no name.
 */
export function actHeading(kind, actions, stateActs, townActs) {
  const named = actions?.[kind];
  if (named) return named;
  const phrase = stateActs?.[kind] ?? townActs?.[kind] ?? "";
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

/**
 * What an act's row says under its heading, only ever in the controls file's own words: a vote reads Yes,
 * No or Abstained; a town act's short key (`sign:yes`, `for`) is said from `townActDetail` by the act's
 * kind and its key together, since `0` or `yes` mean different things for different kinds; a state
 * officeholder's (`attend:yes`) from `stateActDetail`. Anything else the engine kept with the act is its
 * own note, not words for a player, and the row says nothing under its heading.
 */
export function actValue(act, words) {
  const phrase =
    (act.kind === "vote" ? words.votes?.[act.detail] : undefined) ??
    words.townActDetail?.[act.kind]?.[act.detail] ??
    (words.stateActs?.[act.kind]
      ? words.stateActDetail?.[act.detail]
      : undefined) ??
    "";
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

/**
 * What a row says beside its date: a duty let go by, its own line; a vote they were not at, why; an
 * act, its words and how it came about ("Decided for me"), with neither missing its place.
 */
export function actRow(act, words) {
  if (act.line) return act.line;
  if (act.how === "absent") {
    const why = words.absent?.[act.detail];
    if (!why) throw new Error(`A missed vote has no words for ${act.detail}.`);
    return why;
  }
  const came =
    act.how === "own-choice"
      ? words.ownChoice
      : act.how === "adjourned"
        ? words.adjourned
        : "";
  return [actValue(act, words), came].filter(Boolean).join(" · ");
}

/** A row of My record: its date or heading at the left, then what it says. */
export function recordBand(label, middle) {
  return el(
    "section",
    { className: "yo-band yo-record" },
    el(
      "div",
      { className: "yo-what" },
      el("div", { className: "yo-label", textContent: label }),
    ),
    el("div", { className: "yo-middle" }, ...middle),
    el("div", { className: "yo-answers" }),
  );
}

/** One person on the staff list: the group's name at the left of its first row. */
function staffRow(ctx, group, who, lines, buttons) {
  const open = () => {
    ctx.closeSheet();
    ctx.showPerson({ personId: who.id });
  };
  return el(
    "section",
    { className: "yo-band yo-staff" },
    el(
      "div",
      { className: "yo-what" },
      el("div", { className: "yo-label", textContent: group }),
    ),
    el(
      "div",
      { className: "yo-middle" },
      el(
        "span",
        { className: "yo-face" },
        ...(who.face ? [face(who.face, { shape: "bust-small" })] : []),
      ),
      el(
        "span",
        { className: "yo-person-words" },
        el("b", {}, who.hasCard ? nameLink(who.name, open) : who.name),
        ...lines
          .filter(Boolean)
          .map((textContent) => el("span", { textContent })),
      ),
    ),
    el("div", { className: "yo-answers" }, ...buttons),
  );
}

/** The player's staff, then those who applied; empty where there is neither. */
function staffList(ctx, staff, labels) {
  if (!staff?.serving.length && !staff?.candidates.length) return [];
  const jobSaid = (who) =>
    !who.job
      ? null
      : typeof who.job === "string"
        ? who.job
        : who.job.employer === "out of town"
          ? who.job.title
          : `${who.job.title}, ${who.job.employer}`;
  const hire = (who) => {
    let busy = false;
    const node = makeButton({
      className: "yo-bt",
      textContent: labels.hire,
      onclick: async () => {
        if (busy) return;
        busy = true;
        await ctx.post(
          `/api/office/hire-aide?${new URLSearchParams({ personId: who.id })}`,
        );
        ctx.openSheet("office");
      },
    });
    return node;
  };
  return [
    ...staff.serving.map((who, at) =>
      staffRow(
        ctx,
        at ? "" : (labels.aides ?? ""),
        who,
        [labels.aideRole ?? "", who.town],
        [],
      ),
    ),
    // Those who applied, then people the player knows, who did not apply.
    ...[
      ["applicant", labels.fromApplicant],
      ["known", labels.fromKnown],
    ].flatMap(([from, group]) =>
      staff.candidates
        .filter((who) => who.from === from)
        .map((who, at) =>
          staffRow(
            ctx,
            at ? "" : (group ?? ""),
            who,
            [jobSaid(who), who.town],
            [hire(who)],
          ),
        ),
    ),
  ];
}

export async function officeParts(ctx) {
  const v = await ctx.api(`/api/office?id=${encodeURIComponent(ctx.me.id)}`);
  if (!v.jobs.length && !v.stops.length && !v.unpaid.length)
    return { seat: [], aides: [], stops: [], deals: [] };
  const words = ctx.controls.officeStops ?? {};
  const labels = ctx.controls.officeScreen ?? {};
  // The President's acts are named beside the town's, apart from the state's list.
  const otherActs = { ...words.federalActs, ...words.townActs };
  // An act the game has no words for yet is left off, never a date with nothing beside it.
  const done = v.acts.filter(
    (a) =>
      a.line ||
      a.heading ||
      actHeading(a.kind, ctx.controls.actions, words.stateActs, otherActs),
  );
  const paged = (items, { rows, columns, rowHeight, className, growRows }) =>
    pager({
      items,
      render: (node) => node,
      rows,
      columns,
      rowHeight,
      gap: 8,
      className,
      growRows,
    });
  // What stops you: one On and Off switch per kind of vote this seat has. Off, you are away from
  // that kind of vote: the record has you absent, a bill on your desk waits, nothing is cast for you.
  const stops = v.stops.length
    ? [
        stripSection(
          1,
          labels.stops,
          ...v.stops.map((stop) =>
            settingRow(
              stop.key === "meetings" && v.stopsBody
                ? v.stopsBody
                : (words.switches?.[stop.key] ?? ""),
              ctx.onOffToggle({
                attr: "stop",
                testid: `office-stop-${stop.key}`,
                labels: ctx.controls.options,
                on: () => stop.on,
                set: async (wanted) => {
                  const next = await ctx.post(
                    `/api/office/stops?${new URLSearchParams({ key: stop.key, on: String(wanted) })}`,
                  );
                  stop.on =
                    next.stops.find((s) => s.key === stop.key)?.on ?? wanted;
                },
              }),
            ),
          ),
        ),
      ]
    : [];
  // My record: the seat, then what was done, each a row as on To do with its date at the left.
  const seatBand = (lines) =>
    recordBand(labels.mySeat ?? "", [dotRows(lines.filter(Boolean))]);
  const seat = [
    ...v.unpaid.map((held) =>
      seatBand([
        { label: labels.office, value: held.title },
        held.government && { label: labels.government, value: held.government },
        held.termEnds && {
          label: labels.until,
          value: dateWords(held.termEnds),
        },
      ]),
    ),
    ...v.jobs.map((job) =>
      seatBand([
        { label: labels.office, value: job.title },
        {
          label: labels.pay,
          // Whole dollars: a salary is never said with cents.
          value: `${moneyWords(Math.round(job.annualMinor / 100) * 100).replace(/\.00$/, "")} ${words.aYear ?? ""}`,
        },
        job.nextMeeting && {
          label: labels.nextMeeting,
          value: dateWords(job.nextMeeting),
        },
      ]),
    ),
    ...done.map((a) => {
      // A duty let go by is a line of its own. An act is what was done, then who or what
      // it was about, then how it came about.
      const said = a.line
        ? [a.line]
        : [
            a.heading ??
              actHeading(
                a.kind,
                ctx.controls.actions,
                words.stateActs,
                otherActs,
              ),
            [a.about?.name, a.about?.job].filter(Boolean).join(", "),
            actRow(a, words),
          ].filter(Boolean);
      return recordBand(dateWords(a.date), [
        ...(a.about?.face
          ? [
              el(
                "span",
                { className: "yo-face" },
                face(a.about.face, { shape: "bust-small" }),
              ),
            ]
          : []),
        el(
          "span",
          { className: "yo-person-words" },
          el("b", { textContent: said[0] }),
          ...said.slice(1).map((textContent) => el("span", { textContent })),
        ),
      ]);
    }),
  ];
  // Your staff: who works for the player, then who has applied, each a row as on To do with
  // their face, name, job and town, and only what the records have of them.
  const aides = staffList(ctx, v.aides, labels);
  // The deal to offer each colleague who votes on a bill of yours when you talk to them.
  const deals = (v.deals ?? []).map((bill) =>
    stripSection(
      2,
      `${bill.number} · ${ctx.controls.deals.title}`,
      paged(
        bill.colleagues.map((colleague) =>
          labeled(
            colleague.name,
            select({
              value: colleague.deal ?? "none",
              options: ["none", "favor", "back-their-item"].map((deal) => ({
                value: deal,
                label: ctx.controls.deals[deal],
              })),
              onChange: async (deal) => {
                await ctx.post(
                  `/api/office/deal?${new URLSearchParams({ memberId: colleague.key, deal })}`,
                );
              },
            }),
          ),
        ),
        { rows: 4, columns: 2, rowHeight: 56, className: "office-paged" },
      ),
    ),
  );
  return { seat, aides, stops, deals };
}
