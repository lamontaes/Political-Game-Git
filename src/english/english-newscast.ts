/**
 * Turns the mined news banks into the words of a news story on TV and in the
 * paper: the anchor's lines (`data/english/parts/newscast.json`), the reporter
 * in the field, the story's own lines, and the paper's headline
 * (`headlines.json`) and lede (`news.json`). Every line is a sentence said or
 * written in public-domain federal records with the story's record facts in
 * its slots; a line whose facts the story doesn't carry is left out.
 *
 * Stand-in: the engine has no register card for a newscast, so spoken lines
 * compose under press-briefing until PEOPLE adds one (listed for PEOPLE in
 * docs/coordination/words.md).
 *
 * Folded into the engine for the opening's evening news (Oct 14, 2026);
 * OPUS-WORDS still owns the banks it reads, and `scripts/english-corpus/
 * newscast-bank.ts` re-exports it for the corpus tooling and tests.
 */
import newscastJson from "../../data/english/parts/newscast.json" with { type: "json" };
import headlinesJson from "../../data/english/parts/headlines.json" with { type: "json" };
import newsJson from "../../data/english/parts/news.json" with { type: "json" };
import noticeJson from "../../data/english/parts/notice.json" with { type: "json" };
import { admittedParts, directorSlots, type BankPart } from "./bank-parts";
import type { EntityId } from "../core2/kernel/brands";
import { tell } from "./outline-planner";
import {
  composeGroundedLine,
  type ComposedLineBank,
  type LinePartVariant,
  type SpeechAct,
} from "./english-composition";
import type { EnglishSurface, GroundedEnglishPacket } from "./grounded-english";

type Bank = { parts: BankPart[] };
const NEWSCAST_BANK = newscastJson as unknown as Bank;
const HEADLINES_BANK = headlinesJson as unknown as Bank;
const NEWS_BANK = newsJson as unknown as Bank;
/** The clerk's public notices (an election's), whose wording the paper prints as a lede. */
const NOTICE_BANK = noticeJson as unknown as Bank;

