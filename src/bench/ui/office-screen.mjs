/* global URLSearchParams */
// Moved out of src/bench/play.mjs by scripts/screens/split-client.mjs: officeParts takes the page's context first.
import {
  stripSection,
  settingRow,
  dotRows,
  deskBill,
  peopleSentence,
} from "./strips.mjs";
import { pager } from "./pager.mjs";
import {
  moneyWords,
  dateWords,
  capitalized,
} from "../../english/plain-words.mjs";
import { listRow } from "./list-row.mjs";
import { select } from "./fields.mjs";
import { makeButton, buttonRow } from "./button.mjs";
import { line, labeled } from "./text.mjs";

/**
 * A department-head meeting's row: the hours the engine kept as a number, said
 * by count to the nearest half hour, and the head's name from the record
 * (`withName`, empty when the record holds none). The controls file keeps
 * the duration as a lowercase phrase; the row's first letter is capitalized here.
 */
export function meetRowWords(meet, act) {
  const m = meet ?? {};
  const hours = Math.round(Number(act.detail) * 2) / 2;
  const duration =
    hours === 0.5
      ? m.half
      : hours === 1
        ? m.one
        : (m.many ?? "").replace("{hours}", String(hours));
  const said = (act.withName ? m.withName : m.withoutName)
    .replace("{duration}", duration)
    .replace("{name}", act.withName ?? "");
  // The lines are phrases ("an hour"); the row starts with a capital.
  return capitalized(said);
}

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

/** An act's words and how it came about ("Decided for me"), with neither missing its place. */
export function actRow(act, words) {
  const came =
    act.how === "own-choice"
      ? words.ownChoice
      : act.how === "adjourned"
        ? words.adjourned
        : "";
  return [actValue(act, words), came].filter(Boolean).join(" · ");
}

