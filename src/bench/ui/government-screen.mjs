// Politics -> Government screen: four horizontal bands (executive, chamber(s), recent votes,
// upcoming on local) with a dark left header and lighter body, plus bottom area tabs for home
// town, county (when present), home state, United States, and another state. Reads real records
// only and omits unsupported facts rather than fabricating them.
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { face as drawFace } from "./face.mjs";
import { select } from "./fields.mjs";
import { partyClass } from "./map.mjs";
import { plate } from "./plate.mjs";
import { prose } from "./text.mjs";
import { pager } from "./pager.mjs";
import { personCard } from "./person-card.mjs";
import { nameLink, seatNumbers, stripSection, rosterTitle } from "./strips.mjs";
import { capitalized } from "../../english/plain-words.mjs";

const TOWN_LEVELS = new Set(["city", "township"]);
const UPPER_KINDS = new Set([
  "legislature-upper",
  "us-senate",
  "legislature-unicameral",
]);
const LOWER_KINDS = new Set([
  "legislature-lower",
  "us-house",
  "us-house-delegate",
]);
const COUNCIL_INLINE_MAX = 7;
const RECENT_VOTES_SHOWN = 3;

function fill(text, values) {
  return Object.entries(values).reduce(
    (out, [k, v]) => out.replaceAll(`{${k}}`, String(v)),
    text ?? "",
  );
}

function band(className, headNodes, bodyNodes) {
  return el(
    "section",
    { className: `gov-band ${className}` },
    el("div", { className: "gov-band-head" }, ...headNodes.filter(Boolean)),
    el("div", { className: "gov-band-body" }, ...bodyNodes.filter(Boolean)),
  );
}

function lastNameOf(fullName) {
  const parts = String(fullName ?? "")
    .trim()
    .split(/\s+/);
  return parts[parts.length - 1] || fullName;
}

/** Order legislative chambers upper-first (Senate before House), preserving unicameral bodies. */
function orderedChambers(bodies) {
  const upper = bodies.filter((b) => UPPER_KINDS.has(b.kind));
  const lower = bodies.filter((b) => LOWER_KINDS.has(b.kind));
  const other = bodies.filter(
    (b) => !UPPER_KINDS.has(b.kind) && !LOWER_KINDS.has(b.kind),
  );
  return [...upper, ...lower, ...other];
}

/**
 * Build the Government screen inside Politics.
 * `state`: { area, otherState } controlled by the caller across redraws.
 */
