import { coreAPI } from "../core2/state";
import type { CoreState } from "../core2/types";
import { gameStartDate } from "../core2/game-start";
import { ageOnDate, makeIsoDate, lastDayOfMonth } from "../core2/kernel/dates";
import {
  getNameCorpus,
  givenNamePoolForStatedGender,
} from "../core2/gov-rules/names-data";
import {
  corePlaceByKey,
  searchCorePlaces,
  corePlaceStateIdentities,
} from "../core2/place-lookup";
import { governmentUnitsForPlace } from "../core2/reference/government-units";
import { placeCountyGeoids, placeStateKey } from "../core2/place-map";
import { originForChosen } from "./whole-figures";
import { PLAYER_MIN_AGE } from "./world";
import { municipiosForPlace } from "../core2/modules/executive";
import { placeReferencePopulation } from "../core2/gov-rules/place-population";
import { parameter } from "../core2/parameters";
import { realLocalities } from "../core2/places";
import { SeededRng } from "../core2/kernel/rng";
import { generatePersonIdentity } from "../core2/gov-rules/person-identity";
import { hash, lookForGender, readRecipe, type LookRecipe } from "./appearance";
import { selectBenchPlace } from "./place-selection.mjs";
import { capitolPlaceFor } from "./backdrop-places";
import { backdropFile } from "./scene";

/**
 * The New game creator as the Oct 12 creator had it (src/player/SetupScreen,
 * CreatorBirthdayFields at 29be9982f5^), on the new core: gender, name and
 * birthday; then where you are from; then the appearance (appearance.ts).
 */
export const GENDERS = ["female", "male", "nonbinary"] as const;
export type CreatorGender = (typeof GENDERS)[number];
/**
 * The youngest a life can begin at (owner, Nov 16: "Just do 18 and up right now. Life before 18
 * will come after early access."; world.ts `PLAYER_MIN_AGE`).
 */
export const CREATOR_MIN_AGE = PLAYER_MIN_AGE;
/** The old creator's upper bound (MAXIMUM_START_AGE). */
export const CREATOR_MAX_AGE = 70;

/**
 * A name from the national corpus, drawn by seed and draw number. With no
 * gender chosen yet, any given name may come up (owner, Oct 14: Randomize
 * name works before a gender is picked).
 */
export function drawName(seed: string, draw: number, gender?: string) {
  const corpus = getNameCorpus();
  const given =
    gender === "female" || gender === "male" || gender === "nonbinary"
      ? givenNamePoolForStatedGender(gender)
      : corpus.givenNames;
  return {
    givenName: given[hash(`${seed}:given:${draw}`) % given.length]!,
    familyName:
      corpus.familyNames[
        hash(`${seed}:family:${draw}`) % corpus.familyNames.length
      ]!,
  };
}

/**
 * The gender Random gives a whole character: drawn by the generator the world
 * uses for every person it invents (`generatePersonIdentity`, with its
 * published weights), on the visit's seed and draw, so Random makes the same
 * kind of person the world does and adds no pick of its own.
 */
export function drawGender(seed: string, draw: number): CreatorGender {
  const { gender } = generatePersonIdentity(
    new SeededRng(`${seed}:gender:${draw}`),
  );
  return gender === "unstated" ? "nonbinary" : gender;
}

/**
 * The whole character Random draws (owner, Nov 17: "you should be able to
 * randomize an entire character"): a gender, a name for it, a birthday, a
 * place from all 56. The look is drawn by the page's next request for the
 * gender's appearance, on the same seed and draw.
 */
export function drawCharacter(seed: string, draw: number) {
  const gender = drawGender(seed, draw);
  const birthday = drawBirthday(seed, draw);
  return {
    gender,
    name: drawName(seed, draw, gender),
    birthday: {
      ...birthday,
      age: ageAtStart(birthday.year, birthday.month, birthday.day),
    },
    place: creatorRandomPlace(seed, draw),
  };
}

const startParts = () => gameStartDate().split("-").map(Number) as number[];

