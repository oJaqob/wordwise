export type CheckId = "hyphenation" | "capitalisation" | "abbreviations" | "tense" | "rules";

export interface Para {
  text: string;
  /** Headings are skipped by the capitalisation check, because title case is normal there. */
  heading?: boolean;
}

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
  note?: string;
}

export interface CheckConfig {
  enabled: Record<CheckId, boolean>;
  rules: Rule[];
}
