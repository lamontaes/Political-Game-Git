/**
 * Every law the game has, with the links that can be read from data alone:
 * where it starts (link 1), who may change it (link 2), its law-reach
 * handler and its researched outcome-web links (link 6). The world run
 * (check.ts) adds the rest. Read-only; play never imports this.
 */
import billCatalog from "../../src/core2/data/legislature/bill-catalog.json" with { type: "json" };
import seriesPowers from "../../src/core2/data/legislature/series-powers.json" with { type: "json" };
import socialSecurityAges from "../../src/core2/data/laws/social-security-ages.json" with { type: "json" };
import reachA from "../../src/core2/data/laws/reach-group-a.json" with { type: "json" };
import reachB from "../../src/core2/data/laws/reach-group-b.json" with { type: "json" };
import webLinks from "../../data/research/outcome-web/links.json" with { type: "json" };
import webCoverage from "../../src/core2/data/outcome-web/coverage.json" with { type: "json" };
import { policyHandlerKeys } from "../../src/core2/law-reach/host";
import { registerLawReach } from "../../src/core2/law-reach/index";

type LawKind = "question" | "budget-line" | "amount";

export interface LawEntry {
  /** The policy key law reach and the laws table use: a question, a series, or "budget-line:<line>". */
  readonly key: string;
  readonly kind: LawKind;
  /** The bill catalog's subject, or "starting law" for an amount no bill can set. */
  readonly family: string;
  readonly name: string;
  readonly catalog: {
    readonly id: string;
    readonly operations: readonly string[];
    readonly levels: readonly string[];
  } | null;
  /** The law amount's own series (budget lines and questions: null). */
  readonly series: string | null;
}

interface CatalogPolicy {
  id: string;
  name: string;
  kind: string;
  question?: string;
  line?: string;
  series?: string;
  operations: string[];
  levels: string[];
}

/** Series a body changes through another law: the route, for link 2. */
const CHANGED_BY: Readonly<Record<string, string>> = {
  "local-minimum-wage-authority":
    "question us-policy-positions:labor-workforce.local-minimum-wage-authority writes this series (group-a-wages.ts localWageAuthority)",
};

/** Every law: the bill catalog's policies, then each tracked amount series (series-powers.json) no bill names. */
export function allLaws(): readonly LawEntry[] {
  const out: LawEntry[] = [];
  const seen = new Set<string>();
  for (const subject of (
    billCatalog as {
      subjects: { id: string; topics: { policies: CatalogPolicy[] }[] }[];
    }
  ).subjects)
    for (const topic of subject.topics)
      for (const p of topic.policies) {
        const key =
          p.kind === "policy-question"
            ? p.question!
            : p.kind === "budget-line"
              ? `budget-line:${p.line}`
              : (p.series ?? p.id.replace(/^law:/, ""));
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          key,
          kind:
            p.kind === "policy-question"
              ? "question"
              : p.kind === "budget-line"
                ? "budget-line"
                : "amount",
          family: subject.id,
          name: p.name,
          catalog: { id: p.id, operations: p.operations, levels: p.levels },
          series: p.kind === "law-amount" ? key : null,
        });
      }
  const series = new Set<string>();
  for (const s of Object.keys(
    (seriesPowers as { series: Record<string, unknown> }).series,
  ))
    series.add(s);
  for (const s of [...series].sort()) {
    if (seen.has(s)) continue;
    seen.add(s);
    out.push({
      key: s,
      kind: "amount",
      family: "starting law",
      name: s,
      catalog: null,
      series: s,
    });
  }
  return out;
}

/** Link 1 from data: how many of the 56 places start with a row, and at which levels. */
export function existsInData(law: LawEntry): {
  places: number;
  missing: readonly string[];
  estimated: number;
  levels: Readonly<Record<string, number>>;
  evidence: string;
} {
  if (law.kind === "question") {
    // Every place's law on a question is what the world's century left it
    // (owner, Dec 7, 2026: "It's all simulated by the game").
    const federal = law.key.startsWith("us-federal-positions:");
    return {
      places: 56,
      missing: [],
      estimated: 0,
      levels: federal ? { federal: 1 } : { state: 56 },
      evidence: "src/core2/electorate-century.ts (centuryLaw)",
    };
  }
  if (law.kind === "budget-line")
    return {
      places: 56,
      missing: [],
      estimated: 0,
      levels: {},
      evidence:
        "budgets opened per government in the world (src/core2/modules/budgets.ts openBudgets)",
    };
  // Every place's opening amounts are what the world's century and seed
  // left it (owner, Dec 7, 2026: "No real figures in my game"); the check
  // (check.ts) names the drawn place's own opening row. The Social Security
  // ages are federal rows the laws module opens from their own file.
  const ages = !!law.series && law.series in socialSecurityAges.series;
  return {
    places: 56,
    missing: [],
    estimated: 0,
    levels: ages ? { federal: 1 } : {},
    evidence: ages
      ? "src/core2/data/laws/social-security-ages.json (federal, opened by src/core2/modules/laws.ts)"
      : "src/core2/laws-starting.ts (startingLawRows: the century's amounts and rules, the seed's local rows)",
  };
}

