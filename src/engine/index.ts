import { checkAbbreviations } from "./abbreviations";
import { checkCapitalisation } from "./capitalisation";
import { checkHyphenation } from "./hyphenation";
import { checkRules } from "./rules";
import { checkTense } from "./tense";
import type { CheckConfig, Issue, Para } from "./types";

/** Runs every enabled check. Knows nothing about Word, and sends nothing anywhere. */
export function check(paras: Para[], config: CheckConfig): Issue[] {
  const on = config.enabled;
  const issues = [
    ...(on.rules ? checkRules(paras, config.rules) : []),
    ...(on.hyphenation ? checkHyphenation(paras) : []),
    ...(on.capitalisation ? checkCapitalisation(paras) : []),
    ...(on.tense ? checkTense(paras) : []),
    ...(on.abbreviations ? checkAbbreviations(paras) : []),
  ];
  for (const i of issues) i.occurrences.sort((a, b) => a.para - b.para || a.start - b.start);
  return issues.sort((a, b) => Number(a.maybe) - Number(b.maybe));
}

export * from "./types";