/** The kinds of story the records make, and the mined roles that word each. */
export const STORY_KINDS = {
  election: {
    story: "election",
    headline: ["election"],
    lede: ["election-result"],
    context: [
      "election-opponent",
      "election-concession",
      "election-share",
      "election-turnout",
    ],
  },
  // A race nobody filed for: the result names no winner.
  unfilled: {
    story: "unfilled",
    headline: ["unfilled"],
    lede: ["unfilled"],
  },
  filing: {
    story: "filing",
    headline: ["candidate-filed"],
    lede: ["candidate-filed"],
  },
  // A candidate who says they are running before filing opens.
  announcement: {
    story: "announcement",
    headline: ["candidate-announced"],
    lede: ["candidate-announced"],
    context: ["announcement-election", "announcement-opens"],
  },
  // A relative's access to someone in custody, earned by an official's referral.
  "visit-access": {
    story: "visit-access",
    headline: ["visiting-access"],
    lede: ["visiting-access"],
  },
  // The clerk's notice of an election, a brief: the place, the day and every
  // office on the ballot.
  "election-notice": {
    headline: ["election-notice"],
    lede: ["election-notice"],
    brief: true,
  },
  "vote-or-law": {
    story: "vote-or-law",
    headline: ["council", "law-took-effect"],
    lede: ["council-vote", "law-took-effect", "budget"],
    context: ["vote-margin"],
  },
  closing: {
    story: "economy",
    only: /\{\{subject\}\}|plant|store/,
    headline: ["organization.closed"],
    lede: ["organization.closed"],
    // A closing is told, not listed (owner, Nov 1: "none of this is a
    // story"): who ran it, how long and why it closed in one sentence, then
    // what it leaves the people who worked there.
    context: ["closing-account", "closing-workers"],
  },
  // A brief is a side item: a headline and one line, never paragraphs, and
  // the screen does not open it.
  opening: {
    story: "economy",
    only: /\{\{subject\}\} (?:is opening|opened|is hiring|plans|is expanding)/,
    headline: ["organization.opened"],
    lede: ["organization.opened"],
    // Who started it, what it is and where, and how many it took on.
    context: ["opening-owner", "opening-what", "opening-staff"],
    brief: true,
  },
  "jobs-report": {
    story: "economy",
    only: /unemploy|prices|rent|gas/i,
    headline: ["jobs-report"],
    lede: ["jobs-report"],
    context: ["jobs-nation"],
  },
  grant: { story: "grant", headline: ["grant"], lede: ["budget"] },
  hazard: { story: "hazard", headline: ["disaster"], lede: ["disaster"] },
  death: {
    story: "death",
    headline: ["life.death"],
    lede: ["life.death"],
    context: [
      "death-age",
      "death-born",
      "death-place",
      "death-office",
      "death-work",
      "death-survivors",
    ],
  },
  // The stories the press prints during play, each worded by its own
  // headline and lede pieces; one with no newscast story of its own is told
  // in the paper only.
  law: {
    story: "vote-or-law",
    headline: ["law"],
    lede: ["law"],
    context: ["law-purpose", "law-bill"],
  },
  "law-amount": {
    story: "vote-or-law",
    headline: ["law-amount"],
    lede: ["law-amount"],
    context: ["law-reach", "law-amount-bill"],
  },
  // A law enacted, told for what it does and where (the year before day one).
  "law-passed": {
    story: "vote-or-law",
    headline: ["law-passed"],
    lede: ["law-passed"],
    context: ["law-purpose", "law-when", "law-reach"],
  },
  "law-amount-passed": {
    story: "vote-or-law",
    headline: ["law-amount-passed"],
    lede: ["law-amount-passed"],
    context: ["law-reach", "law-when"],
  },
  "roll-call": {
    story: "vote-or-law",
    headline: ["roll-call"],
    lede: ["roll-call"],
    context: ["bill-purpose", "roll-call-next"],
  },
  committee: {
    headline: ["committee"],
    lede: ["committee"],
    context: ["bill-purpose", "committee-next"],
  },
  override: {
    headline: ["override"],
    lede: ["override"],
    context: ["bill-purpose", "override-next"],
  },
  signed: {
    story: "vote-or-law",
    headline: ["signed"],
    lede: ["signed"],
    context: ["bill-purpose", "signed-next"],
  },
  // A study committee a body formed on a bill that narrowly failed, and its
  // report: which way the members lean on the bill, and who gave it to the body.
  "study-formed": {
    headline: ["study-formed"],
    lede: ["study-formed"],
    context: ["bill-purpose", "study-next"],
  },
  "study-reported": {
    headline: ["study-reported"],
    lede: ["study-reported"],
    context: ["study-chair"],
  },
  hearing: {
    headline: ["hearing"],
    lede: ["hearing"],
    context: ["bill-purpose", "hearing-speakers"],
  },
  introduced: {
    headline: ["introduced"],
    lede: ["introduced"],
    context: ["bill-purpose", "introduced-sponsor"],
  },
  "budget-line": { headline: ["budget-line"], lede: ["budget-line"] },
  "budget-adopted": {
    story: "vote-or-law",
    headline: ["budget-adopted"],
    lede: ["budget-adopted"],
    context: ["budget-spending", "budget-largest"],
  },
  conditions: {
    story: "economy",
    headline: ["conditions"],
    lede: ["conditions"],
    context: ["conditions-jobless", "conditions-also"],
  },
  rate: {
    story: "economy",
    headline: ["rate"],
    lede: ["rate"],
    context: ["rate-from"],
  },
  // The month's poll of the President's approval (printed-words `approval`).
  approval: { headline: ["approval"], lede: ["approval"] },
  "town-hall": { headline: ["town-hall"], lede: ["town-hall"] },
  "body-meeting": {
    headline: ["body-meeting"],
    lede: ["body-meeting"],
    context: ["meeting-bill"],
  },
  // The week's sittings that took up nothing, in one brief (CTO, Nov 1:
  // print what the body did, not that it sat).
  "meetings-week": {
    headline: ["meetings-week"],
    lede: ["meetings-week"],
    brief: true,
  },
  profile: {
    headline: ["profile"],
    lede: ["profile"],
    context: ["profile-office", "profile-party", "profile-since"],
  },
  // The answers the candidate gave at the sitting: what they were for, what
  // against, and what they gave no answer on (the interview row).
  interview: {
    headline: ["interview"],
    lede: ["interview"],
    context: ["interview-for", "interview-against", "interview-declined"],
  },
  debate: { headline: ["debate"], lede: ["debate"] },
  primary: { headline: ["primary"], lede: ["primary"] },
  "took-office": {
    headline: ["took-office"],
    lede: ["took-office"],
    context: ["took-office-before", "took-office-by", "took-office-cause"],
  },
  vacancy: {
    headline: ["vacancy"],
    lede: ["vacancy"],
    context: ["vacancy-fill", "vacancy-election"],
  },
  exposed: { headline: ["exposed"], lede: ["exposed"] },
  hiring: { headline: ["hiring"], lede: ["hiring"] },
  "petition-check": { headline: ["petition-check"], lede: ["petition-check"] },
  "budget-request": { headline: ["budget-request"], lede: ["budget-request"] },
  "joint-address": { headline: ["joint-address"], lede: ["joint-address"] },
  trip: { headline: ["trip"], lede: ["trip"] },
  "ribbon-cut": { headline: ["ribbon-cut"], lede: ["ribbon-cut"] },
  emergency: { headline: ["emergency"], lede: ["emergency"] },
  "emergency-lapsed": {
    headline: ["emergency-lapsed"],
    lede: ["emergency-lapsed"],
  },
  succession: {
    headline: ["succession"],
    lede: ["succession"],
    context: ["took-office-cause"],
  },
  "recall-reply": { headline: ["recall-reply"], lede: ["recall-reply"] },
  "measure-result": { headline: ["measure-result"], lede: ["measure-result"] },
  presented: { headline: ["presented"], lede: ["presented"] },
  "item-veto": { headline: ["item-veto"], lede: ["item-veto"] },
  appointed: { headline: ["appointed"], lede: ["appointed"] },
  chamber: {
    headline: ["chamber"],
    lede: ["chamber"],
    context: ["chamber-majority", "chamber-minority"],
  },
  "recall-petition": {
    headline: ["recall-petition"],
    lede: ["recall-petition"],
  },
  recall: {
    headline: ["recall"],
    lede: ["recall"],
    context: ["recall-count", "recall-answer"],
  },
  "party-chair": { headline: ["party-chair"], lede: ["party-chair"] },
  charged: { headline: ["charged"], lede: ["charged"] },
  bail: { headline: ["bail"], lede: ["bail"] },
  convicted: { headline: ["convicted"], lede: ["convicted"] },
  imprisoned: { headline: ["imprisoned"], lede: ["imprisoned"] },
  "office-act": { headline: ["office-act"], lede: ["office-act"] },
  "staff-cut": {
    headline: ["staff-cut"],
    lede: ["staff-cut"],
    context: ["staff-cut-remaining", "business-kind"],
  },
  "owner-changed": {
    headline: ["owner-changed"],
    lede: ["owner-changed"],
    context: ["owner-new", "owner-before", "business-kind"],
  },
  ad: { headline: ["ad"], lede: ["ad"] },
  // A group or a person backing a candidate in a race, from the campaign's
  // endorsement record: a headline and a line, then what a group works for
  // from its own record (a person has none, so the story stays one line).
  endorsement: {
    headline: ["endorsement"],
    lede: ["endorsement"],
    context: ["endorsement-work"],
  },
  "campaign-gift": {
    headline: ["campaign-gift"],
    lede: ["campaign-gift"],
    context: [
      "campaign-gift-office",
      "campaign-gift-raised",
      "campaign-gift-total",
    ],
  },
  eviction: { headline: ["eviction"], lede: ["eviction"] },
  "home-sale": { headline: ["home-sale"], lede: ["home-sale"], brief: true },
  "homes-built": {
    headline: ["homes-built"],
    lede: ["homes-built"],
    brief: true,
  },
  "homeless-count": { headline: ["homeless-count"], lede: ["homeless-count"] },
  birth: { headline: ["birth"], lede: ["birth"], brief: true },
  // A birth in another place, printed because a parent holds office there:
  // it says who the parent is (printed-words.ts birth).
  "birth-elsewhere": {
    headline: ["birth-elsewhere"],
    lede: ["birth-elsewhere"],
    brief: true,
  },
  // The week's round birthdays and business anniversaries (the briefs
  // column, from the press's milestones step).
  birthday: { headline: ["birthday"], lede: ["birthday"], brief: true },
  retirement: {
    headline: ["retirement"],
    lede: ["retirement"],
    // The years of work, then where they live.
    context: [
      "retirement-service",
      "retirement-years",
      "retirement-service-gov",
      "retirement-place",
    ],
    brief: true,
  },
  // A reader's letter to the editor, from the press's weekly letters step.
  letter: { headline: ["letter"], lede: ["letter"], brief: true },
  anniversary: {
    headline: ["anniversary"],
    lede: ["anniversary"],
    brief: true,
  },
  // The President's address as a short news piece: after the lede, the
  // country's figures the address argued from and one sentence quoted from it.
  address: {
    headline: ["address"],
    lede: ["address"],
    context: ["address-unemployment", "address-wages", "address-quote"],
  },
  // A strike, protest or rally in the town, and a governor's or mayor's address.
  "public-action": {
    headline: ["public-action"],
    lede: ["public-action"],
  },
  // The other side's answer to a governor's address.
  "address-response": {
    headline: ["address-response"],
    lede: ["address-response"],
  },
  "cabinet-nominated": {
    headline: ["cabinet-nominated"],
    lede: ["cabinet-nominated"],
  },
  "cabinet-confirmed": {
    headline: ["cabinet-confirmed"],
    lede: ["cabinet-confirmed"],
  },
  "cabinet-rejected": {
    headline: ["cabinet-rejected"],
    lede: ["cabinet-rejected"],
  },
  // The floor before a roll call: who spoke for the bill and who against.
  "floor-debate": {
    headline: ["floor-debate"],
    lede: ["floor-debate"],
  },
  "local-address": {
    headline: ["local-address"],
    lede: ["local-address"],
    context: ["local-address-style", "local-address-quote"],
  },
  founded: { headline: ["founded"], lede: ["founded"], brief: true },
  amendment: { headline: ["amendment"], lede: ["amendment"] },
  estate: { headline: ["estate"], lede: ["estate"] },
  "law-rule": {
    headline: ["law-rule"],
    lede: ["law-rule"],
    context: ["law-reach", "law-amount-bill"],
  },
  "member-vote": { headline: ["member-vote"], lede: ["member-vote"] },
  "claim-check": { headline: ["claim-check"], lede: ["claim-check"] },
  // A member agrees to carry a bill a citizen asked for.
  carry: {
    headline: ["carry"],
    lede: ["carry"],
    context: ["bill-purpose"],
  },
  // Side items the town's records already hold: a line, never opened.
  crime: { headline: ["crime"], lede: ["crime"], brief: true },
  // The month's police log: the crimes residents reported, as a count.
  "police-log": {
    headline: ["police-log"],
    lede: ["police-log"],
    context: ["police-log-usual", "police-log-rising"],
    brief: true,
  },
  // A school honor: a spelling bee won, seniors signing to play Division I.
  honor: {
    headline: ["honor"],
    lede: ["honor"],
    context: [
      "honor-school-grade",
      "honor-school",
      "honor-school-unnamed",
      "honor-grade",
      "honor-family",
      "honor-next",
      "honor-next-soon",
    ],
    brief: true,
  },
  graduation: { headline: ["graduation"], lede: ["graduation"], brief: true },
  "school-tests": {
    headline: ["school-tests"],
    lede: ["school-tests"],
    brief: true,
  },
} as const;
export type StoryKind = keyof typeof STORY_KINDS;

