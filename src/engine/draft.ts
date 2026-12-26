import { find } from "./text";
import type { Issue, Para } from "./types";

const MARKERS: [string, RegExp][] = [
  ["Notes to self such as TODO, TBC or XXX", /(?<![\p{L}\p{N}])(?:TODO|TBC|TBD|TBA|XXX+|FIXME|FIX ME|NB)(?![\p{L}\p{N}])/gu],
  ["Placeholder text", /(?<![\p{L}\p{N}])(?:lorem ipsum|insert [^.\n]{0,40} here|add [^.\n]{0,40} here|\[insert[^\]\n]*\]|\[add[^\]\n]*\]|click here to enter)(?![\p{L}\p{N}])/giu],
  ["Marker characters", /\?\?+|\*\*\*+|<<[^>\n]*>>|\[\s*\]/gu],
];

/** Comments and placeholders that were left in the text. */
export function checkDraft(paras: Para[]): Issue[] {
  return MARKERS.flatMap(([title, re]) => {
    const hits = find(paras, re).map((h) => h.occ);
    return hits.length
      ? [{ key: `draft:${title}`, check: "draft" as const, title, maybe: false, occurrences: hits, options: [] }]
      : [];
  });
}
