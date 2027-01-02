import { find, formOptions, occurrence } from "./text";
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

const PAIRS: Record<string, string> = { "(": ")", "[": "]", "{": "}", "“": "”" };
const CLOSERS = ")]}”";
const LETTER = /[\p{L}\p{N}]/u;
const BEFORE_OPEN = /^$|[\s([{—–/-]$/u;

/** A ’ that ends a quotation rather than being an apostrophe (it’s, don’t) or a possessive in the middle of a word. */
const endsQuote = (text: string, at: number) => at > 0 && !/\s/.test(text[at - 1]) && !(LETTER.test(text[at - 1]) && LETTER.test(text[at + 1] ?? ""));
/** A ‘ that begins a quotation rather than standing in for a dropped letter (‘tis) or digits (‘90s). */
const startsQuote = (text: string, at: number) =>
  !/\p{L}$/u.test(text.slice(0, at)) && /^\S/.test(text.slice(at + 1)) && !/^(?:\d\d|(?:tis|twas|til|cause|em)(?![\p{L}]))/iu.test(text.slice(at + 1));

/** Brackets and quotation marks that are opened and never closed, or the reverse. */
function brackets(paras: Para[]): Issue[] {
  const open: Occurrence[] = [];
  const backwards: Occurrence[] = [];
  const unclosed: Occurrence[] = [];
  paras.forEach((para, p) => {
    const text = para.text;
    const stack: { ch: string; at: number }[] = [];
    const flag = (at: number) => open.push({ para: p, start: at, end: at + 1, text: text[at], nth: text.slice(0, at).split(text[at]).length - 1 });
    for (let at = 0; at < text.length; at++) {
      const ch = text[at];
      if (ch === "’") {
        if (stack[stack.length - 1]?.ch === "‘" && endsQuote(text, at)) stack.pop();
      } else if (ch === "‘") {
        if (startsQuote(text, at)) {
          const lead = /([,;:.])\s+$/u.exec(text.slice(0, at));
          if (stack[stack.length - 1]?.ch === "‘" && lead) {
            // Single quotes don't nest here, so a new ‘ after a comma means the last quotation was never closed.
            stack.pop();
            const comma = at - lead[0].length;
            unclosed.push(occurrence(paras, p, comma, comma + 1));
          }
          stack.push({ ch, at });
        } else if (stack[stack.length - 1]?.ch === "‘" && !LETTER.test(text[at + 1] ?? "")) {
          // A ‘ with nothing after it can't open a quotation: it is a closing mark typed after a space, which Word curled the wrong way.
          stack.pop();
          const from = /\s/.test(text[at - 1] ?? "") && at > 1 ? at - 1 : at;
          backwards.push(occurrence(paras, p, from, at + 1));
        }
      } else if (ch in PAIRS) stack.push({ ch, at });
      else if (CLOSERS.includes(ch)) {
        while (stack[stack.length - 1]?.ch === "‘") flag(stack.pop()!.at);
        const top = stack[stack.length - 1];
        if (top && PAIRS[top.ch] === ch) stack.pop();
        else flag(at);
      }
    }
    stack.forEach((s) => flag(s.at));
    const straight = text.split("").reduce<number[]>((a, c, i) => (c === '"' ? [...a, i] : a), []);
    if (straight.length % 2) flag(straight[straight.length - 1]);
  });
  const turned: Issue[] = backwards.length
    ? [
        {
          key: "punctuation:wrong-way-quote",
          check: "punctuation",
          title: "Closing quotation mark facing the wrong way",
          note: "A ‘ at the end of a quotation, usually typed after a space, so Word curled it as an opening mark.",
          maybe: true,
          occurrences: backwards,
          options: [{ label: "Use ’ and remove the space", action: true, count: 0, replacements: backwards.map((at) => ({ at, with: "’" })) }],
        },
      ]
    : [];
  const missing: Issue[] = unclosed.length
    ? [
        {
          key: "punctuation:missing-close-quote",
          check: "punctuation",
          title: "Quotation mark missing before the next one opens",
          note: "A quotation is still open when the next one begins, so a closing ’ is probably missing before the punctuation.",
          maybe: true,
          occurrences: unclosed,
          options: [
            { label: "Add ’ before it", action: true, count: 0, replacements: unclosed.map((at) => ({ at, with: `’${paras[at.para].text[at.start]}` })) },
          ],
        },
      ]
    : [];
  turned.push(...missing);
  if (!open.length) return turned;
  return [
    ...turned,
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

/** Which curly mark a straight quote stands for, from what comes before and after it. */
function curly(text: string, at: number): string | null {
  const ch = text[at];
  const before = text.slice(Math.max(0, at - 1), at);
  const after = text.slice(at + 1);
  if (/\d$/.test(before) && (ch === '"' || /^(?:\d|")/.test(after))) return null; // inches and feet: 5'10"
  if (ch === '"') return BEFORE_OPEN.test(before) ? "“" : "”";
  return BEFORE_OPEN.test(before) && startsQuote(text, at) ? "‘" : "’";
}

/** Straight and curly quotation marks and apostrophes in the same document. */
function quoteMarks(paras: Para[]): Issue[] {
  const straight = find(paras, /["']/g)
    .map((h) => h.occ)
    .filter((o) => curly(paras[o.para].text, o.start));
  const curved = find(paras, /[“”‘’]/g).map((h) => h.occ);
  if (!straight.length || !curved.length) return [];
  return [
    {
      key: "punctuation:quote-marks",
      check: "punctuation",
      title: "Straight and curly quotation marks and apostrophes",
      note: "Both kinds are used. Curly marks are what Word types by default.",
      maybe: false,
      occurrences: [...straight, ...curved],
      options: formOptions(
        [
          { label: "Curly (“ ” ‘ ’)", occs: curved },
          { label: "Straight (\" ')", occs: straight },
        ],
        (at, label) => (label.startsWith("Curly") ? curly(paras[at.para].text, at.start)! : /[“”]/.test(at.text) ? '"' : "'"),
      ),
    },
  ];
}

/** Full stops and commas that sit inside a closing quotation mark (“yes,”) or outside it (“yes”,). */
function quotePlacement(paras: Para[]): Issue[] {
  const closes = (o: Occurrence, at: number) => /[”]/.test(paras[o.para].text[at]) || (paras[o.para].text[at] === '"' && curly(paras[o.para].text, at) === "”");
  const inside = find(paras, /(?<!\.)[.,](?=["”])/g).map((h) => h.occ).filter((o) => closes(o, o.end));
  const outside = find(paras, /(?<=["”])[.,](?!\.)/g).map((h) => h.occ).filter((o) => closes(o, o.start - 1));
  if (!inside.length || !outside.length) return [];
  const wanted = inside.length >= outside.length ? "inside" : "outside";
  const wrong = wanted === "inside" ? outside : inside;
  const pair = (at: Occurrence) => {
    const text = paras[at.para].text;
    return wanted === "inside"
      ? { at: { ...at, start: at.start - 1, nth: occurrence(paras, at.para, at.start - 1, at.end).nth }, with: at.text + text[at.start - 1] }
      : { at: { ...at, end: at.end + 1, nth: occurrence(paras, at.para, at.start, at.end + 1).nth }, with: text[at.end] + at.text };
  };
  const replacements = wrong.map(pair);
  return [
    {
      key: "punctuation:quote-placement",
      check: "punctuation",
      title: "Full stops and commas inside and outside quotation marks",
      note: `Most are ${wanted} the quotation marks. A full stop can belong inside when the quotation is a whole sentence, so check each one.`,
      maybe: true,
      occurrences: [...inside, ...outside].map((at) => occurrence(paras, at.para, at.start - (outside.includes(at) ? 1 : 0), at.end + (inside.includes(at) ? 1 : 0))),
      options: [
        {
          label: wanted === "inside" ? "Put them inside (“yes,”)" : "Put them outside (“yes”,)",
          count: 0,
          replacements,
        },
      ],
    },
  ];
}

export const checkQuotePlacement = quotePlacement;
export const checkSerialComma = (paras: Para[], config: Pick<CheckConfig, "oxford">) => serialComma(paras, config.oxford);
export const checkBrackets = brackets;
export const checkQuoteMarks = quoteMarks;
