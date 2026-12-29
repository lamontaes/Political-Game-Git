// Starting a bill (the chooser before the drafter): policy categories at left, topic scene over
// current law in the player's jurisdiction in the middle, measure detail / requests / sponsored
// bills at right, and the Pending bills / New bill footer below.
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { face } from "./face.mjs";
import { tabBar } from "./tab.mjs";
import { dateWords } from "../../english/plain-words.mjs";

const TOPIC_ART = {
  infrastructure: "highway-interchange",
  healthcare: "hospital-lobby",
  education: "school-exterior",
  "taxes-finance": "bank-lobby",
  assistance: "benefits-office",
  housing: "suburban-house",
  labor: "factory-floor",
  business: "downtown-sidewalk",
  "energy-environment": "wind-farm",
  justice: "county-courthouse",
  government: "city-hall-exterior",
  rights: "community-room",
  technology: "public-library",
  agriculture: "farm-field",
  "parks-culture": "park",
  immigration: "county-courthouse",
  "defense-veterans": "veterans-office",
  "foreign-trade": "us-capitol-exterior",
};

const cap = (text) => (text ? text[0].toUpperCase() + text.slice(1) : "");
const fill = (pattern, values) =>
  Object.entries(values).reduce(
    (text, [k, v]) => text.replaceAll("{" + k + "}", String(v)),
    pattern ?? "",
  );

/** Shared Pending bills / New bill footer for the Bills tab. */
export function billsFooter({ labels, active, canNew, onPending, onNew }) {
  const pending = makeButton({
    className: "bill-start-tab",
    textContent: cap(labels.pendingBills),
    onclick: onPending,
  });
  pending.dataset.testid = "bills-pending";
  pending.setAttribute("aria-pressed", String(active === "pending"));
  const children = [pending];
  if (canNew) {
    const start = makeButton({
      className: "bill-start-tab",
      textContent: cap(labels.newBill),
      onclick: onNew,
    });
    start.dataset.testid = "bills-new";
    start.setAttribute("aria-pressed", String(active === "new"));
    children.push(start);
  }
  return el("footer", { className: "bill-start-footer" }, ...children);
}

/** Wraps the existing Pending bills view with the shared Pending bills / New bill footer. */
export function billsPendingWrap({
  content,
  labels,
  canNew,
  onPending,
  onNew,
}) {
  return el(
    "div",
    { className: "bills-pending-view" },
    el("div", { className: "bills-pending-body" }, ...content),
    billsFooter({ labels, active: "pending", canNew, onPending, onNew }),
  );
}

/**
 * Starting a bill chooser before the drafter.
 * - `bodies`: [{ officeId, title }] when the player can draft in more than one body.
 * - `groups`: [{ id, name, items: [{ value, label, status, blocked, note }] }] (non-empty).
 * - `bills`: player's sponsored bills from `/api/seat`.
 * - `requests`: real carry-asks / open policy promises from `/api/seat`.
 */
