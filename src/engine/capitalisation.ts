import { capitalise, isLower, isTitle, isUpper, occurrence, SMALL, tokenise, type Token } from "./text";
import type { Issue, Occurrence, Para } from "./types";

/**
 * Finds words and phrases that are capitalised in one place and not in another, mid-sentence.
 * Capitalised words next to each other are treated as one phrase, so the "Force" in a team's
 * name is not compared with an ordinary "force".
 */
type Form = "caps" | "lower" | "mixed";

/** Different words, or names, when capitalised. */
const DIFFERENT = new Set(
  ("may march august will mark bill rose grace frank jack hope faith joy dawn art rob pat sue drew grant dean " +
    "polish turkey china god internet earth sun moon monday tuesday wednesday thursday friday saturday sunday").split(" "),
);

const startsSentence = (tokens: Token[], i: number) =>
  i === 0 || /[.!?:“"‘\n\t\v•]/.test(tokens[i - 1].gap);

function isTitleCased(tokens: Token[]): boolean {
  const words = tokens.filter((t) => t.text.length > 3);
  return words.length >= 2 && words.every((t) => isTitle(t.text) || isUpper(t.text));
}

function applyForm(form: Form, raw: string): string {
  return raw.replace(/[\p{L}\p{N}]+/gu, (w) =>
    isUpper(w) || w.toLowerCase() === "of" ? w : form === "caps" ? capitalise(w) : w.toLowerCase(),
  );
}

export function checkCapitalisation(paras: Para[]): Issue[] {
  const all = paras.map((p) => {
    const tokens = p.heading ? [] : tokenise(p.text);
    return isTitleCased(tokens) ? [] : tokens;
  });
  const isCap = (t: Token | undefined) => !!t && (isTitle(t.text) || isUpper(t.text));

  const caps = new Map<string, Occurrence[]>();
  const insideRun = new Set<string>();
  all.forEach((tokens, p) => {
    for (let i = 0; i < tokens.length; i++) {
      if (!isCap(tokens[i])) continue;
      const first = startsSentence(tokens, i);
      // "The Government": the opening word proves nothing, so start the phrase after it.
      if (first && (SMALL.has(tokens[i].text.toLowerCase()) || tokens[i].gap !== " " || !isCap(tokens[i + 1]))) continue;
      let j = i;
      for (;;) {
        if (tokens[j].gap === " " && isCap(tokens[j + 1])) j++;
        else if (tokens[j].gap === " " && tokens[j + 1]?.text === "of" && tokens[j + 1].gap === " " && isCap(tokens[j + 2])) j += 2;
        else break;
      }
      const run = tokens.slice(i, j + 1);
      for (let k = i; k <= j; k++) insideRun.add(`${p}:${k}`);
      const next = tokens[j].gap === " " ? tokens[j + 1]?.text : undefined;
      const labelled = !!next && /^(\d+\p{L}?|\p{Lu})$/u.test(next) && next !== "I" && next !== "A"; // Section 3, Appendix B
      const partOfCompound = tokens[j].gap === "-" || tokens[i - 1]?.gap === "-";
      const key = run.map((t) => t.text.toLowerCase()).join(" ");
      if (!labelled && !partOfCompound && run.some((t) => isTitle(t.text)) && !DIFFERENT.has(key) && !SMALL.has(run[0].text.toLowerCase())) {
        const occ = occurrence(paras, p, tokens[i].start, tokens[j].end);
        (caps.get(key) ?? caps.set(key, []).get(key)!).push(occ);
      }
      i = j;
    }
  });

  const others = new Map<string, Map<Form, Occurrence[]>>();
  const longest = Math.max(1, ...[...caps.keys()].map((k) => k.split(" ").length));
  all.forEach((tokens, p) => {
    for (let i = 0; i < tokens.length; i++) {
      let key = "";
      for (let j = i; j < Math.min(tokens.length, i + longest); j++) {
        if (j > i && tokens[j - 1].gap !== " ") break;
        key += (j > i ? " " : "") + tokens[j].text.toLowerCase();
        if (!caps.has(key)) continue;
        const span = tokens.slice(i, j + 1);
        const words = span.filter((t) => !isUpper(t.text) && t.text !== "of");
        // A capital that only opens the sentence counts as lower case, and needs no change either way.
        const judged = startsSentence(tokens, i) && isTitle(span[0].text) ? words.filter((t) => t !== span[0]) : words;
        if (!judged.length || judged.every((t) => isTitle(t.text))) continue;
        if (judged !== words && judged.every((t) => isLower(t.text))) continue;
        if (tokens[j].gap === "-" || tokens[i - 1]?.gap === "-") continue;
        const lower = judged.every((t) => isLower(t.text));
        // "Greater Manchester police": part of it belongs to a longer name.
        if (!lower && words.length > 1 && insideRun.has(`${p}:${i}`) && insideRun.has(`${p}:${i - 1}`)) continue;
        const form: Form = lower ? "lower" : "mixed";
        const forms = others.get(key) ?? others.set(key, new Map()).get(key)!;
        (forms.get(form) ?? forms.set(form, []).get(form)!).push(occurrence(paras, p, tokens[i].start, tokens[j].end));
      }
    }
  });

  const issues: Issue[] = [];
  for (const [key, forms] of others) {
    const capped = caps.get(key)!;
    const lower = forms.get("lower") ?? [];
    const everything = [...capped, ...lower, ...(forms.get("mixed") ?? [])];
    const option = (form: "caps" | "lower", occs: Occurrence[]) => ({
      label: applyForm(form, capped[0].text),
      count: occs.length,
      replacements: everything
        .filter((o) => !occs.includes(o))
        .map((at) => ({ at, with: applyForm(form, at.text) }))
        .filter((r) => r.with !== r.at.text),
    });
    const options = [option("caps", capped), option("lower", lower)].sort((a, b) => b.count - a.count);
    issues.push({
      key: `capitalisation:${key}`,
      check: "capitalisation",
      title: options.map((o) => o.label).join(" / "),
      maybe: false,
      occurrences: everything,
      options,
    });
  }
  return issues;
}
