/* global URLSearchParams */
// Moved out of src/bench/play.mjs by scripts/screens/split-client.mjs: seatRows takes the page's context first.
import { plate } from "./plate.mjs";
import { line } from "./text.mjs";
import {
  stripSection,
  stripBoard,
  deskList,
  deskBill,
  deskTitle,
} from "./strips.mjs";
import { pager } from "./pager.mjs";
import { makeButton } from "./button.mjs";
import { dateWords, moneyWords } from "../../english/plain-words.mjs";
import { draftCard } from "./draft-card.mjs";
import { cap } from "./bill-start-screen.mjs";
import { billStartScreen } from "./bill-start-screen.mjs";
import { officeToDo, yourOffice } from "./your-office.mjs";

const itemKey = (item) =>
  item.series
    ? `series:${item.series}`
    : item.question
      ? `question:${item.question}`
      : `line:${item.line}`;

// A state's say over its towns' own rule on a question reads as that, not as its record name.
const LOCAL_SAY = "local-power:";

function measureName(ctx, item) {
  if (item.series?.startsWith(LOCAL_SAY))
    return (ctx.controls.billStart?.localSay ?? "").replace(
      "{name}",
      ctx.policyLabel(item.series.slice(LOCAL_SAY.length)).toLowerCase(),
    );
  return item.series
    ? ctx.policyLabel(item.series)
    : item.question
      ? ctx.policyLabel(item.question)
      : item.name;
}

function measureToday(ctx, item) {
  // Towns may make their own rule unless the state's law says they may not.
  if (item.series?.startsWith(LOCAL_SAY))
    return ctx.controls.billStart?.[
      item.today?.value === 0 ? "notAllowed" : "allowed"
    ];
  return item.charge
    ? ctx.feeToday(item.charge)
    : item.today?.value == null
      ? null
      : item.kind === "policy-question"
        ? item.today.value
          ? ctx.controls.politics.yes
          : ctx.controls.politics.no
        : ctx.amount(item.today.value, item.today.unit);
}

