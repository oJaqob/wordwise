import type { Para } from "./types";

/** Stands in for quoted text, so checks step over it without anything moving. Not a letter, space or punctuation. */
export const QUOTED = "";

const LETTER = /[\p{L}\p{N}]/u;
const BEFORE_OPEN = /^$|[\s([{—–/-]$/u;
const AFTER_CLOSE = /^$|^[\s.,;:!?)\]}—–/-]/u;

/**
 * The stretches of a paragraph inside quotation marks, as [start, end) of the quoted words, marks excluded.
 * Apostrophes (it’s, the authors’ view) look like closing single quotes, so a single quote only opens
 * after a space or bracket and only closes before one.
 */
export function quotedSpans(text: string): [number, number][] {
  const spans: [number, number][] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    const before = text.slice(Math.max(0, i - 1), i);
    const after = text[i + 1] ?? "";
    let close = -1;
    if (ch === "“") close = text.indexOf("”", i + 1);
    else if (ch === '"' && BEFORE_OPEN.test(before)) close = text.indexOf('"', i + 1);
    else if ((ch === "‘" || ch === "'") && BEFORE_OPEN.test(before) && after && !/\s/.test(after)) {
      const shut = ch === "‘" ? "’" : "'";
      for (let j = i + 1; j < text.length; j++) {
        if (text[j] === shut && !/\s/.test(text[j - 1]) && AFTER_CLOSE.test(text.slice(j + 1, j + 2)) && !(LETTER.test(text[j - 1]) && LETTER.test(text[j + 1] ?? ""))) {
          close = j;
          break;
        }
      }
    } else {
      i++;
      continue;
    }
    // A quotation running into the next paragraph opens it and closes later: mask to the end.
    if (close < 0 && /^\s*$/.test(text.slice(0, i)) && ch !== "'") close = text.length;
    if (close < 0) {
      i++;
      continue;
    }
    if (close > i + 1) spans.push([i + 1, close]);
    i = close + 1;
  }
  return spans;
}

/** The paragraphs with quoted words masked, so consistency checks leave quotations exactly as written. */
export function withoutQuotes(paras: Para[]): Para[] {
  return paras.map((p) => {
    if (p.quote) return { ...p, text: p.text.replace(/\S/g, QUOTED) };
    const spans = quotedSpans(p.text);
    if (!spans.length) return p;
    let text = p.text;
    for (const [start, end] of spans) text = text.slice(0, start) + QUOTED.repeat(end - start) + text.slice(end);
    return { ...p, text };
  });
}
