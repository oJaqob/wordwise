import { checkAbbreviationForms, checkAbbreviations } from "./abbreviations";
import { checkCapitalisation } from "./capitalisation";
import { checkCaptions } from "./captions";
import { checkDashes } from "./dashes";
import { checkDraft } from "./draft";
import { checkFormatting } from "./formatting";
import { checkHeadings } from "./headings";
import { checkHyphenation } from "./hyphenation";
import { checkLists } from "./lists";
import { checkPunctuation } from "./punctuation";
import { checkRules } from "./rules";
import { checkSpelling } from "./spelling";
import { checkSpaces, checkStyle } from "./style";
import { checkTables } from "./tables";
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
    ...(on.abbreviations ? [...checkAbbreviations(paras), ...checkAbbreviationForms(paras)] : []),
    ...(on.dashes ? checkDashes(paras) : []),
    ...(on.spelling ? checkSpelling(paras) : []),
    ...(on.style ? checkStyle(paras) : []),
    ...(on.punctuation ? checkPunctuation(paras, config) : []),
    ...(on.headings ? checkHeadings(paras) : []),
    ...(on.lists ? checkLists(paras) : []),
    ...(on.tables ? checkTables(paras) : []),
    ...(on.captions ? checkCaptions(paras) : []),
    ...(on.formatting ? checkFormatting(paras) : []),
    ...(on.draft ? checkDraft(paras) : []),
    ...(on.spaces ? checkSpaces(paras) : []),
  ];
  for (const i of issues) i.occurrences.sort((a, b) => a.para - b.para || a.start - b.start);
  return issues.sort((a, b) => Number(a.maybe) - Number(b.maybe));
}

export * from "./types";
export { listAbbreviations } from "./abbreviations";
