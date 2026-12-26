import { capitalise, escapeRegExp, mask, occurrence } from "./text";
import type { Issue, Para, Rule } from "./types";

/** Longest search text Word accepts, with some room to spare. */
export const MAX_FIND = 200;

function matchCaseOf(found: string, replacement: string): string {
  if (found.length > 1 && found === found.toUpperCase() && found !== found.toLowerCase()) return replacement.toUpperCase();
  return /^\p{Lu}/u.test(found) ? capitalise(replacement) : replacement;
}

const wildcard = (find: string) =>
  find.split(/([*?])/).map((s) => (s === "*" ? "[\\p{L}\\p{N}]*" : s === "?" ? "[\\p{L}\\p{N}]" : escapeRegExp(s))).join("");

export function checkRules(paras: Para[], rules: Rule[]): Issue[] {
  const issues: Issue[] = [];
  rules.forEach((rule) => {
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