/** Link 2 from data: the bill catalog's operations and levels, and the series' powers. */
export function changeInData(law: LawEntry): {
  ok: boolean;
  why: string;
  evidence: string;
} {
  const powers = (
    seriesPowers as { series: Record<string, { levels: string[] }> }
  ).series;
  if (!law.catalog && CHANGED_BY[law.key])
    return { ok: true, why: "", evidence: CHANGED_BY[law.key]! };
  if (!law.catalog) {
    const p = law.series ? powers[law.series] : undefined;
    return {
      ok: false,
      why: p
        ? `series-powers lets ${p.levels.join(", ")} set it, but no bill catalog policy offers it, so no body can propose it`
        : "no bill catalog policy and no series-powers row: no body can propose, enact or repeal it",
      evidence: "src/core2/data/legislature/bill-catalog.json",
    };
  }
  const ops = law.catalog.operations;
  const both =
    law.kind === "question"
      ? ops.includes("enact") && ops.includes("repeal")
      : ops.length >= 1;
  return {
    ok: both && law.catalog.levels.length > 0,
    why: both
      ? ""
      : `catalog operations ${ops.join(", ")} lack enact or repeal`,
    evidence: `bill-catalog ${law.catalog.id}: ${ops.join("/")} at ${law.catalog.levels.join(", ")}`,
  };
}

/** The law-reach data row and handler for a key. */
export function reachInData(law: LawEntry): {
  group: "A" | "B" | null;
  mechanic: string | null;
  handlers: boolean;
  stopgapId: string | null;
} {
  registerLawReach();
  const a = (
    reachA as unknown as {
      policies: Record<string, { mechanic: string; stopgapId?: string }>;
    }
  ).policies[law.key];
  const b = reachB as unknown as {
    policies: Record<string, { mechanic: string; stopgapId?: string }>;
    budgetLines: Record<string, { mechanic?: string; stopgapId?: string }>;
  };
  const bRow =
    b.policies[law.key] ??
    (law.kind === "budget-line"
      ? b.budgetLines[law.key.slice("budget-line:".length)]
      : undefined);
  return {
    group: a ? "A" : bRow ? "B" : null,
    mechanic: a?.mechanic ?? bRow?.mechanic ?? null,
    handlers: policyHandlerKeys().includes(law.key),
    stopgapId: a?.stopgapId ?? bRow?.stopgapId ?? null,
  };
}

export interface WebLinkRow {
  key: string;
  /** "built" where core2's outcome web computes the link (coverage.json), else the research label. */
  status: string;
  /** The research label in links.json (about-zero: the research puts the effect at about zero). */
  research: string;
  from: string;
  to: string;
  source?: string;
  /** The engine path that produces the outcome itself, so the web does not move it too. */
  carriedBy?: string;
  unsupportedReason: string | null;
}
/** The links core2's outcome web computes; links.json's label comes from the old simulation's list. */
const CORE2_WIRED = new Set((webCoverage as { wired: string[] }).wired);
const LINKS = (
  webLinks as unknown as { links: Omit<WebLinkRow, "research">[] }
).links.map((l) => ({
  ...l,
  research: l.status,
  status: CORE2_WIRED.has(l.key) ? "built" : l.status,
}));

/**
 * Laws that reach the outcome web through a measure an engine sets from the
 * law (the wage change, the police staffing, school spending), not a link
 * from the law itself: the measures their links start from.
 */
const MEASURES: Readonly<Record<string, readonly string[]>> = {
  "minimum-wage": [
    "labor.minimum-wage-change-pct",
    "labor.minimum-wage-to-median",
  ],
  "us-policy-positions:labor-workforce.raise-minimum-wage": [
    "labor.minimum-wage-change-pct",
    "labor.minimum-wage-to-median",
  ],
  "us-policy-positions:labor-workforce.local-minimum-wage-authority": [
    "labor.minimum-wage-change-pct",
  ],
  // The series the authority question writes: the same wage it lets a town set.
  "local-minimum-wage-authority": ["labor.minimum-wage-change-pct"],
  "budget-line:police": ["police.officers-per-1000"],
  "budget-line:schools": ["budget.schools-added-pct"],
  // A federal grant line a bill raised is spent by the states, counties and
  // towns that receive it on their own line (`aid.matchLines`, treasury-spending.json).
  "budget-line:transportation": ["budget.highways-added-pct"],
  "budget-line:education": ["budget.schools-added-pct"],
  "budget-line:health": ["budget.healthAndHospitals-added-pct"],
  "snap-maximum": ["program.snap-maximum-change-pct"],
  "budget-line:highways": ["roads.condition", "roads.poor-condition-pct"],
  "us-policy-positions:civil-family-community.dedicated-parks-funding": [
    "budget.parks-added-pct",
  ],
  "budget-line:corrections": ["justice.incarcerated-per-100k"],
  "property-tax": ["tax.property-rate"],
  "corporate-income-tax": ["tax.state-corporate-rate"],
};

/** Link 6 from data: the researched outcome-web links that start from this law or a measure it sets. */
export function webLinksOf(law: LawEntry): readonly WebLinkRow[] {
  const froms =
    law.kind === "budget-line"
      ? [
          `budget.${law.key.slice("budget-line:".length)}-added-pct`,
          `budget:${law.key.slice("budget-line:".length)}`,
        ]
      : [`law:${law.key}`, `law.${law.key}`];
  froms.push(...(MEASURES[law.key] ?? []));
  return LINKS.filter((l) => froms.includes(l.from));
}
