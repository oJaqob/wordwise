import type { Occurrence, Para } from "./types";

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
