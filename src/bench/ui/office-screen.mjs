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
import { moneyWords, dateWords } from "../../english/plain-words.mjs";
import { select } from "./fields.mjs";
import { makeButton, buttonRow } from "./button.mjs";
import { line, labeled } from "./text.mjs";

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
              label: labels.until,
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
    ...(done.length
      ? [
          stripSection(
            3,
            labels.acts,
            paged(
              done.map((a) =>
                ctx.row(
                  // A duty let go by is a line of its own; an act has a name and what came of it.
                  a.line
                    ? dateWords(a.date)
                    : `${dateWords(a.date)} · ${a.heading ?? actHeading(a.kind, ctx.controls.actions, words.stateActs, otherActs)}`,
                  actRow(a, words),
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
  // Your staff: the aides who serve now, and the people the staff engine would weigh for the
  // post with its reasons; Hire runs the engine's own hire, paid from the post's budget line.
  const aides =
    v.aides?.serving.length || v.aides?.candidates.length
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
                            ...(c.hasCard
                              ? {
                                  onOpen: () => {
                                    ctx.closeSheet();
                                    ctx.showPerson({ personId: c.id });
                                  },
                                }
                              : {}),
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
  return { seat, aides, stops, deals };
}