export function billStartScreen({
  bodies = [],
  bodyOfficeId,
  onBody,
  groups,
  jurisdiction,
  seatsCount = 0,
  cloture = 0,
  bills = [],
  requests = [],
  labels,
  floorStatus = {},
  emptyText = "",
  today = "",
  state = {},
  onWrite,
  onOpenBill,
  onOpenPerson,
  onPending,
  onNew,
}) {
  const nonEmpty = groups.filter((g) => g.items.length > 0);
  if (!nonEmpty.some((g) => g.id === state.category))
    state.category = nonEmpty[0]?.id ?? "";

  const categories = el("nav", { className: "bill-start-categories" });
  const middle = el("div", { className: "bill-start-middle" });
  const side = el("div", { className: "bill-start-side" });

  const bodySwitcher =
    bodies.length > 1
      ? el(
          "div",
          { className: "bill-start-bodies" },
          tabBar({
            attr: "body",
            active: bodyOfficeId,
            tabs: bodies.map((b) => ({
              key: b.officeId,
              label: b.title,
              onSelect: () => onBody?.(b.officeId),
            })),
          }),
        )
      : null;

  const sponsoredCard = () => {
    const rows = bills.map((entry) => {
      const link = makeButton({
        className: "bill-start-bill-link",
        textContent: entry.title || entry.spoken,
        onclick: () => onOpenBill?.(entry.bill.id),
      });
      link.dataset.billId = entry.bill.id;
      const sections = entry.bill.provisions?.length ?? 0;
      const sectionWord =
        sections === 1
          ? cap(labels.sectionOne)
          : sections > 1
            ? fill(labels.sectionsMany, { n: sections })
            : "";
      const when = entry.floorDate
        ? dateWords(entry.floorDate, { month: "short", year: today })
        : "";
      const statusWord = floorStatus[entry.bill.status] ?? "";
      const metaText =
        when || [sectionWord, statusWord].filter(Boolean).join(" · ");
      return el(
        "div",
        { className: "bill-start-bill-row" },
        link,
        metaText
          ? el("span", {
              className: "bill-start-bill-meta",
              textContent: metaText,
            })
          : "",
      );
    });
    return el(
      "section",
      { className: "bill-start-card bill-start-sponsored" },
      el("h3", { textContent: cap(labels.sponsoredBills) }),
      rows.length
        ? el("div", { className: "bill-start-sponsored-list" }, ...rows)
        : el("p", { className: "bill-start-empty", textContent: emptyText }),
    );
  };

  const thresholdText = () => {
    if (!(seatsCount > 0)) return "";
    if (cloture > 0)
      return cap(fill(labels.senateCloture, { cloture, seats: seatsCount }));
    return cap(
      fill(labels.simpleMajority, {
        needed: Math.floor(seatsCount / 2) + 1,
        seats: seatsCount,
      }),
    );
  };

  const renderSide = (item) => {
    if (!item) {
      side.replaceChildren(sponsoredCard());
      side.classList.add("no-requests");
      return;
    }
    const authorityText = item.blocked ? item.note : cap(labels.withinPower);
    const threshold = thresholdText();
    const write = makeButton({
      className: "action primary bill-start-write",
      textContent: cap(labels.writeBill),
      reason: item.blocked ? item.note : "",
      onclick: () => onWrite?.(item),
    });
    write.dataset.testid = "bill-start-write";
    write.disabled = Boolean(item.blocked);

    const detail = el(
      "section",
      { className: "bill-start-card bill-start-detail" },
      el("h3", { textContent: item.label }),
      el(
        "div",
        { className: "bill-start-facts" },
        authorityText
          ? el("p", {
              className: item.blocked
                ? "bill-start-meta blocked"
                : "bill-start-meta",
              textContent: authorityText,
            })
          : "",
        threshold
          ? el("p", { className: "bill-start-meta", textContent: threshold })
          : "",
      ),
      write,
    );

    const matched = requests.filter(
      (req) =>
        req.keys?.includes(item.value) &&
        (!req.bodyOfficeId || req.bodyOfficeId === bodyOfficeId),
    );
    const nodes = [detail];
    if (matched.length > 0) {
      const reqRows = matched.map((req) => {
        const how =
          req.source === "carry-ask"
            ? cap(labels.askedToCarry)
            : req.source === "promise"
              ? cap(labels.promised)
              : "";
        const when = req.date
          ? dateWords(req.date, { month: "short", year: today })
          : "";
        const sub = [how, when].filter(Boolean).join(" · ");
        return makeButton(
          {
            className: "bill-start-requester",
            onclick: () => onOpenPerson?.(req.personId),
          },
          face(req.face, { shape: "bust-small" }),
          el(
            "span",
            { className: "bill-start-requester-text" },
            el("strong", { textContent: req.name }),
            ...(sub ? [el("span", { textContent: sub })] : []),
          ),
        );
      });
      nodes.push(
        el(
          "section",
          { className: "bill-start-card bill-start-requests" },
          el("h3", { textContent: cap(labels.requestedBy) }),
          el("div", { className: "bill-start-requesters" }, ...reqRows),
        ),
      );
      side.classList.remove("no-requests");
    } else {
      side.classList.add("no-requests");
    }
    nodes.push(sponsoredCard());
    side.replaceChildren(...nodes);
  };

  const renderMiddle = (group) => {
    if (!group) {
      middle.replaceChildren();
      renderSide(null);
      return;
    }
    if (!group.items.some((item) => item.value === state.measure))
      state.measure =
        (group.items.find((item) => !item.blocked) ?? group.items[0])?.value ??
        "";

    const art = TOPIC_ART[group.id] ?? "city-hall-exterior";
    const hero = el(
      "div",
      { className: "bill-start-hero" },
      el("img", { src: `/art/backdrops/${art}__midday.jpg`, alt: "" }),
      el("h3", {
        textContent: cap(fill(labels.currentLawIn, { place: jurisdiction })),
      }),
    );

    const list = el("div", { className: "bill-start-measures" });
    const buttons = [];
    for (const item of group.items) {
      const row = makeButton(
        {
          className: "bill-start-measure",
          onclick: () => {
            if (state.measure === item.value) return;
            state.measure = item.value;
            for (const btn of buttons)
              btn.setAttribute("aria-pressed", String(btn === row));
            renderSide(item);
          },
        },
        el("span", {
          className: "bill-start-measure-name",
          textContent: item.label,
        }),
        el("span", {
          className: "bill-start-measure-status",
          textContent: item.status,
        }),
      );
      row.dataset.value = item.value;
      if (item.blocked) row.dataset.blocked = "true";
      row.setAttribute("aria-pressed", String(item.value === state.measure));
      buttons.push(row);
      list.append(row);
    }

    middle.replaceChildren(hero, list);
    renderSide(
      group.items.find((item) => item.value === state.measure) ??
        group.items[0],
    );
  };

  const catButtons = [];
  const catList = el("div", { className: "bill-start-cat-list" });
  for (const group of nonEmpty) {
    const btn = makeButton({
      className: "bill-start-cat",
      textContent: group.name,
      onclick: () => {
        if (state.category === group.id) return;
        state.category = group.id;
        for (const b of catButtons)
          b.setAttribute("aria-pressed", String(b === btn));
        renderMiddle(group);
      },
    });
    btn.dataset.category = group.id;
    btn.setAttribute("aria-pressed", String(group.id === state.category));
    catButtons.push(btn);
    catList.append(btn);
  }
  categories.replaceChildren(...(bodySwitcher ? [bodySwitcher] : []), catList);

  const activeGroup =
    nonEmpty.find((g) => g.id === state.category) ?? nonEmpty[0];
  renderMiddle(activeGroup);

  return el(
    "div",
    { className: "bill-start" },
    el("div", { className: "bill-start-grid" }, categories, middle, side),
    billsFooter({
      labels,
      active: "new",
      canNew: true,
      onPending,
      onNew,
    }),
  );
}
