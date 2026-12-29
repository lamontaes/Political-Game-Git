/* global URLSearchParams */
import { el } from "./dom.mjs";
import { face } from "./face.mjs";
import { makeButton } from "./button.mjs";
import { pickRow, pickHead } from "./list-row.mjs";
import { tallyOf } from "./meeting-item.mjs";
import { dateWords, timeWords } from "../../english/plain-words.mjs";

const box = (className, ...nodes) =>
  el("div", { className }, ...nodes.filter(Boolean));
const btn = (textContent, onclick, className = "action") =>
  makeButton({ textContent, onclick, className });
const join = (...a) => a.filter(Boolean).join(" · ");
const open = (i) => !i.takenUp && i.status === "drafted";

export function councilScreen(
  ctx,
  scene,
  selected,
  choose,
  act,
  read,
  visit,
  after,
) {
  const { controls: c, $ } = ctx,
    w = c.meeting,
    s = c.billStage;
  const { items, members = [], people = [] } = scene;
  const aside = scene.agendaReply ?? scene.firstAgenda;
  const item =
    items.find((i) => i.billId === (selected ?? aside?.billId)) ??
    items.find(open) ??
    items[0];

  // A count reads as the drawing has it: "Passed", "3 to 2".
  const outcome = (i) => {
    const carried = [
      "enacted",
      "signed",
      "overridden",
      "awaiting-signature",
    ].includes(i.status);
    return c.floor.status[carried ? "passed" : i.status];
  };
  const count = (i) => {
    const n = tallyOf(i.votes);
    return w.tally.replace("{yes}", n.yes ?? 0).replace("{no}", n.no ?? 0);
  };
  const status = (i) => {
    if (!i.votes.length) return open(i) ? "" : c.floor.status[i.status];
    return `${outcome(i)}, ${count(i)}`;
  };

  // An evening meeting is tonight's, as the drawing heads it.
  const agenda = box(
    "panel pick-list cm-list",
    pickHead(scene.startMinute >= 17 * 60 ? w.tonight : c.calendar.today),
  );
  for (const i of items) {
    const active = i === item;
    const row = pickRow({
      label: i.title || i.number,
      aside: status(i) || (active ? c.bill.open : ""),
    });
    row.setAttribute("aria-pressed", String(active));
    row.onclick = () => (active ? read(i.billId) : choose(i.billId));
    agenda.append(row);
  }
  if (!item) agenda.append(w.emptyAgenda);

  const rail = box("panel cm-rail"),
    main = box("cm-main");
  const page = box(
    "council",
    box(
      "cm-left",
      box(
        "panel cm-clock",
        el("b", {}, scene.title),
        join(dateWords(scene.date), timeWords(scene.startMinute)),
      ),
      agenda,
    ),
    rail,
    box("panel cm-base"),
    main,
  );

  /** No talk box, and Leave stands on the agenda panel. */
  const quiet = () => {
    page.querySelector(".cm-base").remove();
    main.remove();
    page.classList.add("cm-quiet");
  };

  const billId = item?.billId,
    votes = item?.votes ?? [],
    roll = votes.length > 0;
  const send = (route, fields) =>
    act(
      "/api/meeting/" +
        route +
        "?" +
        new URLSearchParams({ meetingId: scene.id, billId, ...fields }),
      billId,
    );
  const person = (m) =>
    people.find((p) => p.personId === m.key.replace(/^official:/, ""));
  const seat = (m, label) => {
    const p = person(m);
    const body = [
      m.face && face(m.face, { shape: "bust-small" }),
      el("b", {}, m.short ?? m.name),
      box("cm-small", label),
    ].filter(Boolean);
    // A member the room's strip of faces left out still opens their card.
    const who = p ?? {
      personId: m.key.replace(/^official:/, ""),
      name: m.name,
      talkable: false,
    };
    return m.you
      ? box("cm-member", ...body)
      : makeButton(
          { className: "cm-member", onclick: () => visit(who) },
          ...body,
        );
  };

  const positions = box("cm-people"),
    estimate = box("cm-small");
  // Under each name, what they have said on this item: their vote once cast,
  // else what they told you, else what they said from their seat.
  function stated(stage) {
    const sides = new Map(stage?.told?.map((t) => [t.memberId, t.side]));
    positions.replaceChildren(
      ...members.map((m) => {
        const cast = votes.find((v) => v.memberKey === m.key)?.vote;
        const told = { for: w.yes, against: w.no }[sides.get(m.key)];
        const remark = item?.remarks.find((r) => r.name === m.name);
        const said = cast
          ? cast === "absent"
            ? c.billPage.notVoting
            : w[cast]
          : (told ?? (remark && (remark.position > 0 ? w.yes : w.no)));
        const node = seat(
          m,
          said ?? (m.you ? c.results.you : c.whereIStand.silent),
        );
        if (!said && !m.you) node.classList.add("cm-silent");
        return node;
      }),
    );
    if (scene.seated && stage?.aide?.heard > 0) {
      estimate.textContent = s["aide-" + stage.aide.outlook];
      estimate.title = s.aideCaveat;
    }
  }
  const heading = el("h3", { className: "cm-heading", textContent: w.stated });
  stated();
  if (!item) {
    rail.append(heading, positions);
    quiet();
    return page;
  }

  rail.append(heading, estimate, positions);
  ctx
    .api("/api/bill/stage?billId=" + encodeURIComponent(billId))
    .then((data) => {
      if (
        data?.id === billId &&
        data.status === item.status &&
        Array.isArray(data.told)
      )
        stated(data);
    })
    // Without it the names still carry their votes and remarks.
    .catch((error) => globalThis.console.error(error));

  const head = box("cm-small", join(item.number, item.sponsor));
  const pane = box("cm-pane", head);
  const actions = box("meeting-acts");
  const member =
    aside?.billId === billId && members.find((m) => m.key === aside.personId);
  if (member) {
    main.append(box("cm-speaker", seat(member, member.title)));
    pane.append(
      box("speech", aside.opening ?? aside.text),
      box(
        "replies",
        ...(aside.choices ?? []).map(({ choice, text }) =>
          btn(
            text || $("talk-silent").textContent.trim(),
            () => send("first", { personId: member.key, choice }),
            "reply",
          ),
        ),
      ),
    );
  }
  // A finished item's result stands along the bottom: the count, then who voted
  // which way, in place of the strip at the top.
  const decided = !member && (roll || !open(item));
  if (decided) {
    const next = items.find(open);
    main.append(
      box(
        "cm-result",
        roll ? outcome(item) : c.floor.status[item.status],
        roll && box("cm-small", count(item)),
        next &&
          btn(c.time.continue, () => choose(next.billId), "action primary"),
      ),
    );
    for (const k of ["yes", "no", "abstain"]) {
      const voted = members.filter((m) =>
        votes.some((v) => v.memberKey === m.key && v.vote === k),
      );
      if (voted.length)
        main.append(
          box(
            "cm-group",
            box("cm-small", w[k]),
            box(
              "cm-people",
              ...voted.map((m) => seat(m, m.you ? c.results.you : "")),
            ),
          ),
        );
    }
    if (roll) rail.remove();
  }
  for (const side of [true, false]) {
    const names = item.remarks
      .filter((r) => r.position > 0 === side)
      .map((r) => r.name);
    if (names.length)
      pane.append(
        box(
          "meeting-remarks",
          join(side ? w.spokeFor : w.spokeAgainst, names.join(", ")),
        ),
      );
  }
  for (const m of members)
    if (item.talkAfter?.includes(m.key))
      actions.append(btn(m.name, () => after(m.key, billId)));
  if (open(item)) {
    if (scene.seated)
      for (const vote of ["yes", "no", "abstain", "own"])
        actions.append(btn(w[vote], () => send("item", { vote })));
    for (const position of ["for", "against"])
      actions.append(
        btn(position === "for" ? w.speakFor : w.speakAgainst, () =>
          send("speak", { position }),
        ),
      );
  }
  pane.append(actions);
  // The talk box stands only while somebody is talking; otherwise the item and
  // what you can do about it are on the agenda panel.
  if (member) main.append(pane);
  else if (decided) agenda.append(pane);
  else {
    agenda.append(pane);
    quiet();
  }
  return page;
}