function seatActions(ctx) {
  const act = async (params) => {
    // The draft card keeps Draft dark for every bill the engine would refuse, so no press
    // reaches a refusal here; one would be a fault, and it throws as a page error.
    const r = await ctx.post(`/api/seat/act?${new URLSearchParams(params)}`);
    ctx.seatText = r.text ?? [];
    // An executive's bill goes through a member: who was asked and what they said.
    const askedWord = r.asked
      ? (() => {
          const say = r.asked.pronouns;
          const fill = (text) =>
            text
              .replace("{name}", r.asked.name)
              .replace("{words}", r.asked.reasonWords ?? "")
              .replace("{subject}", say?.lower ?? "they")
              .replace("{object}", say?.object ?? "them")
              .replace("{possessive}", say?.possessive ?? "their");
          const reasons = say
            ? ctx.controls.seat.askedReasons
            : ctx.controls.seat.askedReasonsThey;
          const reason = reasons[r.asked.reason];
          const text = r.asked.carried
            ? ctx.controls.seat.askedCarried
            : r.asked.reasonWords
              ? ctx.controls.seat.askedRefusedSaid
              : reason
                ? ctx.controls.seat.askedRefusedBecause.replace(
                    "{reason}",
                    reason,
                  )
                : ctx.controls.seat.askedRefused;
          const earlier = r.asked.earlier ?? [];
          const before = earlier.length
            ? ` ${(earlier.length === 1
                ? ctx.controls.seat.askedBefore
                : ctx.controls.seat.askedBeforeMore
              ).replace("{date}", dateWords(earlier.at(-1)))}`
            : "";
          return fill(text + before);
        })()
      : "";
    ctx.seatResult = r.asked
      ? askedWord
      : r.spoken
        ? `${r.spoken} · ${ctx.controls.floor.status[r.status] ?? ""}${r.floorDate ? ` · ${ctx.controls.floor.takenUp} ${dateWords(r.floorDate)}` : ""}${
            r.authority?.some((a) => !a.allowed)
              ? ` · ${r.authority
                  .filter((a) => !a.allowed)
                  .map((a) => ctx.controls.authority?.[a.reason] ?? "")
                  .join("; ")}`
              : ""
          }`
        : "";
    ctx.openSheet("office");
  };
  // Who to ask to carry an executive's bill: the members, likeliest yes first and marked; a press
  // asks that member (`/api/seat/act` with `memberId`).
  const chooseMember = async (body, params) => {
    const options = await ctx.api(
      `/api/seat/ask-options?${new URLSearchParams(params)}`,
    );
    ctx.$("sheet-body").replaceChildren(
      plate(
        null,
        line(ctx.controls.seat.askWho),
        ...options.members.map((member) => {
          const pick = makeButton({
            className: "action",
            textContent: member.likely
              ? `${member.name} · ${ctx.controls.seat.askLikely}`
              : member.name,
          });
          pick.dataset.act = "ask-member";
          pick.addEventListener("click", () =>
            act({ ...params, memberId: member.key }),
          );
          return pick;
        }),
      ),
    );
  };
  const draftBlock = (body, key) => {
    const seat = ctx.controls.seat ?? {};
    const item = (body.menus ?? [])
      .flatMap((menu) => menu.items)
      .find((row) => itemKey(row) === key);
    if (!item) throw new Error(`No law to write on for ${key}.`);
    const law = {
      value: key,
      series: item.series,
      line: item.line,
      question: item.question,
      onOff: item.onOff,
      // With no law on the books a switch stands as allowed.
      current: item.onOff ? (item.today?.value ?? 1) : item.today?.value,
      canRepeal: item.onOff || item.canRepeal,
      cents: item.unit?.startsWith("minor") || Boolean(item.line),
      yearly: item.charge ? Number(item.charge.yearlyMinor) : null,
      display: (n) =>
        item.line
          ? moneyWords(n)
          : item.onOff
            ? ctx.controls.billStart?.[n ? "allowed" : "notAllowed"]
            : item.question
              ? n
                ? ctx.controls.politics.yes
                : ctx.controls.politics.no
              : ctx.amount(n, item.unit),
      label: cap(measureName(ctx, item)),
    };
    return draftCard({
      item: law,
      money: ctx.roundedMoney,
      roster: async () => {
        const level = ["state", "federal"].includes(body.level)
          ? body.level
          : "local";
        const rows = await ctx.api(
          "/api/government/bodies?" +
            new URLSearchParams({ id: ctx.me.id, level, state: "" }),
        );
        return rows.legislative.find((row) => row.officeId === body.officeId);
      },
      preview: (value) =>
        ctx.api(
          "/api/seat/words?" +
            new URLSearchParams({
              officeId: body.officeId,
              key,
              value: String(value),
            }),
        ),
      body,
      bill: ctx.controls.bill,
      sponsor: body.members.find((m) => m.you)?.name ?? ctx.me.name,
      sponsorId: ctx.me.id,
      today: String(ctx.today()).slice(0, 10),
      words: {
        ...(ctx.controls.writing ?? {}),
        yes: item.onOff
          ? ctx.controls.billStart?.allowed
          : ctx.controls.politics.yes,
        no: item.onOff
          ? ctx.controls.billStart?.notAllowed
          : ctx.controls.politics.no,
        newAmount: ctx.controls.bill.newAmount,
        none: ctx.controls.bill.none,
        dateNeeded: seat.riseDateNeeded,
        silent: ctx.controls.whereIStand.silent,
        you: ctx.controls.results.you,
        datePicker: ctx.controls.datePicker,
      },
      onFile: (typed, steps) => {
        const at = law.value.indexOf(":");
        const [kind, name] = [law.value.slice(0, at), law.value.slice(at + 1)];
        const params = {
          kind: "draft",
          officeId: body.officeId,
          ...(kind === "series"
            ? { series: name }
            : kind === "line"
              ? { line: name }
              : { question: name }),
          // A phase-in names each step's amount and day; a single bill, one amount.
          ...(steps.length
            ? {
                steps: JSON.stringify(
                  steps.map((step) => ({
                    value: law.cents
                      ? Math.round(step.amount * 100)
                      : step.amount,
                    effectiveDate: step.date,
                  })),
                ),
              }
            : {
                value: String(law.cents ? Math.round(typed * 100) : typed),
              }),
        };
        // An executive's bill goes through a member the player picks: the body's members, the
        // one the engine would ask marked as the likely yes.
        if (body.byRequest && params.line) {
          params.total = params.value;
          delete params.value;
        }
        return body.byRequest ? chooseMember(body, params) : act(params);
      },
    });
  };
  return { draftBlock };
}

