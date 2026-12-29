/* global URLSearchParams */
// Moved out of src/bench/play.mjs by scripts/screens/split-client.mjs: personCardNode takes the page's context first.
import { sharedSaid, dotRows } from "./strips.mjs";
import { el, viewHeight } from "./dom.mjs";
import { face as drawFace } from "./face.mjs";
import { personCard } from "./person-card.mjs";
import { capitalized, dateWords } from "../../english/plain-words.mjs";
import { devModeOn } from "./dev-setting.mjs";
import { devMemorySection } from "./dev-memory.mjs";
import { devRecordsSection } from "./dev-records.mjs";
import { devPersonSection } from "./dev-person.mjs";
import { devViewNodes } from "./dev-views.mjs";

export async function personCardNode(
  ctx,
  person,
  stillWanted = () => true,
  openOther = (other) => ctx.showPerson(other),
) {
  const c = await ctx.api(
    `/api/known?${new URLSearchParams({ id: ctx.me.id, other: person.personId })}`,
  );
  await ctx.controlsReady;
  if (!stillWanted()) return null;
  const labels = ctx.controls.person;
  const known = c.publicKnowledge;
  const stance = ctx.voteWords();
  const sub = [c.toMe && capitalized(c.toMe), c.age]
    .filter((part) => part !== null && part !== undefined && part !== "")
    .join(", ");
  // Who they are, as rows from their records, with what is public of them.
  const background = [
    ...(c.summary ?? []),
    ...(known
      ? [
          ["party", known.party],
          // The office's own row already says since when.
          [
            "since",
            (c.summary ?? []).some((row) =>
              row.value.includes(
                labels.sinceYear.replace(
                  "{year}",
                  String(known.serviceStart).slice(0, 4),
                ),
              ),
            )
              ? null
              : ctx.dateOrValue(known.serviceStart),
          ],
          ["votes", known.votesOnRecord],
          ["sponsored", known.lawsSponsored],
          ["signed", known.lawsSigned],
        ]
          .filter(([, value]) => value !== null && value !== undefined && value)
          .map(([key, value]) => ({
            label: labels.publicRecord[key],
            value: String(value),
          }))
      : []),
  ];
  // Where they stand: what you have learned of their leaning, and each public
  // position under For or Against.
  const view = c.view ? ctx.leanWord(c.view) : null;
  const positions = known?.positions ?? [];
  const side = (title, rows) =>
    rows.length
      ? [
          el(
            "div",
            { className: "person-side-list" },
            el("h4", { textContent: title }),
            ...rows.map((p) =>
              el("p", { textContent: p.said ?? ctx.policyLabel(p.question) }),
            ),
          ),
        ]
      : [];
  const sides = [
    ...side(
      stance.for,
      positions.filter((p) => p.position > 0),
    ),
    ...side(
      stance.against,
      positions.filter((p) => p.position <= 0),
    ),
  ];
  const stands = [
    ...(view ? [el("p", { textContent: view })] : []),
    ...(sides.length
      ? [el("div", { className: "person-sides" }, ...sides)]
      : []),
  ];
  // What the two of you did or share, and when you were last in touch, from
  // the tie's own record: an event only, never how close you are (owner, Oct 29).
  const change = person.latestChange;
  const ours = [
    ...sharedSaid(c.shared, labels.sharedWords),
    ...(change
      ? [
          [
            labels.lastInTouch,
            labels.tieCauses[change.cause],
            dateWords(change.date),
          ]
            .filter(Boolean)
            .join(" · "),
        ]
      : []),
  ].map((line) => el("p", { textContent: line }));
  const kin = (k, line) =>
    personCard(
      {
        name: k.name,
        line,
        face: k.face,
        onOpen: () => openOther({ personId: k.personId }),
      },
      { layout: "relative" },
    );
  const people = [
    ...(c.family ?? []).map((k) => kin(k, k.said)),
    ...(c.colleagues ?? []).map((k) => kin(k, k.office)),
  ];
  const band = (title, ...nodes) =>
    el(
      "section",
      { className: "person-band" },
      el("h3", { className: "person-band-label", textContent: title }),
      el("div", { className: "person-band-body secbody" }, ...nodes),
    );
  const bands = [
    background.length ? band(labels.background, dotRows(background)) : null,
    stands.length ? band(labels.positions, ...stands) : null,
    ours.length ? band(labels.ourHistory, ...ours) : null,
    people.length
      ? band(
          c.colleagues?.length ? labels.familyAndStaff : labels.family,
          el("div", { className: "person-relatives" }, ...people),
        )
      : null,
    c.history?.length
      ? ctx.markLife(
          band(
            labels.biography,
            ...ctx.lifeSection(
              c.history.map((line) => ({
                ...line,
                label: line.years.join(", "),
                value: ctx.lifeSentence(line, ctx.controls.who),
              })),
            ),
          ),
        )
      : null,
  ].filter(Boolean);
  const extras = [];
  // Dev mode: what they remember, a section only while dev mode is on.
  const memory = devModeOn()
    ? await devMemorySection({
        personId: person.personId,
        labels: ctx.controls.devMemory,
        dateOf: (iso) => dateWords(iso),
      })
    : null;
  if (memory) extras.push(memory);
  if (devModeOn())
    extras.push(
      await devRecordsSection({
        personId: person.personId,
        labels: ctx.controls.devRecords,
      }),
      await devPersonSection({
        personId: person.personId,
        labels: ctx.controls.devPerson,
        onDone: () => ctx.refresh(),
      }),
      // Views registered from their own files (ui/dev-views.mjs, slot "person").
      ...(await devViewNodes("person", {
        personId: person.personId,
        onDone: () => ctx.refresh(),
      })),
    );
  if (!stillWanted()) return null;
  const traits = c.traitLines?.length
    ? [
        el("h3", { textContent: labels.personality }),
        ...c.traitLines.map((t) => el("p", { textContent: t.label })),
      ]
    : [];
  return {
    name: c.name,
    node: el(
      "div",
      { className: "person-sheet" },
      el(
        "div",
        { className: "person-about" },
        el("h2", { className: "person-sheet-name", textContent: c.name }),
        ...(sub
          ? [el("p", { className: "person-sheet-sub", textContent: sub })]
          : []),
        ...(traits.length
          ? [el("div", { className: "person-traits" }, ...traits)]
          : []),
        drawFace(c.face ?? null, {
          shape: "bust",
          alt: c.name,
          column: Math.min(400, Math.round(viewHeight() * 0.42)),
        }),
      ),
      el("div", { className: "person-bands" }, ...bands, ...extras),
    ),
  };
}