/** A mined sentence as the engine's template variant. */
type MinedVariant = Extract<LinePartVariant, { kind: "template" }>;

/**
 * A role's sentences. A piece whose use excludes a fact the story holds is
 * left out: "{name} won the race for {office}." is not said of a seat whose
 * story names its district.
 */
function variants(
  bank: Bank,
  match: (use: { subject: string; role: string }) => boolean,
  facts: GroundedEnglishPacket["facts"] = {},
): MinedVariant[] {
  const parts = admittedParts(
    bank.parts,
    (part) =>
      part.uses.some(match) &&
      !part.uses.find(match)?.excludesFacts?.some((key) => facts[key]),
  );
  return parts.map((part) => {
    // "Good morning" is said only in the morning, "Good evening" and
    // "tonight" only in the evening, from the broadcast's record.
    const requires = [
      ...(part.uses.find(match)?.requiresFacts ?? []),
      // An outcome is said only when the story's record has that outcome.
      ...(/\b(?:won|wins|elected|reelected|re-elected)\b/i.test(part.text)
        ? ["won"]
        : []),
      ...(/\b(?:lost|loses|conceded)\b/i.test(part.text) ? ["lost"] : []),
      ...(/\b(?:passed|passes|approved|approves|adopts)\b/i.test(part.text)
        ? ["passed"]
        : []),
      ...(/\b(?:failed|rejected|rejects|vetoed)\b/i.test(part.text)
        ? ["failed"]
        : []),
      // "The unemployment rate fell to ..." only when the record says it fell.
      ...(/\bunemployment rate fell\b/i.test(part.text)
        ? ["unemployment-down"]
        : []),
      ...(/\bmorning\b/i.test(part.text) ? ["morning"] : []),
      ...(/\b(?:evening|tonight|night)\b/i.test(part.text) ? ["evening"] : []),
    ];
    return {
      key: part.key,
      kind: "template" as const,
      text: directorSlots(part.text),
      ...(requires?.length ? { requiresFacts: requires } : {}),
    };
  });
}

