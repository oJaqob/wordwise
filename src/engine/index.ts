import { checkAbbreviationForms, checkAbbreviations } from "./abbreviations";
import { checkCapitalisation } from "./capitalisation";
import { checkCaptions } from "./captions";
import { checkCommas } from "./commas";
import { checkDashes } from "./dashes";
import { checkDates } from "./dates";
import { checkDraft } from "./draft";
import { checkFormatting } from "./formatting";
import { checkHeadings } from "./headings";
import { checkHyphenation } from "./hyphenation";
import { checkLists } from "./lists";
import { checkBrackets, checkQuoteMarks, checkQuotePlacement, checkSerialComma } from "./punctuation";
import { checkRules } from "./rules";
import { checkNumbers } from "./numbers";
import { checkContractions, checkSpelling } from "./spelling";
import { checkSpaces, checkStyle } from "./style";
import { checkTables } from "./tables";
import { checkTense } from "./tense";
import { withoutQuotes } from "./quotes";
import { checkFormalWords, checkWordyPhrases } from "./wording";
import { occurrence } from "./text";
import type { CheckConfig, Issue, Occurrence, Para } from "./types";

/**
 * Runs every enabled check. Knows nothing about Word, and sends nothing anywhere.
 * Wording checks see quotations masked, so what someone said stays as they said it. Layout checks see everything.
 */
export function check(paras: Para[], config: CheckConfig): Issue[] {
  const on = config.enabled;
  const prose = config.keepQuotes === false ? paras : withoutQuotes(paras);
  // Headers, footers, notes and comments are held to the same wording, but their layout is their own,
  // and a comment is a note to the author, not printed text. Headers and footers are page furniture: running
  // titles and page numbers, not sentences, so only the checks on spelling and wording reach them.
  const blank = (list: Para[], skip: (p: Para) => boolean) => (list.some(skip) ? list.map((p) => (skip(p) ? { text: "" } : p)) : list);
  const body = blank(paras, (p) => !!p.part);
  const printed = blank(paras, (p) => p.part?.kind === "comment");
  const furniture = (p: Para) => p.part?.kind === "header" || p.part?.kind === "footer";
  const sentences = blank(prose, furniture);
  const typeset = blank(printed, furniture);
  const issues = [
    ...(on.rules ? checkRules(prose, config.rules) : []),
    ...(on.hyphenation ? checkHyphenation(prose) : []),
    ...(on.capitalisation ? checkCapitalisation(sentences) : []),
    ...(on.tense ? checkTense(sentences) : []),
    ...(on.abbreviations ? [...checkAbbreviations(prose), ...checkAbbreviationForms(prose)] : []),
    ...(on.dashes ? checkDashes(sentences) : []),
    ...(on.spelling ? [...checkSpelling(prose), ...checkNumbers(sentences, config.figures !== false)] : []),
    ...(on.contractions ? checkContractions(prose) : []),
    ...(on.formal ? checkFormalWords(prose) : []),
    ...(on.wordy ? checkWordyPhrases(prose) : []),
    ...(on.commas ? checkCommas(sentences) : []),
    ...(on.dates ? checkDates(sentences) : []),
    ...(on.style ? checkStyle(prose) : []),
    ...(on.punctuation ? [...checkSerialComma(sentences, config), ...checkBrackets(typeset), ...checkQuoteMarks(typeset), ...checkQuotePlacement(typeset)] : []),
    ...(on.headings ? checkHeadings(body) : []),
    ...(on.lists ? checkLists(body) : []),
    ...(on.tables ? checkTables(body) : []),
    ...(on.captions ? checkCaptions(body) : []),
    ...(on.formatting ? checkFormatting(printed) : []),
    ...(on.draft ? checkDraft(printed) : []),
    ...(on.spaces ? checkSpaces(typeset) : []),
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
export { checkGrammar, dialectOf, RULES_OFF } from "./grammar";
