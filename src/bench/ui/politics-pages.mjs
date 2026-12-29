import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { pickRow, factRow } from "./list-row.mjs";
import { face } from "./face.mjs";
import { tabBar, chooseTab } from "./tab.mjs";
import { ALL, filterLaws, levelChoices } from "./issue-filter.mjs";
import { recordStand } from "./where-i-stand-screen.mjs";

const box = (className, ...children) => el("div", { className }, ...children);
const title = (textContent) => el("h3", { textContent });
const fill = (pattern, values) =>
  Object.entries(values).reduce(
    (text, [k, v]) => text.replaceAll("{" + k + "}", v),
    pattern,
  );

function choices(attr, rows, active, onPick) {
  return tabBar({
    attr,
    active,
    tabs: rows.map(([key, label]) => ({
      key,
      label,
      onSelect: () => onPick(key),
    })),
  });
}
function list(attr, entries, active, select) {
  const out = box("pick-list roster");
  for (const [key, label, aside] of entries) {
    const button = pickRow({ label, aside, className: "roster-row" });
    button.dataset.key = key;
    button.dataset[attr] = key;
    button.setAttribute("aria-pressed", String(active === key));
    button.onclick = () => {
      for (const row of out.querySelectorAll(".roster-row"))
        row.setAttribute("aria-pressed", String(row === button));
      select(key);
    };
    out.append(button);
  }
  return out;
}

// Both pages use the same places, in order from the player's home out.
function places(gov, bodies, levels) {
  const names = new Map(
    gov.law.flatMap((law) =>
      law.levels
        .filter((l) => l.government)
        .map((l) => [l.level, l.government]),
    ),
  );
  for (const body of bodies) {
    if (body.level === "federal" || body.level === "state") continue;
    if (body.government) names.set(body.level, body.government);
  }
  for (const seat of gov.seats)
    if (!names.has(seat.level) && seat.government)
      names.set(seat.level, seat.government);
  const rank = (k) =>
    k === "federal" ? 3 : k === "state" ? 2 : k === "county" ? 1 : 0;
  return [...names]
    .filter(([k]) => levels.includes(k))
    .sort(([a], [b]) => rank(a) - rank(b));
}
function page(kind, content, levels, chosen, labels, change, ...extras) {
  const footer = box(
    "politics-places",
    choices(
      "level",
      [[ALL, labels.issueFilter.all], ...levels],
      chosen,
      change,
    ),
    ...extras,
  );
  return box("politics-page " + kind, content, footer);
}

