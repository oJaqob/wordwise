import { capitalise, escapeRegExp, mask, occurrence, tokenise } from "./text";
import type { Issue, Para, Rule } from "./types";

/** Longest search text Word accepts, with some room to spare. */
export const MAX_FIND = 200;

function matchCaseOf(found: string, replacement: string): string {
  if (found.length > 1 && found === found.toUpperCase() && found !== found.toLowerCase()) return replacement.toUpperCase();
  return /^\p{Lu}/u.test(found) ? capitalise(replacement) : replacement;
}

const wildcard = (find: string) =>
  find.split(/([*?])/).map((s) => (s === "*" ? "[\\p{L}\\p{N}]*" : s === "?" ? "[\\p{L}\\p{N}]" : escapeRegExp(s))).join("");

/** Letters that differ between two strings, counting a swap of neighbours as one. */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

/** Text that is nearly, but not exactly, the preferred wording: “Hampshire Country Council”. */
function checkSimilar(paras: Para[], rule: Rule): Issue[] {
  const preferred = (rule.replace || rule.find).trim();
  const want = tokenise(preferred);
  const target = want.map((t) => t.text.toLowerCase()).join(" ");
  if (!want.length || target.length < 5) return [];
  const allowed = Math.max(1, Math.floor(target.length / 8));
  const replacements = paras.flatMap((para, p) => {
    const tokens = tokenise(para.text);
    return tokens.slice(0, tokens.length - want.length + 1).flatMap((_, i) => {
      const span = tokens.slice(i, i + want.length);
      if (span.slice(0, -1).some((t) => !/^[\s-]+$/.test(t.gap))) return [];
      const text = span.map((t) => t.text.toLowerCase()).join(" ");
      const off = distance(text, target);
      if (off === 0 || off > allowed || text.length < 5) return [];
      const at = occurrence(paras, p, span[0].start, span[span.length - 1].end);
      return at.text === preferred ? [] : [{ at, with: preferred }];
    });
  });
  if (!replacements.length) return [];
  return [
    {
      key: `rules:similar:${preferred}`,
      check: "rules",
      title: `Near misses of “${preferred}”`,
      note: "These are spelled almost, but not quite, like your preferred wording.",
      maybe: true,
      occurrences: replacements.map((r) => r.at),
      options: [{ label: preferred, count: 0, replacements }],
    },
  ];
}

export function checkRules(paras: Para[], rules: Rule[]): Issue[] {
  const issues: Issue[] = [];
  rules.forEach((rule) => {
    if (rule.similar) issues.push(...checkSimilar(paras, rule));
    const find = rule.find.trim();
    if (!find || find.length > MAX_FIND) return;
    const flags = rule.matchCase ? "gu" : "giu";
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${rule.wildcard ? wildcard(find) : escapeRegExp(find)}(?![\\p{L}\\p{N}])`, flags);
    // Where the preferred text contains the text to find ("staff" to "staff members"), leave correct uses alone.
    const offset = rule.replace.toLowerCase().indexOf(find.toLowerCase());

    const replacements = paras.flatMap((para, p) =>
      [...mask(para.text).matchAll(pattern)].flatMap((m) => {
        const at = occurrence(paras, p, m.index, m.index + m[0].length);
        const text = rule.matchCase ? rule.replace : matchCaseOf(at.text, rule.replace);
        if (text === at.text) return [];
        if (offset >= 0 && rule.replace.length > find.length) {
          const from = m.index - offset;
          if (from >= 0 && para.text.slice(from, from + rule.replace.length).toLowerCase() === rule.replace.toLowerCase()) return [];
        }
        return [{ at, with: text }];
      }),
    );
    if (!replacements.length) return;
    issues.push({
      key: `rules:${find}:${rule.replace}`,
      check: "rules",
      title: rule.replace ? `${find} → ${rule.replace}` : `Avoid “${find}”`,
      note: rule.note,
      maybe: false,
      occurrences: replacements.map((r) => r.at),
      // With no preferred text the rule only flags, because deleting words can break the sentence.
      options: rule.replace ? [{ label: rule.replace, count: 0, replacements }] : [],
    });
  });
  return issues;
}