function line(
  packet: GroundedEnglishPacket,
  key: string,
  surface: EnglishSurface,
  act: SpeechAct,
  parts: LinePartVariant[],
): { text: string; sourceRecordIds: string[] } | null {
  if (!parts.length) return null;
  const bank: ComposedLineBank = {
    key: `newscast.${key}`,
    version: "words-newscast-v1",
    surface,
    act,
    parts: { core: { variants: parts } },
  };
  // Published copy shows verbatim from its saved record, so a headline or
  // lede is composed once, when the story is recorded, as a template line;
  // the story stores the text and the news surface shows it.
  const result = composeGroundedLine(
    {
      ...packet,
      surface: "dialogue",
      momentKey: `${packet.momentKey}/${key}`,
    },
    { ...bank, surface: "dialogue" },
    surface === "news" ? {} : { register: "press-briefing" },
  );
  return result.kind === "rendered"
    ? { text: result.text, sourceRecordIds: [...result.sourceRecordIds] }
    : null;
}

export interface NewsStory {
  /** The paper's headline, when one is mined for this kind of story. */
  headline?: string;
  /** The paper's first sentence. */
  lede?: string;
  /** The story as the paper prints it, for a kind with context: the lede, then each context sentence. */
  paragraphs?: string[];
  /** A side item: a headline and one line, never paragraphs; the screen does not open it. */
  brief?: true;
  /** The broadcast, line by line, each with who says it. */
  broadcast: { speaker: "anchor" | "reporter"; text: string }[];
  sourceRecordIds: string[];
}

