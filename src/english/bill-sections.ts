/**
 * A bill's sections, worded from the bill's own record.
 *
 * The legislature module holds a bill as a number, a form (an act or an
 * ordinance, with its enacting clause) and provisions that point at catalog
 * policies and law series. `data/english/bill-sections.json` carries, for
 * each of those, its subject, purpose and operative clause (authored once,
 * graded in a words batch). This file arranges them in the form the body
 * files: the title ("An ordinance to make public transit free to ride."),
 * one numbered section per provision with the body's enacting words, and the
 * closing section on when it takes effect. Never the federal short-title form
 * for a local measure. A law amount reads its new value in its unit, and a
 * raise from a lower one reads differently from a cut.
 */
import { spokenDate } from "../core2/kernel/dates";
import { FEE_LEVEL_BASELINE } from "../core2/fee-levels";
import { properName } from "../director/words";
import { billTitleOf, spokenDesignation } from "./bill-names";
import sectionsJson from "../../data/english/bill-sections.json" with { type: "json" };

interface PolicyWords {
  subject: string;
  purpose: string;
  enact: string;
}
interface AmountWords {
  subject: string;
  /** The subject as a law at one level says it ("the state income tax rate"), where `subject` names one level only. */
  subjectAt?: Partial<Record<string, string>>;
  purpose: string;
  raiseTo?: string;
  lowerTo?: string;
  raise?: string;
  lower?: string;
  /** A fee, held as a percent of today's fee, says the change to it or its end. */
  raiseBy?: string;
  lowerBy?: string;
  end?: string;
  /** A switch (1 grants, 0 withdraws), worded by what each does, never "raised to 1". */
  grant?: string;
  withdraw?: string;
}
interface FormWords {
  title: string;
  /** A repeal's purpose in a heading, `{subject}` the law repealed. */
  repealPurpose: string;
  /** The first section when the enacting words are a whole sentence ("... do enact as follows"), not a lead-in to "That". */
  firstWhole?: string;
  /** The federal and state form only: a local measure has no short title. */
  shortTitle?: string;
  first: string;
  further: string;
  repeal: string;
  effective: Record<
    | "on-enactment"
    | "days-after-adoption"
    | "state-rule"
    | "date"
    | "section-date",
    string
  >;
}
interface NamesData {
  forms: { ordinance: FormWords; act: FormWords };
  joiners: { subjects: string; purposes: string };
  policies: Record<string, PolicyWords>;
  amounts: Record<string, AmountWords>;
  units: Record<string, string>;
  cited: string;
  /** A law amount as the law in force reads it: `{subject}` and `{value}` ("the property tax rate is 0.28 percent"). */
  stands: string;
}
export const BILL_SECTIONS = sectionsJson as unknown as NamesData;

/** What the bill row holds that the words need; `BillRow` and `billForm` fit it. */
export interface BillWordsInput {
  readonly id: string;
  readonly number: string;
  readonly form: { readonly kind: string; readonly enactingClause: string };
  /** Set on a government's annual budget bill (the bill's own record). */
  readonly budgetFor?: unknown;
  readonly provisions: readonly {
    readonly kind: string;
    readonly question?: string;
    readonly series?: string;
    readonly value: number;
    readonly unit?: string;
    readonly operation?: string;
    readonly effectiveDate?: string;
  }[];
  /** `billForm(api, bill).effectiveSection`, when the caller has the API. */
  readonly effective?: {
    readonly kind: "on-enactment" | "state-rule" | "days-after-adoption";
    readonly days: number | null;
    readonly date: string | null;
  } | null;
  /**
   * Each section's law before the bill (`billSections` `before`): to tell a
   * raise from a cut, to say what it was, and to cite the bill that enacted
   * it, said in that bill's own form, or a starting law's recorded statute.
   */
  /**
   * Word each law amount as the law in force reads it, not as a change to it: the struck side of a
   * Compare view, where a section that raised a value to itself would read as a raise by nothing.
   */
  readonly standing?: boolean;
  readonly before?: readonly ({
    readonly value: number | null;
    readonly unit?: string | null;
    readonly statute?: string | null;
    readonly statuteForm?: string | null;
  } | null)[];
}

export interface ComposedBill {
  readonly designation: string;
  /** "An ordinance to make public transit free to ride." */
  readonly title: string;
  /** Each section, enacting words first. */
  readonly sections: readonly string[];
  /** "This Act may be cited as the “Fair Wage Act”." An act's short title, from the bill's own name; none for a local measure or a bill with no name. */
  readonly shortTitle: string | null;
  /** The closing section on when it takes effect, when the record gives one. */
  readonly effective: string | null;
  /** Title, sections and the closing section, in order: the text of the bill. */
  readonly text: readonly string[];
  /** The catalog keys the words came from. */
  readonly keys: readonly string[];
}

const fill = (template: string, slots: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_all, slot: string) =>
    String(slots[slot] ?? ""),
  );
