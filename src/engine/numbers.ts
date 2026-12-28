import { capitalise, find, formOptions, word } from "./text";
import type { Issue, Occurrence, Option, Para } from "./types";

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** 0 to 99 in words, such as "twenty-one". */
const toWords = (n: number) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ""));
const NAMED = new Map(Array.from({ length: 100 }, (_, n) => [toWords(n), n]));
const alternatives = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => toWords(from + i))
    .sort((a, b) => b.length - a.length)
    .join("|");
const WORD_RANGE_SEP = String.raw`(?:\s+to\s+|\s?[–-]\s?)`;

/** Words that number what follows them: section 2, s.1(4), ss.1 and 2, page 3, Article 8. */
const REFERENCE =
  /(?:^|[^\p{L}])(?:ss?|pp?|paras?|arts?|regs?|cl|chs?|figs?|nos?|r|rr|sch|pt|vol|v|ch|section|sections|paragraph|paragraphs|clause|clauses|article|articles|chapter|chapters|page|pages|figure|figures|table|tables|rule|rules|regulation|regulations|schedule|schedules|part|parts|step|steps|item|items|appendix|annex|version|level|stage|phase|grade|year|volume|question|questions|box|note|notes|incident|incidents|exhibit|exhibits|case|cases|event|entry|entries|example|line|lines|row|rows|column|slide|tab|document|statement|witness|interview)\.?\s*(?:\d+[\p{L}]?(?:\(\w+\))*\s*(?:,|and|or|to|&|–|-)\s*)*\(?$/iu;

/** Whether the digit at `at` labels something (section 2) or sits in a reference (s.1(4)), rather than counting. */
function isReference(text: string, at: number): boolean {
  const before = text.slice(Math.max(0, at - 40), at);
  return REFERENCE.test(before) || /[\p{L}\p{N}]\($/u.test(before) || /\bpages?\s+\d+\s+of\s+$/i.test(before);
}

/** What a figure at the start of a sentence may be followed by without counting anything: units and months. */
const NOT_COUNTED =
  "(?:k?g|mg|[kcm]?m|ml|l|mph|gb|mb|kb|tb|hz|khz|mhz|ghz|am|pm|st|nd|rd|th|per|percent|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

const startsSentence = (text: string, at: number) => /(?:^|[.!?]["”’)]*\s+)$/.test(text.slice(0, at));
const amount = (text: string) => Number(text.replace(/,/g, ""));
const inside = (o: Occurrence, spans: Occurrence[]) => spans.some((r) => r.para === o.para && o.start >= r.start && o.end <= r.end);
const unquoted = (paras: Para[], pattern: RegExp) => find(paras, pattern).filter((h) => !paras[h.occ.para].heading);
const sentenceCase = (paras: Para[], o: Occurrence, text: string) => (startsSentence(paras[o.para].text, o.start) ? capitalise(text) : text);

/** Single digits and words from two to ten, and ranges such as 10–20 or ten to twenty, spelt both ways. */
function consistency(paras: Para[]): Issue[] {
  const digitRanges = find(paras, /(?<![\p{L}\p{N}.,/:%$£€#–-])(\d{1,2})(?:\s?[–-]\s?|\s+to\s+)(\d{1,2})(?![\p{L}\p{N}%/:–-]|[.,]\d)/gu).filter(
    (h) => !isReference(paras[h.occ.para].text, h.occ.start),
  );
  const wordRanges = unquoted(paras, new RegExp(word(`(?:${alternatives(2, 10)})${WORD_RANGE_SEP}(?:${alternatives(3, 20)})`), "giu"));
  const asRange = (hits: typeof digitRanges, wordy: boolean) =>
    hits
      .filter((h) => {
        const [a, b] = wordy ? h.match[0].toLowerCase().split(new RegExp(WORD_RANGE_SEP)).map((w) => NAMED.get(w) ?? 0) : [Number(h.match[1]), Number(h.match[2])];
        return a >= 2 && a <= 10 && b > a && b <= 20;
      })
      .map((h) => h.occ);
  const ranges = [...digitRanges, ...wordRanges].map((h) => h.occ);

  const alone = (o: Occurrence) => !inside(o, ranges) && !startsSentence(paras[o.para].text, o.start);
  const words = unquoted(paras, new RegExp(word(`(?:${alternatives(2, 10)})`), "giu")).map((h) => h.occ).filter(alone);
  const digits = unquoted(paras, /(?<![\p{L}\p{N}.,/:%$£€#–-])(?:[2-9]|10)(?![\p{L}\p{N}%/:–-]|[.,]\d)/gu)
    .filter((h) => !isReference(paras[h.occ.para].text, h.occ.start))
    .map((h) => h.occ)
    .filter(alone);
  const wordForms = [...words, ...asRange(wordRanges, true)];
  const digitForms = [...digits, ...asRange(digitRanges, false)];
  if (!wordForms.length || !digitForms.length) return [];

  const convert = (at: Occurrence, label: string) => {
    const whole = at.text.toLowerCase();
    if (label.startsWith("Words")) {
      const out = at.text.replace(/\d+/g, (d) => toWords(Number(d))).replace(/\s?[–-]\s?/, " to ");
      return sentenceCase(paras, at, out);
    }
    const out = whole.replace(/[\p{L}-]+/gu, (w) => (NAMED.has(w) ? String(NAMED.get(w)) : w));
    const dash = /\b(?:from|between)\s+$/i.test(paras[at.para].text.slice(0, at.start)) ? " to " : "–";
    return out.replace(/\s+to\s+|\s?[–-]\s?/, dash);
  };
  return [
    {
      key: "spelling:numbers",
      check: "spelling",
      title: "Numbers up to ten as words and as digits",
      maybe: true,
      note: "Often words below 10 and figures from 10 up, but measurements and lists may differ.",
      occurrences: [...wordForms, ...digitForms],
      options: formOptions(
        [
          { label: "Words (three)", occs: wordForms },
          { label: "Digits (3)", occs: digitForms },
        ],
        convert,
      ),
    },
  ];
}

/** A figure that opens a sentence: "12 officers attended" becomes "Twelve officers attended"; long ones need rewording. */
function sentenceStart(paras: Para[]): Issue[] {
  const hits = unquoted(
    paras,
    new RegExp(String.raw`(?<=^|[.!?]["”’)]*\s+)(\d[\d,]*(?:\.\d+)?)(?=\s+(?!${NOT_COUNTED}\b)\p{L})`, "giu"),
  ).filter((h) => {
    const p = paras[h.occ.para];
    const n = amount(h.match[1]);
    return !p.cell && !p.caption && !(n >= 1000 && n <= 2100 && !h.match[1].includes(","));
  });
  if (!hits.length) return [];
  const fixable = hits.filter((h) => /^\d{1,2}$/.test(h.match[1]));
  return [
    {
      key: "numbers:start",
      check: "spelling",
      title: "Sentences that start with a figure",
      note: "Write a short number as a word. Reword a long one: “In total, 145 calls were received.”",
      maybe: false,
      occurrences: hits.map((h) => h.occ),
      options: fixable.length
        ? [{ label: "Write as words", count: 0, replacements: fixable.map((h) => ({ at: h.occ, with: capitalise(toWords(Number(h.match[1]))) })) }]
        : [],
    },
  ];
}

/** Two numbers side by side, such as "12 30-minute sessions": one reads better as a word. */
function sideBySide(paras: Para[]): Issue[] {
  const hits = unquoted(paras, /(?<![\p{L}\p{N}.,/:%$£€#–-])(\d{1,3}) (\d{1,3})(?=-\p{L}| \p{L})/gu).filter((h) => !paras[h.occ.para].cell);
  if (!hits.length) return [];
  return [
    {
      key: "numbers:adjacent",
      check: "spelling",
      title: "Two numbers side by side",
      note: "Write one as a word: “twelve 30-minute sessions”.",
      maybe: false,
      occurrences: hits.map((h) => h.occ),
      options: [
        {
          label: "Write the first as a word",
          count: 0,
          replacements: hits
            .filter((h) => Number(h.match[1]) <= 99)
            .map((h) => ({ at: h.occ, with: sentenceCase(paras, h.occ, `${toWords(Number(h.match[1]))} ${h.match[2]}`) })),
        },
      ],
    },
  ];
}

const ROUGH: Record<string, string> = { "100": "hundred", "1000": "thousand" };

/** Rough or idiomatic figures, "hundreds of calls" and "a thousand reasons", are not written as digits. */
function rough(paras: Para[]): Issue[] {
  const hits = unquoted(
    paras,
    new RegExp(String.raw`(?<![\p{L}\p{N}.,])(?:(100|1,?000)s of(?![\p{L}\p{N}])|(a) (100|1,?000)(?=\s+(?!${NOT_COUNTED}\b)\p{L}))`, "giu"),
  );
  if (!hits.length) return [];
  const replacements = hits.map((h) => {
    const unit = ROUGH[(h.match[1] ?? h.match[3]).replace(",", "")];
    return { at: h.occ, with: h.match[1] ? `${unit}s of` : `${h.match[2]} ${unit}` };
  });
  return [
    {
      key: "numbers:rough",
      check: "spelling",
      title: "Rough figures written as digits",
      note: "Write them as words: “hundreds of calls”, “a thousand reasons”.",
      maybe: true,
      occurrences: hits.map((h) => h.occ),
      options: [{ label: "Write as words", count: 0, replacements }],
    },
  ];
}

const UNITS = [
  { name: "million", size: 1e6, round: 1e5 },
  { name: "billion", size: 1e9, round: 1e8 },
];

/** Large round numbers mix figures and words: "3 million", "£2 billion". */
function largeRound(paras: Para[]): Issue[] {
  const short = (n: number, unit: (typeof UNITS)[number]) => `${+(n / unit.size).toFixed(1)} ${unit.name}`;
  const figures = unquoted(paras, /(?<![\p{L}\p{N}.,])([£$€]?)(\d{1,3}(?:,\d{3}){2,}|\d{7,})(?![\p{L}\p{N}]|[.,]\d)/gu)
    .flatMap((h) => {
      const n = amount(h.match[2]);
      const unit = [...UNITS].reverse().find((u) => n >= u.size && n % u.round === 0);
      return unit ? [{ at: h.occ, with: `${h.match[1]}${short(n, unit)}` }] : [];
    })
    .filter((r) => !startsSentence(paras[r.at.para].text, r.at.start));
  const spelt = unquoted(paras, new RegExp(word(`([£$€]?)(${alternatives(1, 99)}) (million|billion)`), "giu"))
    .filter((h) => !startsSentence(paras[h.occ.para].text, h.occ.start))
    .map((h) => ({ at: h.occ, with: `${h.match[1]}${NAMED.get(h.match[2].toLowerCase())} ${h.match[3].toLowerCase()}` }));
  const replacements = [...figures, ...spelt];
  if (!replacements.length) return [];
  const option: Option = { label: "Figure and word (3 million)", count: 0, replacements };
  return [
    {
      key: "numbers:round",
      check: "spelling",
      title: "Large round numbers",
      note: "Mix figures and words: “3 million”, “£2 billion”.",
      maybe: false,
      occurrences: replacements.map((r) => r.at),
      options: [option],
    },
  ];
}

/** A hyphen between the ends of a range: 20-45 minutes. Scores, phone numbers, dates and chains of figures are left alone. */
function hyphenRange(paras: Para[]): Issue[] {
  const hits = unquoted(paras, /(?<![\p{L}\p{N}.,/:%+–-])(\d{1,4})-(\d{1,4})(?![\p{N}/:–-]|[.,]\d)/gu).filter(
    (h) => Number(h.match[2]) > Number(h.match[1]) && !(h.match[1].length === 3 && h.match[2].length === 4),
  );
  const lead = (o: Occurrence) => /\b(from|between)\s+$/i.exec(paras[o.para].text.slice(0, o.start))?.[1].toLowerCase();
  const dash = hits.filter((h) => !lead(h.occ)).map((h) => ({ at: h.occ, with: `${h.match[1]}–${h.match[2]}` }));
  const words = hits.map((h) => ({ at: h.occ, with: `${h.match[1]} ${lead(h.occ) === "between" ? "and" : "to"} ${h.match[2]}` }));
  if (!hits.length) return [];
  return [
    {
      key: "numbers:hyphen-range",
      check: "spelling",
      title: "Hyphens in number ranges",
      note: "A range takes an en dash (20–45) or “to”, not a hyphen. Check it is not a code or a phone number.",
      maybe: true,
      occurrences: hits.map((h) => h.occ),
      options: [
        ...(dash.length ? [{ label: "En dash (20–45)", count: 0, replacements: dash }] : []),
        { label: "Words (20 to 45)", count: 0, replacements: words },
      ],
    },
  ];
}

/** What can sit between a numeric date and its time, by the word the option uses and the text it writes. */
const DATE_TIME_JOINS = { Comma: ", ", "At sign (@)": " @ ", "“at”": " at ", Space: " " } as const;

/** "27/07/2025, 08:59" written with a comma in one place and an @, “at” or a space in another. */
function dateTimes(paras: Para[]): Issue[] {
  const hits = unquoted(paras, /(?<![\p{L}\p{N}/.-])\d{1,2}([/.-])\d{1,2}\1\d{2,4}(,\s?|\s@\s|\sat\s|\s)(?=\d{1,2}[:.]\d{2}(?![\p{N}]))/giu);
  const named = (join: string) => {
    const t = join.trim().toLowerCase();
    return t === "," ? "Comma" : t === "@" ? "At sign (@)" : t === "at" ? "“at”" : "Space";
  };
  const forms = new Map<string, Occurrence[]>();
  for (const h of hits) {
    const label = named(h.match[2]);
    forms.set(label, [...(forms.get(label) ?? []), h.occ]);
  }
  if (forms.size < 2) return [];
  return [
    {
      key: "spelling:date-times",
      check: "spelling",
      title: "Dates and times joined in different ways",
      note: "Such as 27/07/2025, 08:59 and 27/07/2025 @ 08:59.",
      maybe: true,
      occurrences: [...forms.values()].flat(),
      options: formOptions(
        [...forms].map(([label, occs]) => ({ label, occs })),
        (at, label) => at.text.replace(/^(\d{1,2}([/.-])\d{1,2}\2\d{2,4})(?:,\s?|\s@\s|\sat\s|\s)/i, `$1${DATE_TIME_JOINS[label as keyof typeof DATE_TIME_JOINS]}`),
      ),
    },
  ];
}

export function checkNumbers(paras: Para[]): Issue[] {
  return [...consistency(paras), ...dateTimes(paras), ...sentenceStart(paras), ...sideBySide(paras), ...rough(paras), ...largeRound(paras), ...hyphenRange(paras)];
}
