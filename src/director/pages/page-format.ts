/**
 * A page of written talk, as the game holds it. A page is read from its
 * writer's document by scripts/pages/read-page.ts and never typed by hand;
 * every line keeps the number of the paragraph it came from (`at`), so the
 * page's code and that number find it again.
 *
 * What the writer asks of the game (a condition, a blank, something to keep)
 * stays in the writer's words here, as a `note` or a `blank`. What each one
 * means is in data/english/pages/facts.json, and a line that asks for
 * something with no meaning there is never said.
 */

/** Words said as written. */
export interface SayBit {
  readonly say: string;
}
/** A gap the game fills from a record: "[the office]". */
export interface BlankBit {
  readonly blank: string;
}
/** Something the writer tells the game, or something seen and not said. */
export interface NoteBit {
  readonly note: string;
  /** Around it in the document: "(" or "[". */
  readonly mark: "(" | "[";
  /** Other words to say in place of the ones before the note, each when its own condition is so. */
  readonly swaps?: readonly Swap[];
}
export interface Swap {
  readonly when: string;
  readonly bits: readonly Bit[];
}
export type Bit = SayBit | BlankBit | NoteBit;

export interface PageLine {
  readonly at: number;
  /** Who says it, as the page calls them; none when it is only told. */
  readonly who?: string;
  /** What the line opens with before the speaker: "If they like you". */
  readonly lead?: string;
  readonly bits: readonly Bit[];
}

export interface PagePick {
  readonly at: number;
  readonly bits: readonly Bit[];
  /** What comes back, in order. */
  readonly then: readonly PageLine[];
}

/** One exchange: what they say, what you can say, and what your silence gets. */
export interface PageTalk {
  readonly opens: readonly PageLine[];
  readonly picks: readonly PagePick[];
  readonly silence: readonly PageLine[] | null;
}

/** One of several ways to say a thing, which a page made of pieces puts together. */
export interface PagePiece {
  readonly at: number;
  readonly name: string;
  readonly bits: readonly Bit[];
}

/**
 * A cue and the list under it: several ways to say one thing, or several
 * answers to it. Which line is said isn't the page's to settle; the spot that
 * opens the page says what picks it (spots.json), such as the way the person
 * talks. A cue in quotes is something the player can say.
 */
export interface PageList {
  /** The cue's own paragraph. */
  readonly at: number;
  /** The cue is itself one of the lines in the list above it. */
  readonly bullet?: true;
  readonly cue: readonly Bit[];
  readonly lines: readonly PageLine[];
}

export interface PagePart {
  /** Its heading, under the headings it sits below: "THREE: ... / THE SAME". */
  readonly id: string;
  readonly at: number;
  readonly level: number;
  /** What the page tells the builder about this part, in order. */
  readonly notes: readonly PageNote[];
  readonly talks: readonly PageTalk[];
  readonly pieces: readonly PagePiece[];
  readonly lists?: readonly PageList[];
  /** The ways of talking the page says this part is written in ("Voice: 6 or 7"). */
  readonly voices?: readonly number[];
}
export interface PageNote {
  readonly at: number;
  readonly text: string;
}

export interface WrittenPage {
  /** The page's code on the team's list. */
  readonly code: string;
  /** A fingerprint of the document as it was read, so a later edit shows. */
  readonly text: string;
  /** How many paragraphs the document has. */
  readonly paragraphs: number;
  /**
   * A fingerprint of each paragraph's own words, by its number, and none for
   * one left out. Whatever points at a paragraph carries its fingerprint, so
   * it's caught when a writer's later edit moves the paragraph.
   */
  readonly prints: readonly (string | null)[];
  /** Paragraphs that aren't for the game: who wrote it, how it was tried. */
  readonly left: readonly number[];
  readonly parts: readonly PagePart[];
}
