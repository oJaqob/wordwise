import type { Lint, Linter } from "harper.js";
import { QUOTED, withoutQuotes } from "./quotes";
import { spellingVariety } from "./spelling";
import { occurrence } from "./text";
import type { CheckConfig, Issue, Occurrence, Para, Replacement } from "./types";

/**
 * Grammar, from Harper (github.com/automattic/harper), which runs on this device like every other check.
 * Harper's own spelling, repeated-word and regional-spelling findings are left out: Word already underlines
 * misspellings, and the spelling check covers the rest in its own way. So are the rules other checks own.
 */
const LEFT_OUT = new Set(["Spelling", "Repetition", "Regionalism"]);
export const RULES_OFF = ["SpellCheck", "RepeatedWords", "Regionalisms", "OxfordComma", "NoOxfordComma", "SpelledNumbers", "LongSentences"];
/** Advice rather than a mistake. */
const ADVICE = new Set(["Style", "Readability", "Enhancement", "Redundancy"]);

/** Which English Harper should hold the document to, from the spelling it mostly uses. British when unclear. */
export const dialectOf = (paras: Para[]): "british" | "american" => spellingVariety(paras) ?? "british";

const GAP = "\n\n";

/** Turns `code` in Harper's messages into the quotation marks the rest of the panel uses. */
const tidy = (message: string) => message.replace(/`([^`]+)`/g, "“$1”");

interface Found {
  at: Occurrence;
  fixes: { label: string; with: string }[];
}

/** Finds grammar mistakes with the given Harper linter. Text in quotations is left as written, as for the wording checks. */
export async function checkGrammar(paras: Para[], linter: Pick<Linter, "lint">, config: Pick<CheckConfig, "keepQuotes" | "stronger"> = {}): Promise<Issue[]> {
  const prose = config.keepQuotes === false ? paras : withoutQuotes(paras);
  // Page furniture, comments and contents entries aren't sentences someone reads as prose.
  const skip = (p: Para) => p.contents || p.part?.kind === "header" || p.part?.kind === "footer" || p.part?.kind === "comment";
  const starts: number[] = [];
  let text = "";
  // Left-out text becomes spaces, so places keep their offsets; anything Harper finds touching it is dropped.
  let hidden = "";
  prose.forEach((p, i) => {
    if (i) text += GAP;
    starts.push(text.length);
    const out = skip(p) ? p.text.replace(/./gsu, (c) => " ".repeat(c.length)) : p.text;
    text += out.replaceAll(QUOTED, " ");
    hidden = hidden.padEnd(starts[i], "0") + (skip(p) ? "1".repeat(p.text.length) : out.replace(/[\s\S]/g, (c) => (c === QUOTED ? "1" : "0")));
  });
  if (!text.trim()) return [];

  const groups = new Map<string, { kind: string; message: string; found: Found[] }>();
  for (const lint of await linter.lint(text, { language: "plaintext" })) {
    const kind = lint.lint_kind();
    if (LEFT_OUT.has(kind)) continue;
    // "Enhancement" is Harper nudging toward a more vivid word, which reads as exaggeration to many writers.
    if (kind === "Enhancement" && !config.stronger) continue;
    const { start, end } = lint.span();
    const para = findPara(starts, start);
    const offset = starts[para];
    if (end - offset > paras[para].text.length || end <= start) continue;
    // Spacing is the spaces check's job, and a mistake that runs into a quotation isn't one to fix.
    if (hidden.slice(Math.max(0, start - 1), end + 1).includes("1")) continue;
    const at = occurrence(paras, para, start - offset, end - offset);
    if (!at.text.trim()) continue;
    const all = suggestions(lint, at.text);
    // For a missing space Harper lists every split into two words ("car park", "carp ark"); the first is its best.
    const fixes = lint.message().includes("missing space between words") ? all.slice(0, 1) : all;
    // Harper reads "overheard" as a bare verb ("over" + "heard") and says it clashes with its pronoun, with no fix to offer.
    if (kind === "Agreement" && !fixes.length && /^overheard$/i.test(at.text)) continue;
    // "Told to me" is correct: Harper takes "told" for the start of "to tell someone", and its "missing a preposition" lint comes with nothing to fix.
    if (/should not be preceded by the preposition/.test(lint.message()) && /\btold\s+$/i.test(paras[para].text.slice(0, at.start))) continue;
    if (!fixes.length && lint.message().includes("missing a preposition")) continue;
    const after = paras[para].text.slice(at.end);
    // "Their Right Care, Right Person policy": Harper stumbles on a capitalised name after "their" and offers "there".
    if (/^their$/i.test(at.text) && /^\s+\p{Lu}/u.test(after)) continue;
    // "A&E" is a name, not the article "a", and "ss." before a number is the abbreviation for "sections".
    if (/^A$/.test(at.text) && after.startsWith("&")) continue;
    if (/^ss$/i.test(at.text) && /^\.\s*\d/.test(after)) continue;
    const key = `grammar:${kind}:${at.text.toLowerCase()}:${fixes.map((f) => f.with.toLowerCase()).join("|")}`;
    const group = groups.get(key) ?? { kind, message: tidy(lint.message()), found: [] };
    group.found.push({ at, fixes });
    groups.set(key, group);
  }

  return [...groups].map(([key, { kind, message, found }]) => {
    const [first] = found;
    const fix = first.fixes[0];
    const options = first.fixes.map((f, i) => {
      const replacements: Replacement[] = found.flatMap((x) => (x.fixes[i] ? [{ at: x.at, with: x.fixes[i].with }] : []));
      return { label: f.label, action: !f.with, count: 0, replacements };
    });
    return {
      key,
      check: "grammar" as const,
      title: fix ? (fix.with ? `${first.at.text} → ${fix.with}` : `Remove “${first.at.text}”`) : first.at.text,
      note: message,
      maybe: ADVICE.has(kind),
      occurrences: found.map((x) => x.at),
      options,
    };
  });
}

/** The paragraph a place in the joined text falls in. */
function findPara(starts: number[], at: number) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= at) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Harper's suggestions as the text to put in place of the flagged words, without repeats. */
function suggestions(lint: Lint, problem: string) {
  const seen = new Set<string>();
  const out: { label: string; with: string }[] = [];
  for (const s of lint.suggestions()) {
    const kind = s.kind();
    const text = s.get_replacement_text();
    // SuggestionKind: 0 replaces, 1 removes, 2 inserts after.
    const replacement = kind === 1 ? "" : kind === 2 ? problem + text : text;
    if (seen.has(replacement) || replacement === problem) continue;
    seen.add(replacement);
    out.push({ label: replacement || "Remove it", with: replacement });
  }
  return out;
}
