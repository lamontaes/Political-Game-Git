import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { personCard } from "./person-card.mjs";
import { nameLink } from "./strips.mjs";
import { dateWords, moneyWords } from "../../english/plain-words.mjs";

/**
 * The office named with its place: "Mayor of Abingdon", or "Delegate (District 44), Virginia".
 * A national office needs none.
 */
export function officeHeading({ title, place, district }, labels) {
  if (!place || place === labels.nationalGovernment) return title;
  // Some records hold a government's name in capitals; it is said as a name.
  const said =
    place === place.toUpperCase()
      ? place
          .toLowerCase()
          .replace(
            /(^|[\s-])(\p{L})/gu,
            (_, gap, first) => gap + first.toUpperCase(),
          )
          .replace(/ Of /g, " of ")
      : place;
  return (district ? labels.officeIn : labels.officeOf)
    .replace("{title}", title)
    .replace(
      "{place}",
      said
        .replace(/^(County|Parish) of (.+)$/, "$2 $1")
        .replace(new RegExp(`^(${labels.governmentLeads}) of `), ""),
    );
}

const capital = (words) =>
  typeof words === "string"
    ? words.charAt(0).toUpperCase() + words.slice(1)
    : words;

export function raceGroups(races, entryOf, dayWords, labels) {
  const days = [...new Set(races.map((race) => race.electionDate))].sort();
  const entries = (day) =>
    races
      .filter((race) => race.electionDate === day)
      .map((race) => entryOf(race, race.bar !== "not-your-office"));
  if (!days.length) return [];
  const later = days.slice(1).flatMap((day) =>
    entries(day).map((entry) => ({
      ...entry,
      aside: [
        dayWords(day),
        ...(entry.aside !== labels.noFilers ? [entry.aside] : []),
      ].join(" · "),
    })),
  );
  return [
    {
      title: labels.onBallotDay.replace("{day}", dayWords(days[0])),
      entries: entries(days[0]),
    },
    ...(later.length ? [{ title: labels.laterRaces, entries: later }] : []),
  ];
}