/**
 * The kinds of story the outline planner tells: a headline row and a body row
 * of data/english/outlines.json (the Story lead's one planner), so a story
 * is a lede and a body of its own, not the older bank's lede and context. A
 * story the rows cannot tell with a body falls back to the bank's own
 * composition below.
 */
const OUTLINE_STORIES: Readonly<
  Record<string, { readonly headline: string; readonly body: string }>
> = {
  address: { headline: "news-address-headline", body: "news-address" },
};

function outlined(
  packet: GroundedEnglishPacket,
  kind: string,
): {
  headline: string;
  lede: string;
  paragraphs: string[];
  ids: string[];
} | null {
  const rows = OUTLINE_STORIES[kind];
  if (!rows) return null;
  const input = (row: string) => ({
    kind: row,
    facts: packet.facts,
    momentKey: `${packet.momentKey}:${row}`,
    worldSeed: packet.worldSeed,
    sourceRecordIds: packet.sourceRecordIds,
    // The story's own facts are known to the one who prints it: the speaker the
    // packet names, else the record the story rests on.
    knower: (packet.speaker?.personId ?? packet.sourceRecordIds[0]) as
      EntityId | undefined,
  });
  const head = tell(input(rows.headline));
  const body = tell(input(rows.body));
  const first = body?.sentences[0];
  if (!head?.sentences[0] || !body || !first || body.sentences.length < 2)
    return null;
  return {
    headline: head.sentences[0].text,
    lede: first.text,
    paragraphs: body.sentences.map((sentence) => sentence.text),
    ids: [...head.sentences, ...body.sentences].flatMap((sentence) => [
      ...sentence.sourceRecordIds,
    ]),
  };
}

