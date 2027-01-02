import { find, formOptions } from "./text";

const MONTHS = "January February March April May June July August September October November December".split(" ");
const SHORT = MONTHS.map((m) => m.slice(0, 3));
/** Whole word, in a date: after a day ("5 Oct") or before a year ("Oct 2024"). Capitalised, so "mar" and "may" the verb are left. */
const monthIn = (names: string) =>
  new RegExp(String.raw`(?<![\p{L}\p{N}])(?:(?<=\d(?:st|nd|rd|th)? )(?:${names})(?![\p{L}\p{N}])|(?:${names})(?![\p{L}\p{N}])(?= \d{4}(?![\p{L}\p{N}])))`, "gu");
import type { Issue, Para } from "./types";

const NBSP = " ";

/** Decades, thousand separators and spaces before units. */
export function checkStyle(paras: Para[]): Issue[] {
  const issues: Issue[] = [];

  const full = find(paras, monthIn(MONTHS.filter((m) => m !== "May").join("|"))).map((h) => h.occ);
  const short = find(paras, monthIn([...SHORT.filter((m) => m !== "May"), "Sept"].join("|"))).map((h) => h.occ);
  if (full.length && short.length) {
    issues.push({
      key: "style:months",
      check: "style",
      title: "Months are written in full and abbreviated",
      note: "For example Oct 2024 and October 2024.",
      maybe: false,
      occurrences: [...short, ...full],
      options: formOptions(
        [
          { label: "Full (October)", occs: full },
          { label: "Abbreviated (Oct)", occs: short },
        ],
        (at, label) =>
          label.startsWith("Full")
            ? (MONTHS.find((m) => m.startsWith(at.text.slice(0, 3))) ?? at.text)
            : at.text.slice(0, 3),
      ),
    });
  }

  const decades = [
    { label: "1990s", re: /(?<![\p{L}\p{N}])(?:1[5-9]|20)\d0s(?![\p{L}\p{N}])/gu },
    { label: "1990’s", re: /(?<![\p{L}\p{N}])(?:1[5-9]|20)\d0[’']s(?![\p{L}\p{N}])/gu },
    { label: "’90s", re: /(?<![\p{L}\p{N}])[’']\d0s(?![\p{L}\p{N}])/gu },
  ].map((f) => ({ label: f.label, occs: find(paras, f.re).map((h) => h.occ) }));
  const usedDecades = decades.filter((d) => d.occs.length);
  if (usedDecades.length > 1) {
    const convert = (at: { text: string }, label: string) => {
      const digits = at.text.replace(/\D/g, "");
      const two = digits.slice(-2);
      if (label === "1990s") return at.text.length > 4 && /^[’']/.test(at.text) ? `19${two}s`.replace(/^19/, "19") : `${digits}s`;
      if (label === "1990’s") return `${digits.length === 2 ? "19" + digits : digits}’s`;
      return `’${two}s`;
    };
    issues.push({
      key: "style:decades",
      check: "style",
      title: "Decades are written in different ways",
      maybe: false,
      occurrences: usedDecades.flatMap((d) => d.occs),
      options: formOptions(usedDecades, (at, label) => convert(at, label)),
    });
  }

  const thousands = [
    { label: "1,000", occs: find(paras, /(?<![\p{L}\p{N}.,])\d{1,3}(?:,\d{3})+(?![\p{N}]|,\d)/gu).map((h) => h.occ) },
    { label: "1000", occs: find(paras, /(?<![\p{L}\p{N}.,/-])\d{4,}(?![\p{L}\p{N}/-]|[.,]\d)/gu).map((h) => h.occ) },
  ];
  // Four digit figures are often years, so only count those that cannot be one.
  thousands[1].occs = thousands[1].occs.filter((o) => o.text.length > 4 || Number(o.text) < 1500 || Number(o.text) > 2100);
  if (thousands.every((t) => t.occs.length)) {
    issues.push({
      key: "style:thousands",
      check: "style",
      title: "Large numbers with and without thousand separators",
      maybe: true,
      note: "Reference numbers and years should not have separators.",
      occurrences: thousands.flatMap((t) => t.occs),
      options: formOptions(thousands, (at, label) => {
        const plain = at.text.replace(/,/g, "");
        return label === "1000" ? plain : plain.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
      }),
    });
  }

  const units = "kg|g|mg|km|m|cm|mm|ml|l|kb|mb|gb|tb|hz|khz|mhz|ghz|kw|w|v|°c|°f|%";
  const joined = find(paras, new RegExp(`(?<![\\p{L}\\p{N}.,])\\d+(?:[.,]\\d+)?(?:${units})(?![\\p{L}\\p{N}])`, "giu")).map((h) => h.occ).filter((o) => !/%$/.test(o.text));
  const spaced = find(paras, new RegExp(`(?<![\\p{L}\\p{N}.,])\\d+(?:[.,]\\d+)? (?:${units})(?![\\p{L}\\p{N}])`, "giu")).map((h) => h.occ).filter((o) => !/%$/.test(o.text));
  const glued = find(paras, new RegExp(`(?<![\\p{L}\\p{N}.,])\\d+(?:[.,]\\d+)?\\s(?:${units})(?![\\p{L}\\p{N}])`, "giu")).map((h) => h.occ);
  const split = glued.filter((o) => o.text.includes(" "));
  if (split.length) {
    issues.push({
      key: "style:nbsp",
      check: "style",
      title: "Numbers and units can split across lines",
      note: "A non-breaking space keeps a number with its unit.",
      maybe: true,
      occurrences: split,
      options: [{ label: "Use a non-breaking space", action: true, count: 0, replacements: split.map((at) => ({ at, with: at.text.replace(/\s/, NBSP) })) }],
    });
  }
  if (joined.length && spaced.length) {
    issues.push({
      key: "style:unit-space",
      check: "style",
      title: "Units are written with and without a space",
      maybe: false,
      occurrences: [...joined, ...spaced],
      options: formOptions(
        [
          { label: "10 kg (spaced)", occs: spaced },
          { label: "10kg (joined)", occs: joined },
        ],
        (at, label) => (label.includes("joined") ? at.text.replace(/\s+/, "") : at.text.replace(/^(\d+(?:[.,]\d+)?)/, "$1 ")),
      ),
    });
  }
  return issues;
}

/** Repeated spaces and spaces in the wrong place. Tabs are layout (a footer's left, centre and right), so they are left alone. */
export function checkSpaces(paras: Para[]): Issue[] {
  const doubles = find(paras, /(?<=\S) {2,}(?=\S)/g).map((h) => h.occ);
  // A space before a closing quotation mark. A ’ only counts as closing where the paragraph opened one with ‘, since it is also an apostrophe.
  const closing = [
    ...find(paras, /(?<=[\p{L}\p{N},.;:!?]) +(?=”)/gu),
    ...find(paras, /(?<=[\p{L}\p{N},.;:!?]) +(?=’(?!\p{L}))/gu).filter((h) => paras[h.occ.para].text.includes("‘")),
  ].map((h) => h.occ);
  const before = [...find(paras, /(?<=\p{L}) +(?=[,;:.!?])/gu).map((h) => h.occ), ...closing];
  const trailing = find(paras, / +$/g).map((h) => h.occ);
  const make = (key: string, title: string, occs: typeof doubles, to: string) =>
    occs.length
      ? [{ key: `spaces:${key}`, check: "spaces" as const, title, maybe: false, occurrences: occs, options: [{ label: to ? "Use one space" : "Remove", count: 0, replacements: occs.map((at) => ({ at, with: to })) }] }]
      : [];
  return [
    ...make("double", "Extra spaces between words", doubles, " "),
    ...make("before", "Space before punctuation", before, ""),
    ...make("trailing", "Spaces at the end of a paragraph", trailing, ""),
  ];
}
