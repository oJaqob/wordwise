import { occurrence, tokenise } from "./text";
import type { Issue, Occurrence, Para, Replacement } from "./types";

type Ending = "period" | "semicolon" | "comma" | "none";
const MARK: Record<Ending, string> = { period: ".", semicolon: ";", comma: ",", none: "" };

interface Item {
  para: number;
  text: string;
}
interface List {
  items: Item[];
}

function endOf(text: string): Ending {
  const m = /([.!?;,])\s*(?:and|or)?$/i.exec(text.trimEnd());
  return !m ? "none" : m[1] === ";" ? "semicolon" : m[1] === "," ? "comma" : "period";
}

/** Runs of list paragraphs at one level, each at least two items long. */
function lists(paras: Para[]): List[] {
  const out: List[] = [];
  let run: Para[] = [];
  const flush = () => {
    const levels = new Map<number, Item[]>();
    run.forEach((p) => {
      if (p.text.trim()) (levels.get(p.list!.level) ?? levels.set(p.list!.level, []).get(p.list!.level)!).push({ para: paras.indexOf(p), text: p.text });
    });
    for (const items of levels.values()) if (items.length >= 2) out.push({ items });
    run = [];
  };
  for (const p of paras) {
    if (p.list) run.push(p);
    else if (p.text.trim() || !run.length) flush();
  }
  flush();
  return out;
}

/** Changes the end of an item to the given ending. */
function setEnding(paras: Para[], item: Item, to: Ending): Replacement[] {
  const text = item.text.trimEnd();
  const from = endOf(text);
  if (from === to) return [];
  const tail = /\s*(?:and|or)$/i.exec(text)?.[0] ?? "";
  const body = text.length - tail.length;
  if (from === "none") {
    const at = occurrence(paras, item.para, body - 1, body);
    return [{ at, with: at.text + MARK[to] }];
  }
  const at = occurrence(paras, item.para, body - 1, body);
  return [{ at, with: MARK[to] }];
}

const mostCommonOf = <T>(xs: T[]) => {
  const n = new Map<T, number>();
  xs.forEach((x) => n.set(x, (n.get(x) ?? 0) + 1));
  return [...n].sort((a, b) => b[1] - a[1])[0][0];
};

const starts = (text: string) => {
  const first = tokenise(text)[0];
  if (!first || first.start !== text.length - text.trimStart().length || !/^\p{L}/u.test(first.text) || /\p{Lu}/u.test(first.text.slice(1))) return null;
  return /^\p{Lu}/u.test(first.text) ? "upper" : "lower";
};

export function checkLists(paras: Para[]): Issue[] {
  const all = lists(paras);
  const issues: Issue[] = [];
  const span = (items: Item[]): Occurrence[] => items.map((i) => occurrence(paras, i.para, 0, paras[i.para].text.length));

  // Punctuation at the end of items.
  const consistent: { list: List; ending: Ending }[] = [];
  all.forEach((list, n) => {
    const { items } = list;
    const body = items.slice(0, -1);
    const ending = mostCommonOf(body.map((i) => endOf(i.text)));
    const want = (item: Item): Ending => (item === items[items.length - 1] ? (ending === "none" ? "none" : "period") : ending);
    const wrong = items.filter((i) => endOf(i.text) !== want(i));
    if (!wrong.length) return consistent.push({ list, ending });
    const only = wrong.length === 1 && wrong[0] === items[items.length - 1];
    issues.push({
      key: `lists:punctuation:${paras[items[0].para].text.slice(0, 30)}:${n}`,
      check: "lists",
      title: `List punctuation differs: “${items[0].text.slice(0, 28).trim()}…”`,
      note: "Items end in different ways. Use one style, with the last item ending in a full stop if the others have punctuation.",
      maybe: only,
      occurrences: span(wrong),
      options: [{ label: `Make them match (${ending === "none" ? "no punctuation" : MARK[ending]})`, count: items.length - wrong.length, replacements: wrong.flatMap((i) => setEnding(paras, i, want(i))) }],
    });
  });
  // Lists that are each tidy but end in a full stop in some places and not in others.
  const plain = consistent.filter((c) => c.ending === "none" || c.ending === "period");
  const stops = (c: { list: List; ending: Ending }) => (c.ending === "period" ? "period" : "none");
  if (plain.some((c) => stops(c) === "period") && plain.some((c) => stops(c) === "none")) {
    const want: Ending = mostCommonOf(plain.map(stops));
    const off = plain.filter((c) => stops(c) !== want);
    issues.push({
      key: "lists:across:punctuation",
      check: "lists",
      title: "Some lists end items with a full stop and some do not",
      maybe: true,
      occurrences: span(off.flatMap((c) => c.list.items)),
      options: [{ label: want === "none" ? "No full stops" : "Full stops", count: 0, replacements: off.flatMap((c) => c.list.items.flatMap((i) => setEnding(paras, i, want))) }],
    });
  }

  // Capital letters at the start of items.
  const caps = (list: List) => list.items.map((i) => ({ i, c: starts(i.text) })).filter((x) => x.c);
  const flip = (item: Item, to: string): Replacement[] => {
    const lead = item.text.length - item.text.trimStart().length;
    const at = occurrence(paras, item.para, lead, lead + 1);
    return [{ at, with: to === "upper" ? at.text.toUpperCase() : at.text.toLowerCase() }];
  };
  const tidy: { list: List; c: string }[] = [];
  all.forEach((list, n) => {
    const found = caps(list);
    const classes = new Set(found.map((x) => x.c));
    if (found.length < 2) return;
    if (classes.size === 1) return tidy.push({ list, c: found[0].c! });
    const want = mostCommonOf(found.map((x) => x.c!));
    const wrong = found.filter((x) => x.c !== want).map((x) => x.i);
    issues.push({
      key: `lists:capitals:${n}:${list.items[0].text.slice(0, 30)}`,
      check: "lists",
      title: `List capitalisation differs: “${list.items[0].text.slice(0, 28).trim()}…”`,
      maybe: false,
      occurrences: span(wrong),
      options: [{ label: want === "upper" ? "Start with a capital" : "Start with a lower-case letter", count: found.length - wrong.length, replacements: wrong.flatMap((i) => flip(i, want)) }],
    });
  });
  if (new Set(tidy.map((t) => t.c)).size > 1) {
    const want = mostCommonOf(tidy.map((t) => t.c));
    const off = tidy.filter((t) => t.c !== want);
    issues.push({
      key: "lists:across:capitals",
      check: "lists",
      title: "Some lists start items with capitals and some do not",
      maybe: true,
      occurrences: span(off.flatMap((t) => t.list.items)),
      options: [{ label: want === "upper" ? "Start with a capital" : "Start with a lower-case letter", count: 0, replacements: off.flatMap((t) => caps(t.list).flatMap((x) => flip(x.i, want))) }],
    });
  }
  return issues;
}