export function partiesPage({
  gov,
  bodies,
  controls,
  office,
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
  const levels = places(
    gov,
    bodies,
    bodies.map((b) => b.level),
  );
  if (!levels.some(([k]) => k === state.level)) state.level = ALL;
  // A party that has asked the player to a meeting opens first.
  if (!names.includes(state.party))
    state.party = invitations[0]?.party ?? member?.name ?? names[0];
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
  const full = (name) =>
    words.partyPlural[name] && name === "Independent"
      ? words.partyPlural[name]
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
    const shown = bodies.filter(
      (b) => state.level === ALL || b.level === state.level,
    );
    const entries = names.map((n) => [
      n,
      full(n),
      shown.length
        ? fill(w.count, { n: count(shown[0], n), body: shown[0].name })
        : null,
    ]);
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
    } else {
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
    const leaders = [];
    if (facts?.chair) leaders.push(portrait(facts.chair, words.partyChair));
    for (const body of bodies) {
      for (const leader of body.leaders) {
        if (
          body.members.some(
            (m) => m.cardId === leader.cardId && m.party === name,
          )
        )
          leaders.push(portrait(leader, body.name));
      }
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
    for (const body of shown) {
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
    const positions = box("party-positions", title(w.priorities));
    for (const s of facts?.standsFor ?? [])
      positions.append(
        box(
          "priority",
          el("b", {
            textContent: s.favors ? words.partyFavors : words.partyOpposes,
          }),
          " ",
          s.said ?? policyLabel(s.question),
        ),
      );
    if (!facts?.standsFor.length) positions.append(words.partyNone);
    const when = el("span", {
      textContent: facts?.nextMeeting
        ? dateWords(facts.nextMeeting)
        : words.partyNone,
    });
    const next = box("party-next", title(w.next), when);
    if (office && member?.name === name)
      next.append(
        makeButton({
          className: "action primary",
          textContent: w.visit,
          onclick: () => visit(office.organizationId),
        }),
      );
    // Asked to this meeting: the yes and the no sit on the date's own line.
    const invited = invitations.find((row) => row.party === name);
    if (invited && invited.answer !== "asked") {
      when.replaceWith(
        factRow(dateWords(invited.date), controls.askAnswers[invited.answer]),
      );
    } else if (invited) {
      const reply = (move, textContent) =>
        makeButton({
          className: move === "agree" ? "action primary" : "action",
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
      when.replaceWith(
        box(
          "party-invite",
          el("span", { textContent: dateWords(invited.date) }),
          reply("agree", controls.calendar.attend),
          reply("decline", controls.partyInvite.no),
        ),
      );
    }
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

const artwork = {
  fiscal: "bank-lobby",
  "housing-land-use": "apartment-starter-living",
  "labor-workforce": "factory-floor",
  "labor-commerce": "factory-exterior",
  "health-human-services": "hospital-lobby",
  education: "school-exterior",
  "justice-public-safety": "county-courthouse",
  "environment-energy": "park",
  "business-commerce": "downtown-sidewalk",
  "agriculture-natural-resources": "farm-field",
  "technology-privacy": "public-library",
  "transportation-infrastructure": "train-platform",
  "civil-family-community": "apartment-kitchen",
  "government-operations": "city-hall-exterior",
};

function stance(race, law, controls, post) {
  const id = race.filing.id;
  const w = controls.politics.board;
  const position = () =>
    String(
      race.campaign.platform.find((s) => s.question === law.series)?.position ??
        0,
    );
  const bar = choices(
    "position",
    [
      ["1", w.for],
      ["-1", w.against],
      ["0", w.unset],
    ],
    position(),
    async (key) => {
      if (key === position()) return;
      const buttons = bar.querySelectorAll("button");
      for (const button of buttons) button.disabled = true;
      try {
        const saved = await recordStand(post, id, law.series, Number(key));
        race.campaign.platform = saved.platform;
        chooseTab(bar, "position", position());
      } finally {
        for (const button of buttons) button.disabled = false;
      }
    },
  );
  return box("issue-stance", title(controls.whereIStand.title), bar);
}

export function issuesPage({
  gov,
  controls,
  bodies,
  races,
  post,
  state,
  groupOf,
  policyLabel,
  valueText,
  lawPage,
}) {
  const labels = controls.politics,
    fw = labels.issueFilter;
  const levels = places(gov, bodies, levelChoices(gov.law));
  const nameOf = (law) =>
    law.said
      ? law.said[0].toUpperCase() + law.said.slice(1)
      : policyLabel(law.series);
  if (!levels.some(([key]) => state.level === key)) state.level = ALL;
  const content = box("issues-subjects");
  const force = choices(
    "force",
    [
      [ALL, fw.all],
      ["in", fw.inForce],
      ["not", fw.notInForce],
    ],
    state.force,
    (key) => {
      state.force = key;
      chooseTab(force, "force", key);
      draw();
    },
  );
  const screen = page(
    "issues-screen",
    content,
    levels,
    state.level,
    labels,
    (key) => {
      state.level = key;
      chooseTab(screen, "level", key);
      draw();
    },
    force,
  );
  function draw() {
    const laws = filterLaws(gov.law, { ...state, subject: ALL }, groupOf);
    const groups = [...new Set(laws.map((l) => groupOf(l.series)))];
    const order = Object.keys(labels.issueGroups);
    groups.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    if (!groups.length) {
      content.replaceChildren(box("record-empty", fw.none));
      return;
    }
    if (!groups.includes(state.subject)) state.subject = groups[0];
    const main = box("issues-laws");
    const subject = list(
      "subject",
      groups.map((k) => [k, labels.issueGroups[k]]),
      state.subject,
      (key) => {
        state.subject = key;
        showLaws();
      },
    );
    content.replaceChildren(subject, main);
    function showLaws() {
      const rows = laws
        .filter((l) => groupOf(l.series) === state.subject)
        .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
      if (!rows.some((l) => l.series === state.series))
        state.series = rows[0].series;
      const right = box("issue-detail");
      const menu = list(
        "series",
        rows.map((l) => [l.series, nameOf(l), valueText(l, state.level)]),
        state.series,
        (key) => {
          state.series = key;
          showLaw();
        },
      );
      const art = artwork[state.subject] ?? "city-hall-exterior";
      const picture = () =>
        el("img", { src: "/art/backdrops/" + art + "__midday.jpg", alt: "" });
      main.replaceChildren(menu, right);
      if (rows.length <= 5) {
        menu.prepend(picture());
        right.classList.add("compact-art");
      }
      function showLaw() {
        const law = rows.find((l) => l.series === state.series);
        const hero = box(
          "issue-hero",
          ...(rows.length > 5
            ? [picture()]
            : [
                el("img", {
                  src: "/art/backdrops/county-courthouse__midday.jpg",
                  alt: "",
                }),
              ]),
          title(nameOf(law)),
        );
        const detail = box("issue-record");
        right.replaceChildren(hero, detail);
        // Only a uniquely identified, eligible filing can speak for the player.
        const eligible = races.filter((r) =>
          r.stands.some((s) => s.question === law.series),
        );
        if (eligible.length === 1)
          right.append(stance(eligible[0], law, controls, post));
        // A late response can only fill its own selection, even after switching subjects.
        lawPage(law).then((nodes) => detail.replaceChildren(...nodes));
      }
      showLaw();
    }
    showLaws();
  }
  draw();
  return screen;
}