/**
 * One story, in the paper and on the air. The packet carries the story's
 * record facts as slots (`name`, `place`, `office`, `subject`, `count`,
 * `age`, `when`, ...) plus the anchor's and reporter's names as `anchor` and
 * `reporter` and the broadcast's name as `program`.
 */
export function composeNewsStory(
  packet: GroundedEnglishPacket,
  kind: StoryKind,
  turn?: number,
): NewsStory {
  const roles = STORY_KINDS[kind];
  // Several outlets printing one record each take their own wordings, by
  // their order among those that printed it (Words lead, Nov 13, rule 37):
  // of the sentences a role can say with the story's facts, in key order,
  // the outlet's turn picks the one it says. The lede turns first; the
  // body's other sentences turn once more for every round of ledes, so no
  // two outlets print the same body while there are ledes and sentences
  // enough.
  const sayable = (parts: MinedVariant[]) =>
    parts
      .filter((part) =>
        (part.requiresFacts ?? []).every((key) => packet.facts[key]),
      )
      .sort((a, b) => a.key.localeCompare(b.key));
  let ledes = 1;
  const turned = (parts: MinedVariant[], step = 0): MinedVariant[] => {
    if (turn === undefined) return parts;
    const can = sayable(parts);
    if (!can.length) return parts;
    return [can[(turn + step) % can.length]!];
  };
  const ids = new Set<string>();
  const keep = (
    composed: { text: string; sourceRecordIds: string[] } | null,
  ): string | undefined => {
    if (!composed) return undefined;
    for (const id of composed.sourceRecordIds) ids.add(id);
    return composed.text;
  };
  const headline = keep(
    line(
      packet,
      `${kind}/headline`,
      "news",
      "tell",
      turned(
        variants(
          HEADLINES_BANK,
          (use) => (roles.headline as readonly string[]).includes(use.role),
          packet.facts,
        ),
      ),
    ),
  );
  const ledeRole = (use: { role: string }) =>
    (roles.lede as readonly string[]).includes(use.role);
  const ledeParts = [
    ...variants(NEWS_BANK, ledeRole, packet.facts),
    ...variants(NOTICE_BANK, ledeRole, packet.facts),
  ];
  ledes = Math.max(1, sayable(ledeParts).length);
  const lede = keep(
    line(packet, `${kind}/lede`, "news", "tell", turned(ledeParts)),
  );
  // A kind with context says one sentence per context role whose facts the
  // record carries, in order, after the lede. A brief says only its line.
  const brief = "brief" in roles;
  const context: string[] = [];
  // Every story may end on what its subject told a reporter about it, or
  // that they declined (press.ts keepComment).
  // A brief with context roles (a school honor) opens: it says its context
  // sentences too, but never the comment a subject gives a reporter.
  const contextRoles =
    !brief || "context" in roles
      ? [
          ...("context" in roles ? roles.context : []),
          ...(brief ? [] : ["comment"]),
        ]
      : [];
  const winner = packet.facts.name?.text;
  for (const name of contextRoles) {
    // No two sentences in a row open with the same person's name (Words
    // lead, Nov 14): after one that does, a sentence that would open with
    // the name again gives way to another wording of its role.
    const previous = context.at(-1) ?? lede ?? "";
    const wordings = variants(
      NEWS_BANK,
      (use) => use.role === name,
      packet.facts,
    );
    const spread =
      winner && previous.startsWith(winner)
        ? wordings.filter((part) => !part.text.startsWith("{{name}}"))
        : wordings;
    const composed = line(
      packet,
      `${kind}/${name}`,
      "news",
      "tell",
      turned(
        spread.length ? spread : wordings,
        Math.floor((turn ?? 0) / ledes),
      ),
    );
    if (!composed) continue;
    // A sentence that only repeats what the lede or an earlier sentence said
    // (the bill's number, the opponent) is left out. A fact counts where it
    // stands as a whole word, so a short count ("77") is a fact too. A
    // sentence's first letter is a capital whatever the fact is, so it is
    // read both ways ("Three members" names "three"); no other letter is.
    const sentences = [lede ?? "", ...context];
    const both = (text: string) => [
      text,
      text.charAt(0).toLowerCase() + text.slice(1),
    ];
    const names = (texts: readonly string[], fact: string) => {
      const pattern = new RegExp(
        `(?:^|\\W)${fact.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\W|$)`,
      );
      return texts.some((text) => pattern.test(text));
    };
    const named = Object.values(packet.facts)
      .map((fact) => fact?.text ?? "")
      .filter((text) => text && names(both(composed.text), text));
    if (
      named.length &&
      named.every((text) => names(sentences.flatMap(both), text))
    )
      continue;
    const text = keep(composed);
    if (text) context.push(text);
  }
  // The anchor's and reporter's own names fill `{name}` only in their lines.
  const as = (who: "anchor" | "reporter"): GroundedEnglishPacket => {
    const own = packet.facts[who];
    return own ? { ...packet, facts: { ...packet.facts, name: own } } : packet;
  };
  const role = (subject: string, name: string) =>
    variants(
      NEWSCAST_BANK,
      (use) => use.subject === subject && use.role === name,
    );
  const broadcast: NewsStory["broadcast"] = [];
  const say = (
    speaker: "anchor" | "reporter",
    key: string,
    act: SpeechAct,
    parts: LinePartVariant[],
    from: GroundedEnglishPacket,
  ) => {
    const text = keep(line(from, key, "dialogue", act, parts));
    if (text) broadcast.push({ speaker, text });
  };
  // The greeting opens; "Here's what we know." and "We begin with ..." are not greetings.
  const greeting = role("anchor", "open").filter((v) =>
    /^(?:Good|Thank|Thanks|Welcome|I'm)/.test(v.text),
  );
  say(
    "anchor",
    "open/greet",
    "greet",
    greeting.filter((v) => !v.text.includes("{{")),
    packet,
  );
  say(
    "anchor",
    "open/name",
    "greet",
    greeting.filter((v) => /^I'm \{\{name\}\}\.$/.test(v.text)),
    as("anchor"),
  );
  const only = "only" in roles ? roles.only : undefined;
  if ("story" in roles)
    say(
      "anchor",
      `${kind}/story`,
      "tell",
      role("story", roles.story).filter((v) => !only || only.test(v.text)),
      packet,
    );
  if (packet.facts.reporter) {
    const handOff = role("anchor", "hand-off");
    const named = (pattern: RegExp) =>
      handOff.filter((v) => pattern.test(v.text));
    say(
      "anchor",
      "hand-off",
      "request",
      named(/joins|is in|is with|go to \{\{name/),
      as("reporter"),
    );
    say("anchor", "ask", "ask", named(/\?$/), packet);
    const field = role("reporter", "field");
    say(
      "reporter",
      "field/place",
      "tell",
      field.filter((v) => v.text.includes("{{place}}")),
      packet,
    );
    say(
      "reporter",
      "field",
      "tell",
      field.filter((v) => !v.text.includes("{{")),
      packet,
    );
    say(
      "reporter",
      "back",
      "farewell",
      named(/^(?:Back|Over) to you\.$/),
      packet,
    );
    say("anchor", "thanks", "thank", named(/^Thank/), as("reporter"));
  }
  say("anchor", "close", "farewell", role("anchor", "close"), packet);
  // A kind the planner tells says its headline, lede and body from its rows;
  // the broadcast stays the bank's own.
  const told = outlined(packet, kind);
  if (told)
    return {
      headline: told.headline,
      lede: told.lede,
      paragraphs: told.paragraphs,
      broadcast,
      sourceRecordIds: [...new Set([...ids, ...told.ids])],
    };
  return {
    ...(headline ? { headline } : {}),
    ...(lede ? { lede } : {}),
    ...(brief ? { brief: true as const } : {}),
    ...((!brief || context.length) &&
    ("context" in roles || context.length) &&
    lede
      ? { paragraphs: [lede, ...context] }
      : {}),
    broadcast,
    sourceRecordIds: [...ids],
  };
}