const upperFirst = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

/** An amount of money as it is said: "$250", "$12.50". */
export const dollars = (minor: number) =>
  `$${(minor / 100).toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(minor / 100) ? 0 : 2,
  })}`;

/**
 * A value as its unit says it: "4.5 percent", "$15 an hour". A rate reads to at most two decimals
 * (8.773 reads 8.77), the way every screen says it; `places` asks for more where two would make two
 * different rates read the same.
 */
export function valueWords(
  value: number,
  unit: string | undefined,
  places = 2,
): string {
  const kind = !unit
    ? "percent"
    : unit.startsWith("percent")
      ? "percent"
      : unit;
  const template = BILL_SECTIONS.units[kind];
  if (!template) return String(value);
  return fill(template, {
    value: kind === "percent" ? Number(value.toFixed(places)) : value,
    dollars: kind === "minor/hour" ? dollars(value) : dollars(value * 100),
  });
}

interface Words {
  key: string;
  subject: string;
  purpose: string;
  /** The clause after "That". */
  clause: string;
  repeal: boolean;
}

/** How far a fee's level moves from the one in force, said as a percent of that fee. */
export function feeChangeWords(value: number, old: number | null): string {
  const from = old ?? FEE_LEVEL_BASELINE;
  return valueWords(Math.abs(value / from - 1) * 100, "percent", 1);
}

/**
 * The words for a law amount by its series. A state's bar on its places' own
 * rule for one policy question (`local-power:<question>`) is worded from that
 * question's own subject, so the one switch needs no row a question.
 */
export function amountWords(series: string): AmountWords | undefined {
  const row = BILL_SECTIONS.amounts[series];
  if (row || !series.startsWith("local-power:")) return row;
  const key = series.replace(/^local-power:[a-z]+(?:-[a-z]+)*:/, "");
  const subject = BILL_SECTIONS.policies[key]?.subject;
  if (!subject) return undefined;
  return {
    subject: `local governments' power to make their own rules on ${subject}`,
    purpose: `decide whether local governments may make their own rules on ${subject}`,
    grant: `each city, town and county may make its own rules on ${subject}, by ordinance`,
    withdraw: `no city, town or county shall make its own rule on ${subject}, and any such rule in force shall end`,
  };
}

/**
 * An amount's subject as a law at its own level says it: a state's income tax
 * is "the state income tax rate", never the bank's "the local income tax
 * rate". Undefined where the amount's subject already holds at every level.
 */
export function amountSubjectAt(
  series: string,
  level: string,
): string | undefined {
  return BILL_SECTIONS.amounts[series]?.subjectAt?.[level];
}

function wordsOf(
  input: BillWordsInput,
  form: FormWords,
  index: number,
): Words | null {
  const p = input.provisions[index]!;
  if (p.kind === "policy-question" && p.question) {
    const key = p.question.replace(/^[a-z]+(?:-[a-z]+)*:/, "");
    const row = BILL_SECTIONS.policies[key];
    if (!row) return null;
    const repeal = p.operation ? p.operation === "repeal" : p.value <= 0;
    return {
      key,
      subject: row.subject,
      purpose: row.purpose,
      clause: repeal ? fill(form.repeal, { subject: row.subject }) : row.enact,
      repeal,
    };
  }
  if (p.kind === "law-amount" && p.series) {
    const row = amountWords(p.series);
    if (!row) return null;
    if (row.grant && row.withdraw)
      return {
        key: p.series,
        subject: row.subject,
        purpose: row.purpose,
        clause: p.value > 0 ? row.grant : row.withdraw,
        repeal: false,
      };
    const was = input.before?.[index] ?? null;
    const old = was?.value ?? null;
    const lower = p.operation
      ? p.operation === "lower"
      : old != null && p.value < old;
    if (input.standing)
      return {
        key: p.series,
        subject: row.subject,
        purpose: row.purpose,
        clause: fill(BILL_SECTIONS.stands, {
          subject: row.subject,
          value: valueWords(p.value, p.unit ?? was?.unit ?? undefined),
        }),
        repeal: false,
      };
    if (row.end && row.raiseBy && row.lowerBy)
      return {
        key: p.series,
        subject: row.subject,
        purpose: row.purpose,
        clause:
          p.value === 0
            ? row.end
            : fill(
                p.value < (old ?? FEE_LEVEL_BASELINE)
                  ? row.lowerBy
                  : row.raiseBy,
                {
                  change: feeChangeWords(p.value, old),
                },
              ),
        repeal: false,
      };
    // The value the law had, in its own unit when the record gives one.
    const slotsAt = (places: number) => ({
      // A section that names no unit takes the law row's, never a default percent.
      value: valueWords(p.value, p.unit ?? was?.unit ?? undefined, places),
      before: old != null ? valueWords(old, was?.unit ?? p.unit, places) : "",
    });
    // Two rates that differ only past the second decimal read the same at two: say more of both.
    let slots = slotsAt(2);
    if (old != null && slots.before === slots.value) slots = slotsAt(4);
    const words =
      old != null
        ? lower
          ? row.lower
          : row.raise
        : lower
          ? row.lowerTo
          : row.raiseTo;
    if (!words) return null;
    const clause = fill(words, slots);
    return {
      key: p.series,
      subject: row.subject,
      purpose: row.purpose,
      clause: was?.statute
        ? fill(BILL_SECTIONS.cited, {
            clause,
            // A bill passed in play is said in its form ("Ordinance
            // 2025-3"); a starting law's recorded statute, as recorded.
            statute: was.statuteForm
              ? spokenDesignation(was.statute, was.statuteForm)
              : was.statute,
          })
        : clause,
      repeal: false,
    };
  }
  return null;
}