/** The age on the opening date of someone born on this day. */
export function ageAtStart(year: number, month: number, day: number): number {
  return ageOnDate(
    makeIsoDate(
      `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    ),
    makeIsoDate(gameStartDate()),
  );
}

/** The birth years a start may take, each labeled "1978 (age 47)". */
export function birthYears(month: number, day: number) {
  const [openYear] = startParts();
  const years: { year: number; label: string }[] = [];
  for (
    let year = openYear! - CREATOR_MIN_AGE;
    year >= openYear! - CREATOR_MAX_AGE - 1;
    year--
  ) {
    const age = ageAtStart(year, month, day);
    if (age >= CREATOR_MIN_AGE && age <= CREATOR_MAX_AGE)
      years.push({ year, label: `${year} (age ${age})` });
  }
  return years;
}

/** A birthday drawn by seed and draw number, an adult as the old creator drew. */
export function drawBirthday(seed: string, draw: number) {
  const month = 1 + (hash(`${seed}:month:${draw}`) % 12);
  const length = lastDayOfMonth(2001, month);
  const day = 1 + (hash(`${seed}:day:${draw}`) % length);
  const years = birthYears(month, day);
  const { year } = years[hash(`${seed}:year:${draw}`) % years.length]!;
  return { year, month, day };
}

/** Midday, in minutes after midnight: the light a capitol is shown in while loading. */
const NOON = 12 * 60;

/**
 * The capitol painting of a state, D.C. or a territory, by its jurisdiction
 * key ("US-TX"), in midday light: what the loading screen shows behind the
 * world being built (owner, Nov 16: loading shows the player's state). A state
 * with no capitol painting of its own gets the dome or tower the picture list
 * (`capitolPlaceFor`) gives it.
 */
export function stateCapitolPicture(jurisdictionKey: string | null): string {
  const usps = jurisdictionKey?.startsWith("US-")
    ? jurisdictionKey.slice(3)
    : null;
  return backdropFile(capitolPlaceFor(usps), NOON).url;
}

/** The states with places to start in, by name. */
export function creatorStates() {
  return corePlaceStateIdentities()
    .filter(
      (state) =>
        searchCorePlaces("", 1, {
          stateJurisdictionKey: state.jurisdictionKey,
          scope: "locality",
        }).length > 0,
    )
    .map((state) => ({
      key: state.jurisdictionKey,
      name: state.name,
      capitol: stateCapitolPicture(state.jurisdictionKey),
    }));
}

const TOWNS_BY_STATE = new Map<string, ReadonlyMap<string, string>>();

/** The county (or Puerto Rico municipio) a town lies mostly in. */
function townCounty(sourceGeoid: string | undefined) {
  if (!sourceGeoid) return null;
  const [municipio] = municipiosForPlace(sourceGeoid);
  if (municipio) return municipio.name.replace(/ Municipio$/, "");
  const [geoid] = placeCountyGeoids(sourceGeoid);
  return geoid ? (corePlaceByKey(`county:${geoid}`)?.formalName ?? null) : null;
}

/** The kind of government the listing gives a town: "Village" of "VILLAGE OF X". */
function townKind(sourceGeoid: string | undefined) {
  const name = sourceGeoid ? governmentUnitsForPlace(sourceGeoid)[0]?.name : "";
  const word = name?.split(" ")[0] ?? "";
  return word ? word[0] + word.slice(1).toLowerCase() : null;
}

/** A formal name that says more than the town's plain name, else null. */
function otherName(place: { displayName: string; formalName: string | null }) {
  const plain = place.displayName.split(",")[0];
  const formal = place.formalName?.split(",")[0];
  return formal && formal !== plain ? formal : null;
}

/**
 * For each town whose name the state repeats, what tells it apart: its
 * county, then (where two share a county) its formal name or kind of
 * government.
 */
function stateTownFacts(stateKey: string) {
  const known = TOWNS_BY_STATE.get(stateKey);
  if (known) return known;
  const places = searchCorePlaces("", Infinity, {
    stateJurisdictionKey: stateKey,
    scope: "locality",
  });
  const byName = new Map<string, typeof places>();
  for (const place of places) {
    byName.set(place.displayName, [
      ...(byName.get(place.displayName) ?? []),
      place,
    ]);
  }
  const apart = new Map<string, string>();
  for (const same of byName.values()) {
    if (same.length < 2) continue;
    const label = (place: (typeof same)[number], deeper: boolean) =>
      [
        townCounty(place.sourceGeoid),
        ...(deeper ? [townKind(place.sourceGeoid) ?? otherName(place)] : []),
      ]
        .filter(Boolean)
        .join(", ");
    const tied = (place: (typeof same)[number]) =>
      same.filter((other) => label(other, false) === label(place, false))
        .length > 1;
    for (const place of same) apart.set(place.key, label(place, tied(place)));
  }
  TOWNS_BY_STATE.set(stateKey, apart);
  return apart;
}

/**
 * A state's cities and towns matching a search, all of them, each with the
 * population the world opens with: the count drawn around the town's Census
 * count for this seed (`placeReferencePopulation`, the one source the opening
 * reads), so the list and the opened town show the same number. A town the
 * records hold no count for
 * opens at the model's own size, so it reads that, marked `estimated`; a name
 * the state repeats carries its county.
 * stopgapId: SG-PLAY-town-count-estimate
 */
export function creatorTowns(stateKey: string, query: string, seed: string) {
  const apart = stateTownFacts(stateKey);
  return searchCorePlaces(query, Infinity, {
    stateJurisdictionKey: stateKey,
    scope: "locality",
  }).map((place) => townEntry(place, apart.get(place.key), seed));
}

/** One town as the creator lists it: name, population, and the county where the name is repeated. */
function townEntry(
  place: ReturnType<typeof searchCorePlaces>[number],
  county: string | undefined,
  seed: string,
) {
  const population = place.sourceGeoid
    ? placeReferencePopulation(place.sourceGeoid, seed)
    : null;
  return {
    key: place.key,
    name: place.displayName,
    population: population ? population.value : parameter("targetPopulation"),
    ...(population ? {} : { estimated: true }),
    ...(county ? { county } : {}),
  };
}

/** How many places the typed town field offers at once, so the list never needs to scroll. */
export const PLACE_SUGGESTIONS = 6;

/**
 * Places matching what the player typed in the creator's one town field,
 * from every state at once ("Marietta", "Marietta, Ohio" or "Ohio"), the
 * best few only so the list fits and never scrolls. Each carries its state,
 * so choosing one fills the state too. A name the state repeats carries its
 * county, read only for the states the few results touch.
 */
export function creatorPlaceSearch(query: string, seed: string) {
  // "Town, State": the town is searched, then only the states that begin as the rest reads. A town
  // whose own name holds a comma ("Sinapalo, Rota") is searched whole when the rest names no state.
  const comma = query.lastIndexOf(",");
  const rest =
    comma < 0
      ? ""
      : query
          .slice(comma + 1)
          .trim()
          .toLowerCase();
  const namesState =
    rest !== "" &&
    corePlaceStateIdentities().some(
      (row) =>
        row.name.toLowerCase().startsWith(rest) ||
        row.jurisdictionKey.toLowerCase() === `us-${rest}`,
    );
  // "Springfield," (the comma typed, the state not yet) still searches the town.
  const split = comma >= 0 && (namesState || rest === "");
  const typed = (split ? query.slice(0, comma) : query)
    .replace(/\s+/g, " ")
    .trim();
  const stateText = split ? rest : "";
  if (typed.length === 0) return [];
  const states = new Map(
    corePlaceStateIdentities().map((row) => [row.jurisdictionKey, row]),
  );
  const stateOf = (place: { stateJurisdictionKey?: string | null }) =>
    states.get(place.stateJurisdictionKey ?? "");
  const found = searchCorePlaces(
    typed,
    stateText ? Infinity : PLACE_SUGGESTIONS,
    {
      scope: "locality",
    },
  )
    .filter(
      (place) =>
        !stateText ||
        stateOf(place)?.name.toLowerCase().startsWith(stateText) ||
        place.stateJurisdictionKey?.toLowerCase() === `us-${stateText}`,
    )
    .slice(0, PLACE_SUGGESTIONS);
  // Where the same name shows twice in one state, the county tells them apart.
  const repeated = new Set(
    found
      .filter(
        (place, at) =>
          found.findIndex(
            (other) =>
              other.displayName === place.displayName &&
              other.stateJurisdictionKey === place.stateJurisdictionKey,
          ) !== at,
      )
      .map((place) => place.stateJurisdictionKey ?? ""),
  );
  return found.map((place) => {
    const stateKey = place.stateJurisdictionKey ?? "";
    const county = repeated.has(stateKey)
      ? stateTownFacts(stateKey).get(place.key)
      : undefined;
    return {
      ...townEntry(place, county, seed),
      state: {
        key: stateKey,
        name: states.get(stateKey)?.name ?? stateKey,
        capitol: stateCapitolPicture(stateKey || null),
      },
    };
  });
}

/**
 * Random place: the world's own draw of a state and a town from all 56
 * (`selectBenchPlace`, the draw New world uses), by the creator's seed and
 * how many times the button was pressed, so the same seed gives the same
 * places in the same order. Seeded generation of where a life starts.
 */
export function creatorRandomPlace(seed: string, draw: number) {
  const place = selectBenchPlace(
    `${seed || "creator"}:place:${draw}`,
    corePlaceStateIdentities(),
    realLocalities(),
  );
  const state = corePlaceStateIdentities().find(
    (row) => row.jurisdictionKey === place.stateJurisdictionKey,
  );
  // A locality the draw returns always sits in a state (the draw groups by it).
  const stateKey = place.stateJurisdictionKey ?? "";
  const town = creatorTowns(stateKey, "", seed || "creator").find(
    (row) => row.key === place.key,
  );
  return {
    state: {
      key: stateKey,
      name: state?.name ?? stateKey,
      // Random fills the creator like a picked state does: the loading card
      // shows this state's capitol from the first frame, not the creator's.
      capitol: stateCapitolPicture(stateKey || null),
    },
    town: town ?? {
      key: place.key,
      name: place.displayName,
      population: parameter("targetPopulation"),
      estimated: true,
    },
  };
}

export interface ChosenPerson {
  givenName: string;
  familyName: string;
  gender: CreatorGender;
  birthYear: number;
  birthMonth: number;
  birthDay: number;
  recipe?: LookRecipe;
}

/** Reads and checks the chosen person sent with New game. */
export function readChosenPerson(text: string): ChosenPerson {
  const input = JSON.parse(text) as ChosenPerson;
  const name = (value: unknown) => {
    const trimmed = String(value ?? "")
      .trim()
      .slice(0, 40);
    if (!trimmed) throw new Error("A name is needed.");
    return trimmed;
  };
  if (!GENDERS.includes(input.gender)) throw new Error("Choose a gender.");
  const { birthYear: year, birthMonth: month, birthDay: day } = input;
  const birth = new Date(Date.UTC(year, month - 1, day));
  if (
    birth.getUTCFullYear() !== year ||
    birth.getUTCMonth() !== month - 1 ||
    birth.getUTCDate() !== day
  )
    throw new Error("No such birthday.");
  const age = ageAtStart(year, month, day);
  if (age < CREATOR_MIN_AGE || age > CREATOR_MAX_AGE)
    throw new Error(`Age ${CREATOR_MIN_AGE} to ${CREATOR_MAX_AGE}.`);
  return {
    givenName: name(input.givenName),
    familyName: name(input.familyName),
    gender: input.gender,
    birthYear: year,
    birthMonth: month,
    birthDay: day,
    // The look is checked against the set and redrawn on the chosen
    // gender's body, whatever the page sent.
    ...(input.recipe
      ? {
          recipe: lookForGender(
            readRecipe(JSON.stringify(input.recipe)),
            input.gender,
          ),
        }
      : {}),
  };
}

/** The chosen birthday as a date, the one the world build and the identity call both take. */
export function chosenBirthDate(chosen: ChosenPerson) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return makeIsoDate(
    `${chosen.birthYear}-${pad(chosen.birthMonth)}-${pad(chosen.birthDay)}`,
  );
}

/**
 * Makes the new world's player the chosen person: name, birth date, gender
 * and appearance, through the core's identity call. The world was built for
 * the chosen birthday (`playerBirthDate` in buildBenchWorld), so the player is
 * a resident of that age and the past drawn for them (household, kin,
 * schooling, work, money) already fits it; only who they are called and how
 * they look is set here.
 */
export function applyChosenPerson(
  core: CoreState,
  id: string,
  chosen: ChosenPerson,
) {
  // The chosen face's family origin: the family takes it where the drawn
  // household origin paints no one of that skin tone.
  const origin = chosen.recipe
    ? originForChosen(
        chosen.recipe.person,
        core.people.get(id)?.looks?.origin,
        placeStateKey(core.placeMetadata?.placeKey ?? "") ?? "",
        core.seed,
      )
    : undefined;
  // The chosen birthday moves the player's birthday only within their own age: a stand-in of
  // another age (a town with nobody the chosen age, `entrantBornNear`) keeps the birth date their
  // life was drawn for, so a partner, children or school never meet an age they do not fit.
  const before = core.people.get(id)?.birthDate;
  const startAge = (born: string) =>
    ageOnDate(makeIsoDate(born), makeIsoDate(gameStartDate()));
  const sameAge =
    before === undefined ||
    startAge(before) === startAge(chosenBirthDate(chosen));
  coreAPI(core).chooseIdentityV1(id, {
    givenName: chosen.givenName,
    familyName: chosen.familyName,
    birthDate: sameAge ? chosenBirthDate(chosen) : makeIsoDate(before!),
    looks: {
      gender: chosen.gender,
      ...(chosen.recipe ? { recipe: JSON.stringify(chosen.recipe) } : {}),
      ...(origin ? { origin } : {}),
    },
  });
}