export function findRacePage({
  race,
  contest,
  labels,
  stance,
  filed,
  today,
  policyLabel,
  closedOfficeWords,
  onFile,
  onAnnounce,
  onAdvance,
  onPerson,
  nextRace,
  onSelect,
}) {
  const mayFile =
    race.filingOpen &&
    race.playerMayFile &&
    !filed.has(race.contestId) &&
    race.filedWith;
  // A race the player may run for in kind but cannot file for today
  // says why, from the eligibility rule's own record, and offers no filing.
  // So does one whose filing hasn't opened, where the player is still too
  // young on its last filing day: waiting for it to open won't help.
  const tooYoungForRace =
    Boolean(race.filingDeadline) &&
    race.cannotFile?.rule === "minimum-age" &&
    race.cannotFile.metOn > race.filingDeadline;
  const cannotFile =
    (race.playerMayFile || tooYoungForRace) &&
    !filed.has(race.contestId) &&
    race.cannotFile
      ? race.cannotFile
      : null;
  const cannotFileWords = cannotFile
    ? (cannotFile.rule === "minimum-age"
        ? labels.cantFileAge
        : cannotFile.rule === "residency"
          ? labels.cantFileResidency
          : labels.cantFile
      )
        .replace("{required}", cannotFile.required)
        .replace("{actual}", cannotFile.actual)
        // The day an unmet minimum age is met, from the clerk's own check
        // (`cannotFile.metOn`, always set when that rule fails); the other
        // rules' lines have no slot for it.
        .replace(
          "{day}",
          cannotFile.metOn
            ? dateWords(cannotFile.metOn, { year: today() })
            : "",
        )
    : null;
  const fileButton = makeButton({ textContent: labels.file });
  fileButton.dataset.testid = "file-for-it";
  fileButton.addEventListener("click", () => onFile(race));
  // Run now, file on the date (owner, Nov 17): announce for a race whose
  // filing opens later; the campaign starts today.
  const announceButton = makeButton({
    className: "action primary",
    textContent: labels.announce,
  });
  announceButton.dataset.testid = "announce";
  announceButton.addEventListener("click", async () => {
    await onAnnounce(race);
  });
  // A race whose filing hasn't opened runs the world to that morning, as a
  // calendar day does (owner, Nov 17: "so I don't have to figure out the
  // filing thing"); what needs the player on the way stops it there.
  // Not for a player who is old enough only after this race's filing
  // closes: the morning it opens, they still could not file.
  const opensLater =
    !race.filingClosed &&
    !race.filingOpen &&
    race.filingOpens &&
    race.filingOpens > today() &&
    !tooYoungForRace;
  const simButton = makeButton({
    textContent: labels.simTo.replace(
      "{date}",
      dateWords(race.filingOpens, { month: "short", year: today() }),
    ),
  });
  simButton.dataset.testid = "sim-to-filing";
  simButton.addEventListener("click", async () => {
    await onAdvance(race);
  });
  // A race the player cannot file for today keeps its File for it, disabled, and says why when
  // the pointer rests on it: the engine's reason in words (owner, Dec 1: "put the reason on the
  // disabled button itself ... where you hover over it and then it tells you"), never a caption
  // under the buttons (the Nov 8 no-subtext rule) and never a native title. A race whose filing
  // hasn't opened keeps its Sim to the opening day.
  const whyNot =
    cannotFileWords ?? (race.bar ? closedOfficeWords(race, labels) : null);
  const refusedButton =
    !filed.has(race.contestId) && !(mayFile && !cannotFile) && whyNot
      ? makeButton({
          textContent: labels.file,
          disabled: true,
          reason: whyNot,
        })
      : null;
  if (refusedButton) refusedButton.dataset.testid = "file-for-it-disabled";
  // Filing that has closed says so in the column, in place of a button that can do nothing.
  const filingControl =
    race.filingClosed && !filed.has(race.contestId)
      ? el("b", { className: "race-closed", textContent: labels.closed })
      : mayFile && !cannotFile
        ? fileButton
        : refusedButton;
  const raceButtons = [
    ...(race.mayAnnounce ? [announceButton] : []),
    ...(opensLater && race.bar === "window-not-open" ? [simButton] : []),
  ];
  const text = (tag, content) => el(tag, { textContent: content });
  const date = (value) => dateWords(value, { year: today() });
  const hero = el(
    "section",
    { className: "race-candidates" },
    el(
      "header",
      { className: "race-heading" },
      text("h3", officeHeading(race, labels)),
    ),
  );
  const candidates = el("div", { className: "race-candidates-list" });
  for (const f of race.filers) {
    const card = personCard(
      {
        name: f.name ?? "",
        line: [
          f.holds && labels.holderNow.replace("{title}", f.holds),
          f.party,
          f.announced && labels.youAnnounced,
        ]
          .filter(Boolean)
          .join(" · "),
        face: f.face,
        party: f.party,
        onOpen: () => onPerson(f.cardId),
      },
      { layout: "beside" },
    );
    candidates.append(
      el(
        "article",
        {},
        card,
        ...f.stances.map((st) =>
          text(
            "p",
            [
              st.position > 0 ? stance.for : stance.against,
              st.said ?? policyLabel(st.question),
            ]
              .filter(Boolean)
              .join(" "),
          ),
        ),
      ),
    );
  }
  hero.append(race.filers.length ? candidates : text("p", labels.noFilers));
  const needs = el(
    "section",
    { className: "race-eligibility" },
    text("h3", labels.eligibility),
  );
  const add = (label, value, other, action) => {
    if ((value == null || value === "") && !action) return;
    needs.append(
      el(
        "div",
        { className: "race-fact" },
        text("span", label),
        text("b", String(value)),
        ...(other == null ? [] : [text("b", String(other))]),
        ...(action ? [action] : []),
      ),
    );
  };
  for (const check of race.eligibility) {
    if (check.rule === "minimum-age")
      add(labels.age, check.required, check.actual);
    if (check.rule === "residency")
      // A value in the table starts with a capital, as every other one does.
      add(labels.home, check.required, capital(check.actual));
  }
  if (race.signaturesAsked > 0)
    add(labels.signatures, race.signaturesAsked.toLocaleString("en-US"));
  add(
    labels.filing,
    [race.filingOpens, race.filingDeadline]
      .filter(Boolean)
      .map(date)
      .join(` ${labels.through} `),
    null,
    filingControl,
  );
  add(labels.fileWith, contest?.filingOffice?.said || race.filedWith);
  if (race.annualPayMinor != null)
    add(
      labels.pay,
      labels.perYear.replace(
        "{amount}",
        moneyWords(race.annualPayMinor, { rounded: true }),
      ),
    );
  const actions = el(
    "div",
    { className: "race-filing-actions" },
    ...raceButtons,
  );
  const side = el("section", { className: "race-first-steps" });
  if (race.lastTime) {
    const last = race.lastTime;
    const winner = last.winnerId
      ? nameLink(last.winner, () => onPerson(last.winnerId))
      : text("b", last.winner);
    const result = (who, share) =>
      el("div", { className: "race-result" }, who, text("b", `${share}%`));
    side.append(
      text("h3", labels.lastTime),
      text("span", date(last.date)),
      result(winner, last.sharePercent),
      ...last.others.map((other) =>
        result(
          nameLink(other.name, () => onPerson(other.id)),
          other.sharePercent,
        ),
      ),
    );
  }
  if (raceButtons.length) side.append(text("h3", labels.firstSteps), actions);
  if (
    (!mayFile || cannotFile) &&
    !opensLater &&
    nextRace &&
    nextRace.contestId !== race.contestId
  ) {
    side.append(
      text("h3", labels.nextEligible),
      text("b", nextRace.title),
      ...(nextRace.filingOpens && nextRace.filingOpens > today()
        ? [text("span", `${labels.filingOpens} ${date(nextRace.filingOpens)}`)]
        : []),
      makeButton({
        textContent: labels.lookAtIt,
        onclick: () => onSelect(nextRace.contestId),
      }),
    );
  }
  return [
    el(
      "div",
      { className: "find-a-race" },
      hero,
      el("div", { className: "race-details" }, needs, side),
    ),
  ];
}
