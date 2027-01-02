export type CheckId =
  | "grammar"
  | "hyphenation"
  | "dashes"
  | "dates"
  | "commas"
  | "contractions"
  | "formal"
  | "wordy"
  | "spelling"
  | "abbreviations"
  | "style"
  | "punctuation"
  | "capitalisation"
  | "headings"
  | "lists"
  | "tables"
  | "captions"
  | "formatting"
  | "draft"
  | "spaces"
  | "tense"
  | "rules";

/** A stretch of a paragraph with its own formatting. Only paragraphs that are not plain have them. */
export interface Run {
  start: number;
  end: number;
  italic: boolean;
  sub: boolean;
  sup: boolean;
  highlight: boolean;
}


export interface Para {
  text: string;
  /** Headings are skipped by the capitalisation check, because title case is normal there. */
  heading?: boolean;
  /** 1 for Heading 1 and so on; 0 for a title. */
  level?: number;
  list?: { numbered: boolean; level: number };
  /** Where it sits in a table. `table` counts the document's tables from 0. */
  cell?: { table: number; row: number; col: number };
  /** Styled as a caption. */
  caption?: boolean;
  pictures?: number;
  /** How many of those pictures have no alt text. */
  noAlt?: number;
  runs?: Run[];
  /** Styled as a quotation, so its wording is left as written. */
  quote?: boolean;
  /** An entry in a table of contents, figures or authorities. Its text is blank: it repeats headings and captions. */
  contents?: boolean;
  /** Where it is when not in the main text, such as a footnote. Counted from 1. */
  part?: { kind: PartKind; n: number };
}

export type PartKind = "header" | "footer" | "footnote" | "endnote" | "comment" | "textbox";

export interface Occurrence {
  para: number;
  start: number;
  end: number;
  text: string;
  /** Which exact match of `text` this is within its paragraph, from 0. Used to find it again in Word. */
  nth: number;
}

export interface Replacement {
  at: Occurrence;
  with: string;
}

/** One way of resolving an issue, such as "use 'email' everywhere". */
export interface Option {
  label: string;
  /** The label says what to do ("Write as words"), rather than naming the form to change to. */
  action?: boolean;
  /** How many times this form already appears. */
  count: number;
  replacements: Replacement[];
}

export interface Issue {
  /** Stable between scans, so an ignored issue stays ignored. */
  key: string;
  check: CheckId;
  title: string;
  note?: string;
  /** True when the difference may well be deliberate. */
  maybe: boolean;
  occurrences: Occurrence[];
  /** Most common first. Empty when there is nothing to fix automatically. */
  options: Option[];
}

export interface Rule {
  find: string;
  replace: string;
  matchCase?: boolean;
  /** `*` matches any run of letters and `?` any one letter. */
  wildcard?: boolean;
  /** Also flag near misspellings of the preferred text. */
  similar?: boolean;
  note?: string;
}

export interface CheckConfig {
  enabled: Partial<Record<CheckId, boolean>>;
  rules: Rule[];
  /** Serial comma: always, never, or (unset) whichever the document mostly uses. */
  oxford?: "always" | "never";
  /** Write numbers above ten as figures. On unless set to false; stories usually keep them in words. */
  figures?: boolean;
  /** Leave the wording inside quotation marks as written. On unless set to false. */
  keepQuotes?: boolean;
  /** Grammar suggestions to reword with a stronger word ("very cold" to "freezing"). Off unless set to true. */
  stronger?: boolean;
}
