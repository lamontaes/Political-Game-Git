import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { factRow } from "./list-row.mjs";
import { face } from "./face.mjs";
import { chooseTab } from "./tab.mjs";
import { box, title, list, places, page } from "./politics-pages.mjs";

const weekday = (iso) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: "UTC",
  });

const fill = (pattern, values) =>
  Object.entries(values).reduce(
    (text, [k, v]) => text.replaceAll("{" + k + "}", v),
    pattern,
  );

export function partiesPage({
  gov,
  bodies,
  controls,
  destinations = [],
  visit,
  state,
  open,
  join,
  policyLabel,
  dateWords,
  invitations = [],
  answer,
}) {
  const words = controls.politics,
    w = words.board,
    member = gov.party?.member;
  const names = [
    ...new Set([
      ...gov.parties.map((p) => p.party),
      ...(gov.party?.parties ?? []).map((p) => p.name),
      ...(member ? [member.name] : []),
    ]),
  ];
  if (!names.length) return box("record-empty", words.noParties);
  if (!names.includes("Independent")) names.push("Independent");
  // The country is named as the country, not by the chamber its seat is in.
  const levels = places(
    gov,
    bodies,
    bodies.map((b) => b.level),
  ).map(([k, name]) => [k, k === "federal" ? controls.metrics.nation : name]);
  if (!levels.some(([k]) => k === state.level)) state.level = levels[0]?.[0];
  // A party that has asked the player to a meeting opens first.
  if (!names.includes(state.party)) {
    state.party =
      [invitations[0]?.party, member?.name].find((name) =>
        names.includes(name),
      ) ?? names[0];
  }
  const panel = box("party-grid");
  const board = page(
    "parties-screen",
    panel,
    levels,
    state.level,
    words,
    (key) => {
      state.level = key;
      chooseTab(board, "level", key);
      draw();
    },
  );
  const count = (body, name) =>
    body.parties.find((p) => p.party === name)?.seats ?? 0;
  const total = (name) =>
    gov.parties.find((p) => p.party === name)?.seats.length ?? 0;
  const here = (name) => {
    const body = bodies.find((b) => b.level === state.level);
    const n = body ? count(body, name) : 0;
    if (n) return fill(w.count, { n, body: body.name });
    return total(name) ? fill(w.inOfficeHere, { n: total(name) }) : w.nobody;
  };
  // The strongest parties here first, as the page is read.
  names.sort((a, b) => total(b) - total(a));
  const leaderLabel = {
    county: w.theCounty,
    state: w.theState,
    federal: w.theCountry,
  };
  // A party whose own name already says party gets no second one.
  const full = (name) =>
    words.partyPlural[name] && name === "Independent"
      ? words.partyPlural[name]
      : /\b(party|partido)\b/i.test(name)
        ? name
        : fill(w.party, { name });
  function portrait(person, role) {
    const button = makeButton(
      { className: "party-person", onclick: () => open(person.cardId) },
      face(person.face, { shape: "bust-small" }),
      box(
        "party-name",
        el("b", { textContent: person.name }),
        el("span", { textContent: role }),
      ),
    );
    return button;
  }
  const draw = () => {
    const name = state.party;
    const facts = gov.partyFacts?.[name.trim().toLowerCase()];
    const held = gov.parties.find((p) => p.party === name)?.seats ?? [];
    const shown = levels.flatMap(([k]) => bodies.filter((b) => b.level === k));
    const entries = names.map((n) => [n, full(n), here(n)]);
    const menu = list("party", entries, name, (key) => {
      state.party = key;
      draw();
      panel
        .querySelector(".roster-row[aria-pressed=true]")
        .focus({ preventScroll: true });
    });
    const membership = box("party-membership roster-page", title(w.membership));
    if (member) {
      const line = box(
        "party-tie",
        fill(controls.party.registered, {
          party: member.name,
          date: dateWords(member.since),
        }),
      );
      Object.assign(line.dataset, {
        tieId: member.tieId,
        partyId: member.partyId,
      });
      membership.append(line);
    }
    if (member?.name !== name) {
      const option = gov.party?.parties.find((p) => p.name === name);
      if (option?.canAsk && option.leaderId)
        membership.append(
          makeButton({
            className: "action primary",
            textContent: controls.party.join + " " + name,
            onclick: async (e) => {
              const button = e.currentTarget;
              button.disabled = true;
              try {
                await join(option.id);
              } finally {
                button.disabled = false;
              }
            },
          }),
        );
    }
    // One each: the town's party chair, then the party's first chamber leader
    // at the county, the state and the country.
    const leaders = [];
    if (facts?.chair) leaders.push(portrait(facts.chair, levels[0][1]));
    for (const level of ["county", "state", "federal"]) {
      if (level === levels[0]?.[0] && facts?.chair) continue;
      const leader = shown
        .filter((body) => body.level === level)
        .flatMap((body) =>
          body.leaders.filter((l) =>
            body.members.some((m) => m.cardId === l.cardId && m.party === name),
          ),
        )[0];
      if (leader) leaders.push(portrait(leader, leaderLabel[level]));
    }
    const banner = box(
      "party-banner",
      title(leaders.length ? w.leadership : words.inOffice),
      box(
        "party-faces",
        ...(leaders.length
          ? leaders
          : held.slice(0, 4).map((s) => portrait(s, s.title))),
      ),
    );
    if (!leaders.length && !held.length) banner.append(words.noHolders);
    const seats = box("party-seats", factRow(w.seats, w.now));
    const people = box("party-people");
    function showHolders(label, persons) {
      const back = makeButton({
        className: "action",
        textContent: w.seats,
        onclick: () => people.replaceWith(seats),
      });
      people.replaceChildren(
        back,
        title(label),
        ...persons.map((p) => portrait(p, p.title ?? label)),
      );
      seats.replaceWith(people);
      back.focus();
    }
    // A place with no such seat (a territory has no senator) has no row.
    for (const body of shown.filter((b) => b.seats > 0)) {
      // A federal body lists the home delegation. Its denominator is not the whole chamber.
      const label =
        body.level === "federal" && gov.homeState
          ? fill(w.delegation, { name: gov.homeState.name, body: body.title })
          : body.name;
      const line = factRow(
        el("div", { textContent: label }),
        fill(w.of, { count: count(body, name), total: body.seats }),
      );
      const members = body.members.filter((m) => m.party === name);
      seats.append(
        members.length
          ? makeButton(
              {
                className: "party-count",
                onclick: () => showHolders(label, members),
              },
              line,
            )
          : line,
      );
    }
    if (held.length)
      seats.append(
        makeButton({
          className: "action",
          textContent: words.inOffice,
          onclick: () => showHolders(name, held),
        }),
      );
    const positions = box(
      "party-positions",
      title(fill(w.prioritiesIn, { town: levels[0]?.[1] ?? "" })),
    );
    for (const s of facts?.standsFor ?? [])
      positions.append(
        box(
          "priority",
          el("b", {
            textContent: s.favors ? w.favors : w.opposes,
          }),
          " ",
          s.said ?? policyLabel(s.question),
        ),
      );
    if (!facts?.standsFor.length) positions.append(words.partyNone);
    const meetsOn = (iso) => weekday(iso) + ", " + dateWords(iso);
    const invited = invitations.find((row) => row.party === name);
    const date = invited?.date ?? facts?.nextMeeting;
    const next = box(
      "party-next",
      title(w.next),
      el("b", { textContent: date ? meetsOn(date) : words.partyNone }),
    );
    const option = gov.party?.parties.find((p) => p.name === name);
    const hall = destinations.find(
      (d) => option && d.organizationId === option.organizationId,
    );
    if (hall?.name) next.append(el("span", { textContent: hall.name }));
    if (invited && invited.answer !== "asked")
      next.append(
        el("span", { textContent: controls.askAnswers[invited.answer] }),
      );
    const reply = (move, textContent) =>
      makeButton({
        className: "action",
        textContent,
        onclick: async (e) => {
          const buttons =
            e.currentTarget.parentElement.querySelectorAll("button");
          for (const button of buttons) button.disabled = true;
          try {
            await answer(invited.id, move);
          } finally {
            for (const button of buttons) button.disabled = false;
          }
        },
      });
    const acts = box("party-acts");
    if (invited && invited.answer === "asked")
      acts.append(
        reply("agree", w.going),
        reply("decline", controls.partyInvite.no),
      );
    if (hall)
      acts.append(
        makeButton({
          className: "action primary",
          textContent: w.visit,
          onclick: () => visit(hall.organizationId),
        }),
      );
    if (acts.childElementCount) next.append(acts);
    if (facts) next.append(factRow(words.partyMembers, String(facts.members)));
    panel.replaceChildren(
      box(
        "party-side",
        menu,
        ...(membership.childElementCount > 1 ? [membership] : []),
      ),
      banner,
      seats,
      box("party-info", positions, next),
    );
  };
  draw();
  return board;
}
