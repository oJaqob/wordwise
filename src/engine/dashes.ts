import { adaptCase, formOptions, mask, occurrence, tokenise } from "./text";
import type { Issue, Occurrence, Para } from "./types";

const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const UNITS = "one two three four five six seven eight nine".split(" ");
/** Prefixes that are written both ways: non-profit and nonexistent. */
const PREFIXES = "co non pre re anti semi multi inter intra over under sub super ultra pseudo counter mid post micro mini macro meta".split(" ");
const SEPARATORS: Record<string, string> = { "–": "en dash", "-": "hyphen", " ": "space" };

export function checkDashes(paras: Para[]): Issue[] {
  const issues: Issue[] = [];
  const all = paras.map((p) => tokenise(p.text));
  const words = new Set(all.flatMap((tokens) => tokens.map((t) => t.text.toLowerCase())));

  // Pairs of words joined by an en dash, and the same pair with a hyphen or a space.
  const pairs = new Map<string, Map<string, Occurrence[]>>();
  const letters = (s: string) => /^\p{L}{2,}$/u.test(s);
  const eachPair = (visit: (key: string, sep: string, occ: Occurrence) => void, only?: (sep: string) => boolean) =>
    all.forEach((tokens, p) => {
      for (let i = 0; i + 1 < tokens.length; i++) {
        const sep = tokens[i].gap;
        if (!(sep in SEPARATORS) || !letters(tokens[i].text) || !letters(tokens[i + 1].text)) continue;
        if (only && !only(sep)) continue;
        visit(
          (tokens[i].text + tokens[i + 1].text).toLowerCase(),
          sep,
          occurrence(paras, p, tokens[i].start, tokens[i + 1].end),
        );
      }
    });
  eachPair((key, sep, occ) => {
    const forms = pairs.get(key) ?? pairs.set(key, new Map()).get(key)!;
    (forms.get(sep) ?? forms.set(sep, []).get(sep)!).push(occ);
  }, (sep) => sep === "–");
  eachPair((key, sep, occ) => {
    pairs.get(key)?.get(sep)?.push(occ) ?? pairs.get(key)?.set(sep, [occ]);
  }, (sep) => sep !== "–");

  for (const [key, forms] of pairs) {
    if (forms.size < 2) continue;
    const kinds = [...forms.keys()];
    const swap = (at: Occurrence, label: string) => {
      const sep = Object.keys(SEPARATORS).find((s) => SEPARATORS[s] === label.split(" ").slice(-2).join(" ") || label.endsWith(SEPARATORS[s]))!;
      return at.text.replace(/[-– ]/, sep);
    };
    issues.push({
      key: `dashes:pair:${key}`,
      check: "dashes",
      title: kinds.map((s) => forms.get(s)![0].text).join(" / "),
      note: kinds.includes(" ") ? "Check whether this is one compound or two separate words." : undefined,
      maybe: kinds.includes(" "),
      occurrences: kinds.flatMap((s) => forms.get(s)!),
      options: formOptions(
        kinds.map((s) => ({ label: `${forms.get(s)![0].text} (${SEPARATORS[s]})`, occs: forms.get(s)! })),
        swap,
      ),
    });
  }

  // Numbers: sixty-six and thirty four.
  const numberForms = new Map<string, Occurrence[]>();
  const numbers = new RegExp(`(?<![\\p{L}])(${TENS.join("|")})([- ])(${UNITS.join("|")})(?![\\p{L}])`, "giu");
  paras.forEach((para, p) => {
    for (const m of mask(para.text).matchAll(numbers)) {
      const occ = occurrence(paras, p, m.index, m.index + m[0].length);
      (numberForms.get(m[2]) ?? numberForms.set(m[2], []).get(m[2])!).push(occ);
    }
  });
  if (numberForms.size > 1) {
    issues.push({
      key: "dashes:numbers",
      check: "dashes",
      title: "Numbers from 21 to 99 are written with and without a hyphen",
      maybe: false,
      occurrences: [...numberForms.values()].flat(),
      options: formOptions(
        [...numberForms].map(([sep, occs]) => ({ label: `${occs[0].text}${sep === "-" ? " (hyphen)" : " (space)"}`, occs })),
        (at, label) => at.text.replace(/[- ]/, label.includes("(hyphen)") ? "-" : " "),
      ),
    });
  }

  // Prefixes: non-profit and nonexistent should be treated alike.
  for (const prefix of PREFIXES) {
    const hyphenated: Occurrence[] = [];
    const closed: Occurrence[] = [];
    all.forEach((tokens, p) => {
      tokens.forEach((t, i) => {
        const low = t.text.toLowerCase();
        if (low === prefix && t.gap === "-" && tokens[i + 1] && /^\p{L}{3,}$/u.test(tokens[i + 1].text)) {
          hyphenated.push(occurrence(paras, p, t.start, tokens[i + 1].end));
        } else if (low.startsWith(prefix) && t.gap !== "-" && tokens[i - 1]?.gap !== "-") {
          const rest = low.slice(prefix.length);
          if (rest.length >= 4 && words.has(rest) && !(prefix === "over" || prefix === "under") ) {
            closed.push(occurrence(paras, p, t.start, t.end));
          }
        }
      });
    });
    // Closed forms count only when their second half also stands alone in the text.
    if (!hyphenated.length || !closed.length) continue;
    issues.push({
      key: `dashes:prefix:${prefix}`,
      check: "dashes",
      title: `“${prefix}” is hyphenated in some words and joined in others`,
      note: "Prefixes are often hyphenated before a capital or a vowel, so this may be deliberate.",
      maybe: true,
      occurrences: [...hyphenated, ...closed],
      options: formOptions(
        [
          { label: `${hyphenated[0].text} (hyphen)`, occs: hyphenated },
          { label: `${closed[0].text} (joined)`, occs: closed },
        ],
        (at, label) =>
          label.includes("(hyphen)")
            ? adaptCase(at.text, at.text.slice(0, prefix.length)) + "-" + at.text.slice(prefix.length)
            : at.text.replace("-", ""),
      ),
    });
  }
  return issues;
}