/** Starting a bill chooser (under Politics -> Bills -> New bill), handing off into the existing drafter. */
export async function seatBillStart(
  ctx,
  { seat, bodyOfficeId, state, onBody, onPending, onNew },
) {
  const v =
    seat ?? (await ctx.api(`/api/seat?id=${encodeURIComponent(ctx.me.id)}`));
  if (!v.bodies.length) return null;
  const body = v.bodies.find((b) => b.officeId === bodyOfficeId) ?? v.bodies[0];
  for (const m of body.members)
    ctx.me.names = { ...ctx.me.names, [m.key]: m.name };
  const { draftBlock } = seatActions(ctx);
  const groups = (body.menus ?? []).map((menu) => ({
    id: menu.id,
    name: menu.name,
    items: menu.items.map((item) => {
      const todayVal = measureToday(ctx, item);
      const aside = item.charge
        ? (ctx.controls.fees?.aside ?? "").replace(
            "{amount}",
            ctx.roundedMoney(Number(item.charge.yearlyMinor)),
          )
        : null;
      return {
        value: itemKey(item),
        label: measureName(ctx, item),
        status: aside ?? todayVal ?? ctx.controls.bill?.none ?? "",
        blocked: item.allowed === false,
        note:
          item.allowed === false
            ? (ctx.controls.authority?.[item.reason] ?? "")
            : "",
      };
    }),
  }));
  return billStartScreen({
    bodies: v.bodies.map((b) => ({ officeId: b.officeId, title: b.title })),
    bodyOfficeId: body.officeId,
    onBody,
    groups,
    // "Current law in Fort Oglethorpe", never "in City of Fort Oglethorpe".
    jurisdiction:
      body.level === "federal"
        ? (ctx.controls.billStart?.unitedStates ?? "")
        : (body.government || body.title).replace(
            /^(City|Town|Village|Borough|Township|State|Commonwealth) of /,
            "",
          ),
    bodyWord: ctx.controls.billStart?.bodyWords?.[body.kind] ?? body.title,
    seatsCount: body.seats ?? body.members?.length ?? 0,
    cloture: body.cloture ?? 0,
    bills: v.bills ?? [],
    requests: v.requests ?? [],
    labels: ctx.controls.billStart ?? {},
    floorStatus: ctx.controls.floor?.status ?? {},
    emptyText: ctx.controls.who?.nothingYet ?? "",
    today: String(ctx.today()).slice(0, 10),
    state,
    onWrite: (item) =>
      ctx.$("sheet-body").replaceChildren(draftBlock(body, item.value)),
    onOpenBill: (billId) =>
      ctx.openBillPaper(
        billId,
        (...nodes) => ctx.$("sheet-body").replaceChildren(...nodes),
        () => ctx.openSheet("bills"),
      ),
    onOpenPerson: (personId) => {
      ctx.closeSheet();
      ctx.showPerson({ personId });
    },
    onPending,
    onNew,
  });
}

export async function seatRows(ctx) {
  const v = await ctx.api(`/api/seat?id=${encodeURIComponent(ctx.me.id)}`);
  const parts = await ctx.officeParts();
  const draftNodes = [];
  const seat = ctx.controls.seat ?? {};
  for (const body of v.bodies) {
    for (const m of body.members)
      ctx.me.names = { ...ctx.me.names, [m.key]: m.name };
    const write = makeButton({
      className: "action",
      textContent:
        // More than one body to write for: the button names which.
        v.bodies.length > 1
          ? `${seat.title ?? ""} · ${body.title}`
          : (seat.title ?? ""),
    });
    write.dataset.act = "write-a-bill";
    write.addEventListener("click", () => ctx.openBillStart(body.officeId));
    draftNodes.push(write);
  }
  const floor = ctx.controls.floor;
  const labels = ctx.controls.officeScreen ?? {};
  // Your bills, each with its standing, the day it is taken up, how the vote came out and
  // the paper that opens to read it (the mock's "On my desk").
  const desk = v.bills.map(({ bill, spoken, votes, tally, floorDate }) => {
    const open = makeButton({
      className: "action",
      textContent: ctx.controls.bill?.open ?? "",
    });
    open.addEventListener("click", () =>
      ctx.openBillPaper(
        bill.id,
        (...nodes) => ctx.$("sheet-body").replaceChildren(...nodes),
        () => ctx.openSheet("office"),
      ),
    );
    return deskBill(
      deskTitle(`${spoken} · ${floor.status[bill.status] ?? ""}`),
      ...(floorDate
        ? [line(`${floor.takenUp} ${dateWords(floorDate)}`, "floor-date")]
        : []),
      ...(votes.length
        ? [
            line(
              `${floor.voted}: ${tally.yes} ${floor.yes}, ${tally.no} ${floor.no}`,
              "floor-result",
            ),
          ]
        : []),
      open,
    );
  });
  const left = (v.incompatibilities ?? []).map((l) =>
    line(`${dateWords(l.date)} · ${l.left} → ${l.took} · ${l.law}`),
  );
  const result = ctx.seatResult
    ? [plate(null, line(ctx.seatResult), ...ctx.seatText.map((t) => line(t)))]
    : [];
  // The other tabs' sections stand in the strip columns they are styled for.
  const boarded = (...columns) => [
    stripBoard({
      className: "yo-board",
      columns: columns.filter((column) => column.length),
    }),
  ];
  return yourOffice(
    ctx,
    {
      todo: [...result, ...(await officeToDo(ctx))],
      staff: boarded(parts.aides),
      record: boarded(
        parts.seat,
        [
          ...(desk.length
            ? [
                stripSection(
                  1,
                  labels.onMyDesk,
                  desk.length > 3
                    ? pager({
                        items: desk,
                        render: (node) => node,
                        rows: 3,
                        columns: 1,
                        rowHeight: 110,
                        gap: 10,
                      })
                    : deskList(...desk),
                ),
              ]
            : []),
          ...(left.length ? [stripSection(3, labels.left, ...left)] : []),
        ],
        parts.deals,
      ),
      stops: boarded(parts.stops),
    },
    draftNodes,
  );
}