export async function officeParts(ctx) {
  const v = await ctx.api(`/api/office?id=${encodeURIComponent(ctx.me.id)}`);
  if (!v.jobs.length && !v.stops.length && !v.unpaid.length)
    return { seat: [], stops: [], budget: [], deals: [] };
  const words = ctx.controls.officeStops ?? {};
  const labels = ctx.controls.officeScreen ?? {};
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
  const seat = [
    ...v.unpaid.map((held) =>
      stripSection(
        1,
        labels.mySeat,
        dotRows(
          [
            { label: labels.office, value: held.title },
            held.government && {
              label: labels.government,
              value: held.government,
            },
            held.termEnds && {
              label: labels.termEnds,
              value: dateWords(held.termEnds),
            },
          ].filter(Boolean),
        ),
      ),
    ),
    ...v.jobs.map((job) =>
      stripSection(
        1,
        labels.mySeat,
        dotRows(
          [
            { label: labels.office, value: job.title },
            {
              label: labels.pay,
              value: `${moneyWords(job.annualMinor)} ${words.aYear ?? ""}`,
            },
            job.nextMeeting && {
              label: labels.nextMeeting,
              value: dateWords(job.nextMeeting),
            },
          ].filter(Boolean),
        ),
      ),
    ),
    // An open town post you appoint: the people it could go to, best first; left on the
    // official's own choice, the first stands.
    ...(v.heads?.length
      ? [
          stripSection(
            2,
            labels.heads,
            paged(
              v.heads.map((head) =>
                listRow(
                  "office-pick",
                  { as: "label" },
                  `${head.title} · ${words.nameHeadPick ?? ""} `,
                  select({
                    options: [
                      { value: "", label: words.ownChoice ?? "" },
                      // Only someone who may be asked now is offered; a no stands for a while.
                      ...head.candidates
                        .filter((c) => c.mayAsk)
                        .map((c) => ({
                          value: c.id,
                          label: (c.work && c.place
                            ? words.row
                            : c.place
                              ? words.rowPlace
                              : "{name}"
                          )
                            .replace("{name}", c.name)
                            .replace("{work}", c.work ?? "")
                            .replace("{place}", c.place ?? ""),
                        })),
                    ],
                    // Picking someone asks them (brief J): the sit-down plays, and only
                    // their yes names them.
                    onChange: async (nomineeId) => {
                      if (!nomineeId) return;
                      const asked = await ctx.post(
                        `/api/office/ask-head?${new URLSearchParams({ post: head.post, nomineeId })}`,
                      );
                      if (asked.packet) ctx.renderPacket(asked.packet);
                      const moment = ctx.storyStop(asked.packet);
                      ctx.closeSheet();
                      // The sit-down plays with nothing over it; with no scene, back to Office.
                      if (asked.story) await ctx.showStory(asked.story);
                      else if (moment) await ctx.showStory(moment.recordId);
                      else await ctx.openSheet("office");
                    },
                  }),
                ),
              ),
              { rows: 3, columns: 1, rowHeight: 52, className: "office-paged" },
            ),
          ),
        ]
      : []),
    // Your staff: the aides who serve now, and the people the staff engine would weigh for the
    // post with its reasons; Hire runs the engine's own hire, paid from the post's budget line.
    ...(v.aides?.serving.length || v.aides?.candidates.length
      ? [
          stripSection(
            2,
            labels.aides,
            ...v.aides.serving.map((a) =>
              ctx.row(a.name, labels.aideRole ?? ""),
            ),
            ...(v.aides.candidates.length
              ? [
                  paged(
                    v.aides.candidates.map((c) => {
                      const hire = makeButton({ textContent: labels.hire });
                      hire.addEventListener("click", async () => {
                        await ctx.post(
                          `/api/office/hire-aide?${new URLSearchParams({ personId: c.id })}`,
                        );
                        ctx.openSheet("office");
                      });
                      const why = Object.entries(c.reasons)
                        .filter(([, value]) => value > 0)
                        .map(([key, value]) =>
                          key === "family"
                            ? labels.reasons?.family
                            : `${labels.reasons?.[key] ?? ""} ${Math.round(value * 100)}%`,
                        )
                        .join(" · ");
                      return deskBill(
                        peopleSentence([
                          {
                            name: c.name,
                            onOpen: () => {
                              ctx.closeSheet();
                              ctx.showPerson({ personId: c.id });
                            },
                          },
                        ]),
                        line(
                          `${c.from === "known" ? labels.fromKnown : labels.fromApplicant} · ${why}`,
                        ),
                        buttonRow(hire),
                      );
                    }),
                    {
                      rows: 3,
                      columns: 1,
                      rowHeight: 116,
                      className: "office-paged",
                      growRows: true,
                    },
                  ),
                ]
              : []),
          ),
        ]
      : []),
    ...(v.acts.length
      ? [
          stripSection(
            3,
            labels.acts,
            paged(
              v.acts.map((a) =>
                ctx.row(
                  `${dateWords(a.date)} · ${actHeading(a.kind, ctx.controls.actions, words.stateActs, words.townActs)}`,
                  a.how === "absent"
                    ? (words.absent?.[a.detail] ?? "")
                    : a.kind === "meet-department-head"
                      ? meetRowWords(words.meet, a)
                      : actRow(a, words),
                ),
              ),
              {
                rows: 4,
                columns: 1,
                rowHeight: 48,
                className: "office-paged",
                growRows: true,
              },
            ),
          ),
        ]
      : []),
  ];
  // The budget you may send now: the change to each line, in steps of its amount.
  const budget = v.budget
    ? [
        stripSection(
          1,
          ctx.controls.budgetEditor.title,
          paged(
            v.budget.lines.map((row) =>
              labeled(
                `${row.name} ${ctx.roundedMoney(row.amountMinor)}`,
                select({
                  options: [-20, -10, 0, 10, 20].map((pct) => {
                    const minor = Math.round((row.amountMinor * pct) / 100);
                    return {
                      value: minor,
                      label: ctx.controls.budgetEditor[String(pct)],
                      selected: row.changeMinor === minor,
                    };
                  }),
                  onChange: async (changeMinor) => {
                    await ctx.post(
                      `/api/office/budget-line?${new URLSearchParams({ line: row.line, changeMinor })}`,
                    );
                  },
                }),
              ),
            ),
            { rows: 5, columns: 2, rowHeight: 56, className: "office-paged" },
          ),
        ),
      ]
    : [];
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
  return { seat, stops, budget, deals };
}
