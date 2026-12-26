import type { Occurrence, Option, Para } from "./types";

export interface Token {
  text: string;
  start: number;
  end: number;
  /** Characters between this token and the next one. */
  gap: string;
}

/** Function words: they carry little meaning, so most checks step over them. */
export const SMALL = new Set(
  ("a an the and or but nor so of in on at to by for from with as is it its be am are was were do did has have had " +
    "if then than that this these those not no we you he she they i me my our your his her their us them up out off " +
    "will would can could may might must shall should who which what when where how why there here all any some")
    .split(" "),
);

const LINKS = /(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi;

/** Blanks out web and email addresses without moving anything else. */
export const mask = (text: string) => text.replace(LINKS, (m) => "\0".repeat(m.length));

export function tokenise(text: string): Token[] {
  const clean = mask(text);
  const found = [...clean.matchAll(/[\p{L}\p{N}]+/gu)];
  return found.map((m, i) => {
    const end = m.index + m[0].length;
    return { text: m[0], start: m.index, end, gap: clean.slice(end, found[i + 1]?.index ?? clean.length) };
  });
}

export function occurrence(paras: Para[], para: number, start: number, end: number): Occurrence {
  const whole = paras[para].text;
  const text = whole.slice(start, end);
  let nth = 0;
  for (let i = whole.indexOf(text); i !== -1 && i < start; i = whole.indexOf(text, i + text.length)) nth++;
  return { para, start, end, text, nth };
}

/** Wraps a pattern so it only matches a whole word. */
export const word = (w: string) => `(?<![\\p{L}\\p{N}’'-])${w}(?![\\p{L}\\p{N}’-])`;

export const isTitle = (w: string) => /^\p{Lu}[\p{L}\p{N}]*\p{Ll}/u.test(w);
export const isLower = (w: string) => /^\p{Ll}+$/u.test(w);
export const isUpper = (w: string) => w.length > 1 && /^[\p{Lu}\p{N}]+$/u.test(w) && /\p{Lu}/u.test(w);
export const capitalise = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
export const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

export function mostCommon(items: string[]): string {
  const counts = new Map<string, number>();
  for (const i of items) counts.set(i, (counts.get(i) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
}

/** Gives `to` the capitals `from` has: all capitals, a leading capital, or none. */
export const adaptCase = (from: string, to: string) =>
  from.length > 1 && from === from.toUpperCase() && from !== from.toLowerCase()
    ? to.toUpperCase()
    : /^\p{Lu}/u.test(from)
      ? capitalise(to)
      : to;

export interface Form {
  label: string;
  occs: Occurrence[];
}

/** One option per form, each rewriting the occurrences of every other form into it. */
export function formOptions(forms: Form[], convert: (at: Occurrence, label: string) => string): Option[] {
  const sorted = [...forms].sort((a, b) => b.occs.length - a.occs.length);
  const all = sorted.flatMap((f) => f.occs);
  return sorted.map((f) => ({
    label: f.label,
    count: f.occs.length,
    replacements: all.filter((o) => !f.occs.includes(o)).map((at) => ({ at, with: convert(at, f.label) })),
  }));
}

/** Splits a paragraph into sentences, keeping each one's place in the paragraph. */
export function sentences(text: string): { text: string; start: number }[] {
  return [...text.matchAll(/[^.!?\n]+[.!?]*/g)]
    .filter((m) => /\p{L}/u.test(m[0]))
    .map((m) => ({ text: m[0], start: m.index }));
}

/** Every match of `pattern` (which needs the g flag) in each paragraph, as occurrences. Addresses are skipped. */
export function find(paras: Para[], pattern: RegExp): { occ: Occurrence; match: RegExpMatchArray }[] {
  return paras.flatMap((para, p) =>
    [...mask(para.text).matchAll(pattern)].map((match) => ({
      occ: occurrence(paras, p, match.index, match.index + match[0].length),
      match,
    })),
  );
}

export type CaseStyle = "title" | "sentence";

/** Whether a heading is in Title Case or Sentence case. Null when it is too short or mixed to say. */
export function caseStyle(text: string): CaseStyle | null {
  const words = tokenise(text).filter((t) => /^\p{L}+$/u.test(t.text));
  const rest = words.slice(1).filter((t) => !SMALL.has(t.text.toLowerCase()) && !isUpper(t.text) && t.text.length > 1);
  if (!rest.length) return null;
  const caps = rest.filter((t) => isTitle(t.text)).length;
  return caps === rest.length ? "title" : caps === 0 ? "sentence" : null;
}

/** Words that are capitalised in the middle of ordinary sentences, so they are names and stay as they are. */
export function properNouns(paras: Para[]): Set<string> {
  const names = new Set<string>();
  for (const p of paras) {
    if (p.heading || p.cell) continue;
    for (const m of mask(p.text).matchAll(/(?<=[\p{Ll}\p{N},;:] )\p{Lu}\p{Ll}+/gu)) names.add(m[0]);
  }
  return names;
}

/** The word-by-word changes that put `text` into the given case style, as occurrences in paragraph `para`. */
export function recase(paras: Para[], para: number, from: number, text: string, to: CaseStyle, names: Set<string>) {
  const out: { at: Occurrence; with: string }[] = [];
  const words = tokenise(text).filter((t) => /^\p{L}+$/u.test(t.text));
  words.forEach((t, i) => {
    const w = t.text;
    if (/\p{Lu}/u.test(w.slice(1))) return; // Acronyms and names such as iPhone.
    const first = i === 0;
    const last = i === words.length - 1;
    let next = w;
    if (to === "title") next = first || last || !SMALL.has(w.toLowerCase()) ? capitalise(w) : w;
    else next = first ? capitalise(w) : names.has(w) || SMALL.has(w.toLowerCase()) ? w : w.toLowerCase();
    if (next !== w) out.push({ at: occurrence(paras, para, from + t.start, from + t.end), with: next });
  });
  return out;
}
