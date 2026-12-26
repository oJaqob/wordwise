import { find } from "./text";
import type { CheckConfig, Issue, Occurrence, Para } from "./types";

/** Lists such as “red, green, and blue”: with or without the comma before the last item. */
function serialComma(paras: Para[], preference: CheckConfig["oxford"]): Issue[] {
  const hits = find(paras, /(?<=(?<![\p{L}\p{N}])\p{L}+, \p{L}+)(,?) (?:and|or)(?= \p{L})/gu);
  const withComma = hits.filter((h) => h.match[1]).map((h) => h.occ);
  const without = hits.filter((h) => !h.match[1]).map((h) => h.occ);
  const wanted = preference ?? (withComma.length >= without.length ? "always" : "never");
  const wrong = wanted === "always" ? without : withComma;
  // With no stated preference, only a mixture is a problem.
  if (!wrong.length || (!preference && (!withComma.length || !without.length))) return [];
  const label = wanted === "always" ? "Add the comma (red, green, and blue)" : "Remove the comma (red, green and blue)";
  return [
    {
      key: "punctuation:serial",
      check: "punctuation",
      title: preference ? "Lists that break your serial comma setting" : "Lists with and without a comma before “and”",
      note: `Using the ${wanted === "always" ? "serial comma" : "no serial comma"} style.`,
      maybe: true,
      occurrences: [...withComma, ...without],
      options: [{ label, count: 0, replacements: wrong.map((at) => ({ at, with: wanted === "always" ? `,${at.text}` : at.text.slice(1) })) }],
    },
  ];
}

const PAIRS: Record<string, string> = { "(": ")", "[": "]", "{": "}", "“": "”", "‘": "’" };

/** Brackets and double quotes that are opened and never closed, or the reverse. */
function brackets(paras: Para[]): Issue[] {
  const open: Occurrence[] = [];
  paras.forEach((para, p) => {
    const stack: { ch: string; at: number }[] = [];
    const flag = (at: number) => open.push({ para: p, start: at, end: at + 1, text: para.text[at], nth: para.text.slice(0, at).split(para.text[at]).length - 1 });
    for (let at = 0; at < para.text.length; at++) {
      const ch = para.text[at];
      if (ch in PAIRS && (ch !== "‘" || !/\p{L}$/u.test(para.text.slice(0, at)))) stack.push({ ch, at });
      else if (Object.values(PAIRS).includes(ch) && ch !== "’") {
        const top = stack[stack.length - 1];
        if (top && PAIRS[top.ch] === ch) stack.pop();
        else flag(at);
      }
    }
    stack.filter((s) => s.ch !== "‘").forEach((s) => flag(s.at));
    const straight = para.text.split("").reduce<number[]>((a, c, i) => (c === '"' ? [...a, i] : a), []);
    if (straight.length % 2) flag(straight[straight.length - 1]);
  });
  if (!open.length) return [];
  return [
    {
      key: "punctuation:brackets",
      check: "punctuation",
      title: "Brackets or quotation marks that are not closed",
      note: "Quotations can run over more than one paragraph, so check before changing anything.",
      maybe: true,
      occurrences: open,
      options: [],
    },
  ];
}

export const checkSerialComma = (paras: Para[], config: Pick<CheckConfig, "oxford">) => serialComma(paras, config.oxford);
export const checkBrackets = brackets;