const joinWords = (names: readonly string[], joiner: string) =>
  names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} ${joiner} ${names.at(-1)}`;

/**
 * The bill's title and text. Null when a provision has no words in the
 * data (a budget line, or a policy the catalog gained): the caller records
 * the gap rather than falling back to the policy's description.
 */
export function composeBill(input: BillWordsInput): ComposedBill | null {
  const form =
    input.form.kind === "ordinance"
      ? BILL_SECTIONS.forms.ordinance
      : BILL_SECTIONS.forms.act;
  if (input.provisions.length === 0) return null;
  const words: Words[] = [];
  for (let i = 0; i < input.provisions.length; i++) {
    const w = wordsOf(input, form, i);
    if (!w) return null;
    words.push(w);
  }
  // Two sections on one law (a raise in dated steps) state its purpose once.
  // A repeal is worded from the repeal, never from the purpose of the law it
  // ends, and every repealed law shares the one repeal phrase.
  const repealed = [
    ...new Set(words.filter((w) => w.repeal).map((w) => w.subject)),
  ];
  const repealPhrase = fill(form.repealPurpose, {
    subject: joinWords(repealed, BILL_SECTIONS.joiners.subjects),
  });
  const headings: string[] = [];
  for (const w of words) {
    const said = w.repeal ? repealPhrase : w.purpose;
    if (!headings.includes(said)) headings.push(said);
  }
  // Each purpose after the first carries its own "to" ("to raise X, to raise Y
  // and to repeal Z"), so a long heading never drops a verb's "to".
  const title = fill(form.title, {
    purpose: joinWords(
      headings.map((h, i) =>
        i > 0 && i < headings.length - 1 ? `to ${h}` : h,
      ),
      BILL_SECTIONS.joiners.purposes,
    ),
  });
  // The enacting words end however the law prescribes them (a comma, a period,
  // a colon, nothing); the section joins them to its text the one way its
  // grammar allows: "Be it enacted by X, That the law ..." or, when the words
  // are a whole sentence, "The people of X do enact as follows: The law ...".
  const prescribed = properName(
    input.form.enactingClause.replace(/[,.:;\s]+$/, ""),
  );
  const whole =
    Boolean(form.firstWhole) && /\b(?:as follows|enacts?)$/i.test(prescribed);
  const enacting = prescribed;
  const dates = new Set(input.provisions.map((p) => p.effectiveDate ?? null));
  const sections = words.map((w, i) => {
    const text = fill(
      i > 0 ? form.further : whole ? form.firstWhole! : form.first,
      {
        number: i + 1,
        enacting,
        text: whole && i === 0 ? upperFirst(w.clause) : w.clause,
      },
    );
    // A phase-in's steps each name their own day, so the paper never reads as
    // two changes made at once: the section says when it takes effect.
    const own = input.provisions[i]?.effectiveDate;
    return dates.size > 1 && own && !input.standing
      ? `${text} ${fill(form.effective["section-date"], { number: i + 1, date: spokenDate(own) })}`
      : text;
  });
  // An act (never a local ordinance) names itself after its heading: the short
  // title is the bill's own name, read from bill-names.ts like every other screen.
  const named = form.shortTitle
    ? billTitleOf({
        form: input.form,
        provisions: input.provisions,
        budgetFor: input.budgetFor,
      })
    : null;
  const shortTitle =
    named && form.shortTitle
      ? fill(form.shortTitle, { act: `\u201C${named.title}\u201D` })
      : null;
  const eff = input.effective;
  const date = eff?.date ?? (dates.size === 1 ? [...dates][0]! : null);
  const effective = eff
    ? fill(form.effective[date ? "date" : eff.kind], {
        days: eff.days ?? "",
        date: date ? spokenDate(date) : "",
      })
    : null;
  return {
    designation: input.number,
    title,
    shortTitle,
    sections,
    effective,
    text: [
      upperFirst(title),
      ...(shortTitle ? [shortTitle] : []),
      ...sections,
      ...(effective ? [effective] : []),
    ],
    keys: words.map((w) => w.key),
  };
}
