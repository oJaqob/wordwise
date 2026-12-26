import { checkAbbreviationForms, checkAbbreviations } from "./abbreviations";
import { checkCapitalisation } from "./capitalisation";
import { checkCaptions } from "./captions";
import { checkDashes } from "./dashes";
import { checkDraft } from "./draft";
import { checkFormatting } from "./formatting";
import { checkHeadings } from "./headings";
import { checkHyphenation } from "./hyphenation";
import { checkLists } from "./lists";
import { checkBrackets, checkSerialComma } from "./punctuation";
import { checkRules } from "./rules";
import { checkSpelling } from "./spelling";
import { checkSpaces, checkStyle } from "./style";
import { checkTables } from "./tables";
import { checkTense } from "./tense";
import { withoutQuotes } from "./quotes";
import { occurrence } from "./text";
import type { CheckConfig, Issue, Occurrence, Para } from "./types";

/**
 * Runs every enabled check. Knows nothing about Word, and sends nothing anywhere.
 * Wording checks see quotations masked, so what someone said stays as they said it. Layout checks see everything.
 */
export function check(paras: Para[], config: CheckConfig): Issue[] {
  const on = config.enabled;
  const prose = config.keepQuotes === false ? paras : withoutQuotes(paras);
  const issues = [
    ...(on.rules ? checkRules(prose, config.rules) : []),
    ...(on.hyphenation ? checkHyphenation(prose) : []),
    ...(on.capitalisation ? checkCapitalisation(prose) : []),
    ...(on.tense ? checkTense(prose) : []),
    ...(on.abbreviations ? [...checkAbbreviations(prose), ...checkAbbreviationForms(prose)] : []),
    ...(on.dashes ? checkDashes(prose) : []),
    ...(on.spelling ? checkSpelling(prose) : []),
    ...(on.style ? checkStyle(prose) : []),
    ...(on.punctuation ? [...checkSerialComma(prose, config), ...checkBrackets(paras)] : []),
    ...(on.headings ? checkHeadings(paras) : []),
    ...(on.lists ? checkLists(paras) : []),
    ...(on.tables ? checkTables(paras) : []),
    ...(on.captions ? checkCaptions(paras) : []),
    ...(on.formatting ? checkFormatting(paras) : []),
    ...(on.draft ? checkDraft(paras) : []),
    ...(on.spaces ? checkSpaces(paras) : []),
  ];
  // Word finds a place by its text and how many times that text comes before it, quotations included.
  if (prose !== paras) {
    const seen = new Set<Occurrence>();
    for (const issue of issues) for (const at of [...issue.occurrences, ...issue.options.flatMap((o) => o.replacements.map((r) => r.at))]) seen.add(at);
    for (const at of seen) at.nth = occurrence(paras, at.para, at.start, at.end).nth;
  }
  for (const i of issues) i.occurrences.sort((a, b) => a.para - b.para || a.start - b.start);
  return issues.sort((a, b) => Number(a.maybe) - Number(b.maybe));
}

export * from "./types";
export { listAbbreviations } from "./abbreviations";
export { quotedSpans } from "./quotes";
