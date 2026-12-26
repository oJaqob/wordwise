import type { Occurrence, Para, Replacement } from "../engine";

/** Thrown when the document has moved on since the last check. Nothing has been changed. */
export class StaleError extends Error {}

export interface DocumentHost {
  read(): Promise<Para[]>;
  /** The document's current text, cheap to read, for noticing that it has been edited. */
  signature(): Promise<string>;
  select(at: Occurrence): Promise<void>;
  /** Adds a table of text after the selection, the first row being its headings. */
  insertTable(rows: string[][]): Promise<void>;
  replace(changes: Replacement[], track: boolean): Promise<void>;
}