export function governmentScreen({
  data,
  localMeta,
  states,
  homeState,
  area,
  otherState,
  controls,
  helpers,
  devPanels,
  onAreaChange,
  onOpenPerson,
  onOpenBill,
  onOpenStateRollCall,
  onOpenInsidePage,
  onLoadStateMembers,
  onLoadRollCall,
}) {
  const labels = controls.politics;
  const { dateWords, monthWords, policyLabel, termLabel, words, today } =
    helpers;
  const short = (iso) => dateWords(iso, { month: "short", year: today() });
  const isLocal = area === "town" || area === "county";
  const isFederal = area === "federal";

  const seatWords = (body, district) =>
    !district
      ? body.seats > 1
        ? labels.atLarge
        : ""
      : /^\d+$/.test(district)
        ? fill(labels.district, { n: Number(district) })
        : district;

  const splitSeatsNode = (body) => {
    const seats = body.chamberSeats ?? body.seats;
    const vacant = body.chamberVacant ?? body.vacant;
    const partyList = body.chamberParties ?? body.parties ?? [];
    const total = fill(labels.seatsTotal, { n: seats });
    const held =
      partyList.reduce((sum, p) => sum + p.seats, 0) || seats - vacant;
    const parts = partyList.length
      ? partyList.map((p) => ({
          party: p.party,
          seats: p.seats,
          label:
            (p.seats === 1 ? labels.partySingular : labels.partyPlural)?.[
              p.party
            ] ?? p.party,
        }))
      : [{ party: null, seats: held, label: labels.nonpartisan }];
    const unlisted = held - parts.reduce((sum, p) => sum + p.seats, 0);
    return seatNumbers(
      unlisted > 0 && partyList.length
        ? [...parts, { party: null, seats: unlisted, label: total }]
        : parts,
      vacant
        ? { count: vacant, label: fill(labels.vacantCount, { n: vacant }) }
        : null,
    );
  };

  // Filter local bodies/executives between town (city/township) and county.
  const areaBodies = isLocal
    ? data.legislative.filter((b) =>
        area === "county" ? b.level === "county" : TOWN_LEVELS.has(b.level),
      )
    : orderedChambers(data.legislative);

  const areaExecutives = isLocal
    ? data.executive.filter((e) =>
        area === "county" ? e.level === "county" : TOWN_LEVELS.has(e.level),
      )
    : data.executive;

  // ---- Inside page: See all chamber roster ----
  const openChamberRoster = (body) => {
    const totalSeats = body.chamberSeats ?? body.seats;
    const leaderIds = new Set((body.leaders ?? []).map((l) => l.cardId));
    const buildCards = (members, leaders = []) => [
      ...members
        .filter((m) => m.own)
        .map((m) =>
          personCard({
            name: m.name,
            line: seatWords(body, m.district),
            party: m.party,
            face: m.face,
            onOpen: () => onOpenPerson(m.cardId),
          }),
        ),
      ...leaders.map((l) => {
        const seated = members.find((m) => m.cardId === l.cardId);
        return personCard({
          name: l.name,
          line: termLabel(words(l.post)),
          party: l.party ?? seated?.party ?? null,
          face: seated?.face ?? l.face,
          onOpen: () => onOpenPerson(l.cardId),
        });
      }),
      ...members
        .filter((m) => !m.own && !leaderIds.has(m.cardId))
        .sort(
          (a, b) =>
            (a.party ?? "").localeCompare(b.party ?? "") ||
            a.name.localeCompare(b.name),
        )
        .map((m) =>
          personCard({
            name: m.name,
            line: seatWords(body, m.district),
            party: m.party,
            face: m.face,
            onOpen: () => onOpenPerson(m.cardId),
          }),
        ),
    ];

    onOpenInsidePage({
      title: body.name,
      aside: fill(labels.seatsTotal, { n: totalSeats }),
      build: async () => {
        const wrap = el("div", { className: "gov-roster-page" });
        const listHost = el("div", { className: "gov-roster-host" });
        const renderMembers = (members, leaders) => {
          const cards = buildCards(members, leaders);
          listHost.replaceChildren(
            cards.length
              ? pager({
                  items: cards,
                  render: (n) => n,
                  rows: 6,
                  columns: 3,
                  rowHeight: 68,
                  gap: 8,
                  className: "members-pager",
                })
              : prose(labels.vacant),
          );
        };
        if (isFederal && onLoadStateMembers) {
          let chosenState = homeState?.key ?? "";
          const picker = select({
            className: "gov-roster-state",
            label: labels.stateFilter,
            value: chosenState,
            options: states.map((s) => ({ value: s.key, label: s.name })),
            onChange: async (stKey) => {
              chosenState = stKey;
              const fetched = await onLoadStateMembers(stKey, body.kind);
              renderMembers(fetched, []);
            },
          });
          wrap.append(
            el(
              "div",
              { className: "gov-roster-bar" },
              splitSeatsNode(body),
              picker,
            ),
          );
        } else {
          wrap.append(
            el("div", { className: "gov-roster-bar" }, splitSeatsNode(body)),
          );
        }
        renderMembers(body.members ?? [], body.leaders ?? []);
        wrap.append(listHost);
        return [wrap];
      },
    });
  };

  // ---- Inside page: How they voted (recorded roll call) ----
  const openVoteRollCall = (vote) => {
    if (vote.openable && vote.billId) {
      onOpenBill(vote.billId);
      return;
    }
    if (vote.rollCall && vote.lawId) {
      onOpenStateRollCall(vote.lawId);
      return;
    }
    if (!vote.hasRollCall || !vote.billId || !vote.officeId || !onLoadRollCall)
      return;
    onOpenInsidePage({
      title: vote.title,
      aside: [
        vote.repealed
          ? labels.repealed
          : vote.passed
            ? labels.passed
            : labels.failed,
        short(vote.date),
      ]
        .filter(Boolean)
        .join(" · "),
      build: async () => {
        const call = await onLoadRollCall(vote.officeId, vote.billId);
        if (!call) return [prose(labels.noVotes)];
        const voterList = (voters) => {
          const line = el("p", { className: "roll-call-names" });
          voters.forEach((v, idx) => {
            if (idx) line.append(", ");
            line.append(nameLink(v.name, () => onOpenPerson(v.cardId)));
          });
          return line;
        };
        const nodes = [
          rosterTitle(
            call.title,
            [
              call.passed ? labels.passed : labels.failed,
              `${fill(labels.yesCount, { n: call.yesCount })}, ${fill(labels.noCount, { n: call.noCount })}`,
              dateWords(call.date),
            ]
              .filter(Boolean)
              .join(" · "),
          ),
        ];
        if (call.yes?.length) {
          nodes.push(
            stripSection(
              1,
              fill(labels.rollCallYes, { n: call.yes.length }),
              voterList(call.yes),
            ),
          );
        }
        if (call.no?.length) {
          nodes.push(
            stripSection(
              2,
              fill(labels.rollCallNo, { n: call.no.length }),
              voterList(call.no),
            ),
          );
        }
        return [el("div", { className: "gov-rollcall-page" }, ...nodes)];
      },
    });
  };

  // ---- Band 1: Executive (or elected county officers when no chief executive) ----
  const buildExecutiveBand = () => {
    const chiefOffice = areaExecutives.find((e) => e.chief);
    const chief = chiefOffice?.members?.[0] ?? null;
    if (chiefOffice && chief) {
      const vpOffice = isFederal
        ? areaExecutives.find((e) => e.kind === "vice-president")
        : null;
      const vp = vpOffice?.members?.[0] ?? null;

      const headNodes = [
        el("h3", {
          className: "gov-band-title",
          textContent: chiefOffice.title,
        }),
        chief.serviceStart
          ? el("p", {
              className: "gov-band-sub",
              textContent: `${labels.since} ${monthWords(chief.serviceStart)}`,
            })
          : null,
        isFederal && data.choosesPresident === false
          ? el("p", {
              className: "gov-band-note",
              textContent: capitalized(labels.notChosenHere),
            })
          : null,
      ];

      const bustBtn = makeButton(
        { className: "gov-exec-bust", "aria-label": chief.name },
        drawFace(chief.face, {
          shape: "bust",
          alt: chief.name,
          column: 152,
        }),
      );
      bustBtn.addEventListener("click", () => onOpenPerson(chief.cardId));

      const nameRow = el(
        "div",
        { className: "gov-exec-name-row" },
        nameLink(chief.name, () => onOpenPerson(chief.cardId)),
        ...(chief.age !== null && chief.age !== undefined
          ? [
              el("span", {
                className: "gov-exec-age",
                textContent: `, ${chief.age}`,
              }),
            ]
          : []),
      );

      const partyNode = chief.party
        ? el("p", {
            className: `gov-exec-party ${partyClass(chief.party)}`,
            textContent: chief.party,
          })
        : el("p", {
            className: "gov-exec-party party-none",
            textContent: labels.nonpartisan,
          });

      const metaLines = [];
      if (chief.spouse) {
        metaLines.push(
          el(
            "p",
            { className: "gov-exec-meta" },
            ...(chief.spouse.relation
              ? [`${capitalized(chief.spouse.relation)}: `]
              : []),
            nameLink(chief.spouse.name, () =>
              onOpenPerson(chief.spouse.personId),
            ),
          ),
        );
      }
      if (chief.pastOffice) {
        const formerWord = capitalized(
          fill(controls.runningMate.former, {
            office: chief.pastOffice.office,
          }),
        );
        const detail = [
          formerWord,
          chief.pastOffice.place,
          chief.pastOffice.year,
        ]
          .filter(Boolean)
          .join(", ");
        metaLines.push(
          el("p", { className: "gov-exec-meta", textContent: detail }),
        );
      }
      if (chief.endDate) {
        metaLines.push(
          el("p", {
            className: "gov-exec-meta",
            textContent: fill(labels.termEnds, {
              date: monthWords(chief.endDate),
            }),
          }),
        );
      }

      const bioCol = el(
        "div",
        { className: "gov-exec-bio" },
        nameRow,
        partyNode,
        ...metaLines,
      );

      const positions = (chief.positions ?? []).slice(0, 3);
      const posCol = positions.length
        ? el(
            "div",
            { className: "gov-exec-positions" },
            el("h4", {
              className: "gov-subhead",
              textContent: labels.partyStandsFor,
            }),
            el(
              "ul",
              { className: "gov-pos-list" },
              ...positions.map((p) =>
                el("li", {
                  className: "gov-pos-item",
                  textContent: `${p.position > 0 ? labels.standFor : labels.standAgainst} ${p.about}`,
                }),
              ),
            ),
          )
        : el("div", { className: "gov-exec-positions empty" });

      const vpCol = vp
        ? (() => {
            const card = makeButton(
              { className: `member-card gov-vp-card ${partyClass(vp.party)}` },
              drawFace(vp.face, { shape: "bust-small", alt: vp.name }),
              el(
                "span",
                { className: "gov-vp-text" },
                el("span", {
                  className: "gov-vp-role",
                  textContent: vpOffice.title,
                }),
                el("span", { className: "member-name", textContent: vp.name }),
              ),
            );
            card.addEventListener("click", () => onOpenPerson(vp.cardId));
            return el("div", { className: "gov-exec-vp" }, card);
          })()
        : null;

      return band(`gov-band-exec${vpCol ? " has-vp" : ""}`, headNodes, [
        el(
          "div",
          { className: "gov-exec-grid" },
          ...[bustBtn, bioCol, posCol, vpCol].filter(Boolean),
        ),
      ]);
    }

    // County or township with elected officers but no chief executive (real institutional structure).
    const officers = areaExecutives.flatMap((o) =>
      (o.members ?? []).map((m) => ({ office: o, member: m })),
    );
    if (!officers.length) return null;
    const cards = officers
      .slice(0, COUNCIL_INLINE_MAX)
      .map(({ office, member }) => {
        const btn = makeButton(
          {
            className: `member-card gov-council-member ${partyClass(member.party)}`,
          },
          drawFace(member.face, { shape: "bust-small", alt: member.name }),
          el("span", { className: "member-name", textContent: member.name }),
          el("span", { className: "member-line", textContent: office.title }),
        );
        btn.addEventListener("click", () => onOpenPerson(member.cardId));
        return btn;
      });
    return band(
      "gov-band-exec gov-band-officers",
      [
        el("h3", { className: "gov-band-title", textContent: labels.officers }),
        el("p", {
          className: "gov-band-sub",
          textContent: fill(labels.seatsTotal, { n: officers.length }),
        }),
      ],
      [el("div", { className: "gov-council-row" }, ...cards)],
    );
  };

  // ---- Band 2 (Local): Council / County board with lined-up busts & names ----
  const buildCouncilBand = (body) => {
    if (!body) return null;
    const total = body.seats;
    const members = body.members ?? [];
    const shown = members.slice(0, COUNCIL_INLINE_MAX);
    const hasMore = members.length > COUNCIL_INLINE_MAX;

    const headNodes = [
      el("h3", { className: "gov-band-title", textContent: body.name }),
      el("p", {
        className: "gov-band-sub",
        textContent: fill(labels.seatsTotal, { n: total }),
      }),
      body.parties?.length
        ? el("p", {
            className: "gov-band-note",
            textContent: body.parties
              .map((p) =>
                fill(labels.partyCount, {
                  n: p.seats,
                  party:
                    (p.seats === 1
                      ? labels.partySingular
                      : labels.partyPlural)?.[p.party] ?? p.party,
                }),
              )
              .join(" · "),
          })
        : el("p", {
            className: "gov-band-note",
            textContent: labels.nonpartisan,
          }),
      hasMore
        ? (() => {
            const btn = makeButton({
              className: "gov-see-all",
              textContent: capitalized(fill(labels.seeAll, { n: total })),
            });
            btn.addEventListener("click", () => openChamberRoster(body));
            return btn;
          })()
        : null,
    ];

    const cards = shown.map((m) => {
      const seatText = seatWords(body, m.district);
      const subText = [seatText, m.party].filter(Boolean).join(" · ");
      const btn = makeButton(
        { className: `member-card gov-council-member ${partyClass(m.party)}` },
        drawFace(m.face, { shape: "bust-small", alt: m.name }),
        el("span", { className: "member-name", textContent: m.name }),
        ...(subText
          ? [el("span", { className: "member-line", textContent: subText })]
          : []),
      );
      btn.addEventListener("click", () => onOpenPerson(m.cardId));
      return btn;
    });

    return band("gov-band-council", headNodes, [
      cards.length
        ? el("div", { className: "gov-council-row" }, ...cards)
        : prose(labels.vacant),
    ]);
  };

  // ---- Band 2 & 3 (State / Federal): Chamber band ----
  const buildChamberBand = (body) => {
    const total = body.chamberSeats ?? body.seats;
    const canSeeAll = (body.members?.length ?? 0) > 0 || isFederal;
    const seeAllBtn = canSeeAll
      ? (() => {
          const btn = makeButton({
            className: "gov-see-all",
            textContent: capitalized(fill(labels.seeAll, { n: total })),
          });
          btn.addEventListener("click", () => openChamberRoster(body));
          return btn;
        })()
      : el("p", {
          className: "gov-band-sub",
          textContent: fill(labels.seatsTotal, { n: total }),
        });

    // One house of two is named for what it is; a single body keeps its name.
    const chamberName =
      body.kind === "legislature-upper" || body.kind === "us-senate"
        ? labels.senateShort
        : LOWER_KINDS.has(body.kind)
          ? labels.houseShort
          : body.name;
    // No party on record says nothing: the line is left off.
    const partyWord = (party) =>
      party ? (labels.partySingular?.[party] ?? party) : null;
    const personNode = (who, role, facts) => {
      const card = makeButton(
        {
          className: `member-card gov-chamber-person ${partyClass(who.party)}`,
        },
        drawFace(who.face, { shape: "bust-small", alt: who.name }),
        el(
          "span",
          { className: "gov-person-text" },
          el("span", { className: "gov-person-role" }, role),
          el("span", { className: "member-name", textContent: who.name }),
          ...(facts
            ? [
                el("span", {
                  className: "gov-person-party",
                  textContent: facts,
                }),
              ]
            : []),
        ),
      );
      card.addEventListener("click", () => onOpenPerson(who.cardId));
      return card;
    };

    const headNodes = [
      el("h3", { className: "gov-band-title", textContent: chamberName }),
      seeAllBtn,
    ];

    // Zone 1: Party seat counts in large party colors
    const seatsZone = el(
      "div",
      { className: "gov-chamber-seats" },
      splitSeatsNode(body),
    );

    // Zone 2: Leader or Speaker
    const leader = body.leaders?.[0] ?? null;
    const leaderZone = el("div", { className: "gov-chamber-leader" });
    if (leader) {
      const seated = (body.members ?? []).find(
        (m) => m.cardId === leader.cardId,
      );
      leaderZone.append(
        personNode(
          {
            cardId: leader.cardId,
            name: leader.name,
            party: leader.party ?? seated?.party ?? null,
            face: seated?.face ?? leader.face,
          },
          termLabel(words(leader.post)),
          partyWord(leader.party ?? seated?.party),
        ),
      );
    }

    // Zone 3: the player's own member or members, said as theirs.
    const ownReps = data.state?.own
      ? (body.members ?? []).filter((m) => m.own).slice(0, 2)
      : [];
    const mine =
      chamberName === labels.senateShort
        ? labels.mySenator
        : chamberName === labels.houseShort
          ? labels.myRepresentative
          : fill(labels.myMember, {
              title: String(body.title ?? "").toLowerCase(),
            });
    const repsZone = el(
      "div",
      {
        className: `gov-chamber-reps${ownReps.length > 1 ? " pair" : ""}`,
      },
      ...ownReps.map((m) => {
        const seat =
          body.kind === "us-senate" ? "" : seatWords(body, m.district);
        return personNode(
          m,
          mine,
          [partyWord(m.party), seat].filter(Boolean).join(", "),
        );
      }),
    );

    return band("gov-band-chamber", headNodes, [
      el(
        "div",
        { className: "gov-chamber-grid" },
        seatsZone,
        leaderZone,
        repsZone,
      ),
    ]);
  };

  // ---- Band 3 (Local) / Band 4 (State & Federal): Recent votes ----
  const buildVotesBand = (bodies) => {
    const houses = new Map(
      bodies.map((b) => [
        b.name,
        UPPER_KINDS.has(b.kind) && b.kind !== "legislature-unicameral"
          ? labels.senateShort
          : LOWER_KINDS.has(b.kind)
            ? labels.houseShort
            : null,
      ]),
    );
    const houseOf = (name) => houses.get(name) ?? null;
    const combined = bodies
      .flatMap((b) =>
        (b.recentVotes ?? []).map((v) => ({ ...v, chamberName: b.name })),
      )
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
      .slice(0, RECENT_VOTES_SHOWN);

    const rows = combined.map((v) => {
      const canOpen = Boolean(v.openable || v.rollCall || v.hasRollCall);
      const verdict = v.repealed
        ? labels.repealed
        : v.passed
          ? labels.passed
          : labels.failed;
      // At home: how it came out. Above the town: which house, and the count.
      const result = fill(labels.voteResult, {
        by:
          isLocal || v.repealed ? verdict : (houseOf(v.chamberName) ?? verdict),
        yes: v.yes,
        no: v.no,
      });
      let note = "";
      if (isLocal && v.minority?.length) {
        const shown = v.minority.slice(0, 3).map(lastNameOf).join(", ");
        const extra = v.minority.length > 3 ? ` +${v.minority.length - 3}` : "";
        note = `${v.passed ? labels.no : labels.yes}: ${shown}${extra}`;
      } else if (!isLocal && v.ownVotes?.length) {
        const upper = houseOf(v.chamberName) === labels.senateShort;
        note = v.ownVotes
          .map((ov) =>
            fill(labels.ownVoted, {
              who:
                v.ownVotes.length > 1
                  ? lastNameOf(ov.name)
                  : upper
                    ? labels.mySenator
                    : labels.myRepresentative,
              vote: (ov.vote === "yes" ? labels.yes : labels.no).toLowerCase(),
            }),
          )
          .join(" · ");
      }
      let open = el("span", { className: "gov-vote-spacer" });
      if (canOpen) {
        open = makeButton({
          className: "gov-vote-open",
          textContent: labels.rollCallOpen,
        });
        open.addEventListener("click", () => openVoteRollCall(v));
      }
      return el(
        "div",
        { className: "gov-vote-row" },
        el("span", { className: "gov-vote-title", textContent: v.title }),
        el("span", { className: "gov-vote-date", textContent: short(v.date) }),
        el("span", { className: "gov-vote-verdict", textContent: result }),
        el("span", { className: "gov-vote-note", textContent: note }),
        open,
      );
    });

    return band(
      "gov-band-votes",
      [
        el("h3", {
          className: "gov-band-title",
          textContent: labels.recentVotes,
        }),
      ],
      [
        rows.length
          ? el("div", { className: "gov-votes-list" }, ...rows)
          : el("p", {
              className: "gov-empty-note",
              textContent: labels.noVotes,
            }),
      ],
    );
  };

  // ---- Band 4 (Local): Upcoming (dates left, bills up right) ----
  const buildUpcomingBand = (body) => {
    const comingWords = (item) =>
      item.kind === "meeting"
        ? labels.regularMeeting
        : item.kind === "bill"
          ? item.title || item.law
            ? fill(labels.billOnFloor, {
                number: item.number ?? "",
                title: item.title || policyLabel(item.law),
              })
            : (item.number ?? "")
          : (item.title ?? "");

    const allItems = [
      ...(body?.comingUp ?? []),
      ...areaExecutives.flatMap((e) => e.comingUp ?? []),
    ].sort((a, b) => a.date.localeCompare(b.date));

    const seen = new Set();
    const deduped = allItems.filter((i) => {
      const k = `${i.date}:${i.kind}:${i.number ?? i.title ?? ""}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

    const dateItems = deduped.filter((i) => i.kind !== "bill").slice(0, 3);
    const billItems = deduped.filter((i) => i.kind === "bill").slice(0, 3);

    const rowOf = (item, clickable) => {
      const text = comingWords(item);
      if (clickable && item.billId) {
        const btn = makeButton(
          { className: "gov-upcoming-row openable" },
          el("span", {
            className: "gov-upcoming-when",
            textContent: short(item.date),
          }),
          el("span", { className: "gov-upcoming-text", textContent: text }),
        );
        btn.addEventListener("click", () => onOpenBill(item.billId));
        return btn;
      }
      return el(
        "div",
        { className: "gov-upcoming-row" },
        el("span", {
          className: "gov-upcoming-when",
          textContent: short(item.date),
        }),
        el("span", { className: "gov-upcoming-text", textContent: text }),
      );
    };

    const hasAny = dateItems.length > 0 || billItems.length > 0;
    const bodyNode = hasAny
      ? el(
          "div",
          { className: "gov-upcoming-grid" },
          el(
            "div",
            { className: "gov-upcoming-col" },
            ...dateItems.map((i) => rowOf(i, false)),
          ),
          el(
            "div",
            { className: "gov-upcoming-col" },
            ...billItems.map((i) => rowOf(i, true)),
          ),
        )
      : el("p", {
          className: "gov-empty-note",
          textContent: labels.nothingComing,
        });

    return band(
      "gov-band-upcoming",
      [
        el("h3", {
          className: "gov-band-title",
          textContent: capitalized(labels.upcoming),
        }),
      ],
      [bodyNode],
    );
  };

  // ---- Assemble the 4 bands for the selected area ----
  const bands = [];
  const localEmpty =
    isLocal && areaBodies.length === 0 && areaExecutives.length === 0;

  if (localEmpty) {
    bands.push(
      el(
        "div",
        { className: "gov-empty-plate" },
        plate(
          null,
          prose(
            fill(labels.noLocalGovernment, {
              state: homeState?.name ?? "",
            }),
          ),
        ),
      ),
    );
  } else if (isLocal) {
    const execBand = buildExecutiveBand();
    if (execBand) bands.push(execBand);
    const council = areaBodies[0] ?? null;
    if (council) bands.push(buildCouncilBand(council));
    bands.push(buildVotesBand(areaBodies));
    bands.push(buildUpcomingBand(council));
  } else {
    const execBand = buildExecutiveBand();
    if (execBand) bands.push(execBand);
    for (const chamber of areaBodies.slice(0, 2)) {
      bands.push(buildChamberBand(chamber));
    }
    bands.push(buildVotesBand(areaBodies));
  }

  // ---- Bottom area tabs (actual home town, county, state, United States, Another state) ----
  const townLabel =
    localMeta?.townName || data.placeNames?.town || controls.levels?.local;
  const countyLabel = localMeta?.countyName || data.placeNames?.county || null;
  const stateLabel =
    homeState?.name || data.placeNames?.state || labels.ownState;
  const nationLabel = controls.metrics.nation;
  const anotherLabel = capitalized(labels.anotherState);

  const areaTab = (key, label, levelAttr) => {
    const active = area === key;
    const btn = makeButton({
      className: `tab gov-area-tab${active ? " on" : ""}`,
      textContent: label,
      "aria-pressed": active ? "true" : "false",
    });
    btn.dataset.area = key;
    if (levelAttr) btn.dataset.level = levelAttr;
    btn.addEventListener("click", () => onAreaChange(key, ""));
    return btn;
  };

  const otherStateOptions = states
    .filter((s) => s.key !== homeState?.key)
    .map((s) => ({ value: s.key, label: s.name }));

  const anotherStateSelect = select({
    className: `gov-area-other${area === "other" ? " on" : ""}`,
    label: anotherLabel,
    value: area === "other" ? otherState : "",
    options: [{ value: "", label: anotherLabel }, ...otherStateOptions],
    onChange: (stKey) => {
      if (!stKey) {
        onAreaChange("state", "");
      } else {
        onAreaChange("other", stKey);
      }
    },
  });

  const footer = el(
    "nav",
    { className: "gov-area-tabs" },
    areaTab("town", townLabel, "local"),
    ...(countyLabel ? [areaTab("county", countyLabel, null)] : []),
    areaTab("state", stateLabel, "state"),
    areaTab("federal", nationLabel, "federal"),
    anotherStateSelect,
  );

  return el(
    "div",
    {
      className: `government-screen${isLocal ? " gov-local" : " gov-wide"}`,
    },
    el("div", { className: "gov-bands" }, ...bands),
    footer,
    ...(devPanels ? [el("div", { className: "gov-dev-wrap" }, devPanels)] : []),
  );
}
