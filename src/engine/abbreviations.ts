import { escapeRegExp, find, formOptions, mask, mostCommon, occurrence, SMALL, times } from "./text";
import type { Issue, Occurrence, Para } from "./types";

interface Definition {
  long: string;
  longAt: Occurrence;
  at: Occurrence;
}

const before = (a: Occurrence, b: Occurrence) => a.para < b.para || (a.para === b.para && a.start < b.start);

/** Finds where the full name behind an abbreviation starts, reading back from the end of `text`. */
export function longFormStart(text: string, abbr: string): number | null {
  const letters = [...abbr.replace(/[^A-Z]/g, "").toLowerCase()];
  const words = [...text.matchAll(/[\p{L}\p{N}]+/gu)];

  // First choice: every letter is the initial of a word, stepping over "of", "and" and so on.
  let w = words.length - 1;
  let start: number | null = null;
  let i = letters.length - 1;
  for (; i >= 0 && w >= 0; w--) {
    const word = words[w][0].toLowerCase();
    if (word[0] === letters[i]) {
      start = words[w].index;
      i--;
    } else if (!SMALL.has(word)) break;
  }
  if (i < 0) return start;

  // Otherwise allow letters inside words: Hypertext Markup Language (HTML).
  const low = text.toLowerCase();
  let pos = low.length - 1;
  for (let k = letters.length - 1; k >= 0; k--) {
    while (pos >= 0 && (low[pos] !== letters[k] || (k === 0 && /[\p{L}\p{N}]/u.test(low[pos - 1] ?? "")))) pos--;
    if (pos < 0) return null;
    pos--;
  }
  const long = text.slice(pos + 1).split(/[\s-]+/).filter(Boolean);
  const plausible = long.length < letters.length && !SMALL.has(long[0].toLowerCase()) && long.every((x) => /^\p{Lu}/u.test(x) || SMALL.has(x));
  return plausible ? pos + 1 : null;
}

function collect(paras: Para[]) {
  const uses = new Map<string, Occurrence[]>();
  const defs = new Map<string, Definition[]>();

  paras.forEach((para, p) => {
    const text = mask(para.text);
    if (!/\p{Ll}/u.test(text)) return; // Written all in capitals, so capitals mean nothing.
    for (const m of text.matchAll(/(?<![\p{L}\p{N}])([A-Z][A-Z0-9&]*[A-Z0-9])(s?)(?![\p{L}\p{N}])/gu)) {
      const abbr = m[1];
      if (abbr.replace(/[^A-Z]/g, "").length < 2 || abbr.length > 8) continue;
      const at = occurrence(paras, p, m.index, m.index + m[0].length);
      (uses.get(abbr) ?? uses.set(abbr, []).get(abbr)!).push(at);

      let from: number | null = null;
      let to = 0;
      const after = text.slice(at.end);
      if (text[at.start - 1] === "(" && after[0] === ")") {
        const sentence = text.lastIndexOf(". ", at.start) + 1;
        const lead = text.slice(sentence, at.start - 1).trimEnd();
        const rel = longFormStart(lead, abbr);
        if (rel !== null) [from, to] = [sentence + rel, sentence + lead.length];
      } else {
        const inside = /^ \(([^()]+)\)/.exec(after);
        if (inside && longFormStart(inside[1], abbr) === 0) [from, to] = [at.end + 2, at.end + 2 + inside[1].length];
      }
      if (from !== null) {
        const longAt = occurrence(paras, p, from, to);
        (defs.get(abbr) ?? defs.set(abbr, []).get(abbr)!).push({ long: longAt.text, longAt, at });
      }
    }
  });

  return { uses, defs };
}

/** Each abbreviation that is spelled out somewhere, with its full name. */
export function listAbbreviations(paras: Para[]): { abbr: string; long: string }[] {
  return [...collect(paras).defs]
    .map(([abbr, d]) => ({ abbr, long: mostCommon(d.map((x) => x.long)) }))
    .sort((x, y) => x.abbr.localeCompare(y.abbr));
}

export function checkAbbreviations(paras: Para[]): Issue[] {
  const { uses, defs } = collect(paras);
  const issues: Issue[] = [];
  const push = (kind: string, abbr: string, title: string, occurrences: Occurrence[], extra: Partial<Issue> = {}) =>
    issues.push({ key: `abbreviations:${kind}:${abbr}`, check: "abbreviations", title, maybe: false, occurrences, options: [], ...extra });

  for (const [abbr, at] of uses) {
    const d = defs.get(abbr);
    if (!d) continue;
    const names = [...new Set(d.map((x) => x.long.toLowerCase()))];
    if (names.length > 1) {
      push("conflict", abbr, `${abbr} is defined in different ways`, d.map((x) => x.longAt), { note: d.map((x) => x.long).join(" / ") });
    } else if (d.length > 1) {
      push("repeat", abbr, `${abbr} is defined ${times(d.length)}`, d.map((x) => x.at));
    }
    const early = at.filter((o) => before(o, d[0].at) && !paras[o.para].heading);
    if (early.length) push("early", abbr, `${abbr} is used before it is defined`, [...early, d[0].at]);
    if (at.length === d.length) push("unused", abbr, `${abbr} is defined but not used again`, d.map((x) => x.at));

    // The full name still appearing after the abbreviation was introduced.
    if (names.length === 1) {
      const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(d[0].long)}(?![\\p{L}\\p{N}])`, "giu");
      const spelled = paras.flatMap((para, p) =>
        para.heading ? [] : [...para.text.matchAll(pattern)].map((m) => occurrence(paras, p, m.index, m.index + m[0].length)),
      ).filter((o) => before(d[0].at, o) && !d.some((x) => x.longAt.para === o.para && x.longAt.start === o.start));
      if (spelled.length) {
        push("spelled", abbr, `${mostCommon(spelled.map((o) => o.text))} is written out after ${abbr} is defined`, spelled, {
          maybe: true,
          note: "Check that “a” or “an” still fits if you change it.",
          options: [{ label: abbr, count: at.length, replacements: spelled.map((o) => ({ at: o, with: abbr })) }],
        });
      }
    }
  }
  return issues;
}

/** Abbreviations written two ways: NASA and Nasa, or U.S. and US. */
export function checkAbbreviationForms(paras: Para[]): Issue[] {
  const issues: Issue[] = [];
  const caps = new Map<string, Occurrence[]>();
  for (const { occ } of find(paras, /(?<![\p{L}\p{N}])\p{Lu}{2,6}(?![\p{L}\p{N}])/gu)) caps.set(occ.text.toLowerCase(), [...(caps.get(occ.text.toLowerCase()) ?? []), occ]);
  for (const [low, upper] of caps) {
    const mixed = find(paras, new RegExp(`(?<![\\p{L}\\p{N}])${low[0].toUpperCase()}${low.slice(1)}(?![\\p{L}\\p{N}])`, "gu")).map((h) => h.occ);
    if (!mixed.length) continue;
    issues.push({
      key: `abbreviations:case:${low}`,
      check: "abbreviations",
      title: `${upper[0].text} / ${mixed[0].text}`,
      note: "The abbreviation is written in capitals and in lower case.",
      maybe: true,
      occurrences: [...upper, ...mixed],
      options: formOptions(
        [
          { label: upper[0].text, occs: upper },
          { label: mixed[0].text, occs: mixed },
        ],
        (_, label) => label,
      ),
    });
  }
  const dotted = new Map<string, Occurrence[]>();
  for (const { occ } of find(paras, /(?<![\p{L}\p{N}])(?:\p{Lu}\.){2,}/gu)) dotted.set(occ.text.replace(/\./g, ""), [...(dotted.get(occ.text.replace(/\./g, "")) ?? []), occ]);
  for (const [letters, withDots] of dotted) {
    const plain = find(paras, new RegExp(`(?<![\\p{L}\\p{N}.])${letters}(?![\\p{L}\\p{N}.])`, "gu")).map((h) => h.occ);
    if (!plain.length) continue;
    issues.push({
      key: `abbreviations:dots:${letters}`,
      check: "abbreviations",
      title: `${withDots[0].text} / ${letters}`,
      note: "The abbreviation is written with and without full stops.",
      maybe: false,
      occurrences: [...withDots, ...plain],
      options: formOptions(
        [
          { label: withDots[0].text, occs: withDots },
          { label: letters, occs: plain },
        ],
        (_, label) => label,
      ),
    });
  }
  return issues;
}
