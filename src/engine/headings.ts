import { caseStyle, occurrence, properNouns, recase, type CaseStyle } from "./text";
import type { Issue, Occurrence, Para, Replacement } from "./types";

export const STYLE_NAME: Record<CaseStyle, string> = { title: "Title Case", sentence: "Sentence case" };

/** One option per case style, each changing the items that do not already use it. */
export function caseOptions(paras: Para[], items: { para: number; text: string; from: number; style: CaseStyle }[]) {
  const names = properNouns(paras);
  return (["title", "sentence"] as const).map((to) => ({
    label: STYLE_NAME[to],
    count: items.filter((i) => i.style === to).length,
    replacements: items.filter((i) => i.style !== to).flatMap((i) => recase(paras, i.para, i.from, i.text, to, names)),
  }));
}

export interface Item {
  para: number;
  text: string;
  from: number;
  style: CaseStyle;
}

/** Splits items into the case styles used, and builds an issue when more than one is. */
export function caseIssue(paras: Para[], check: Issue["check"], key: string, title: string, items: Item[]): Issue[] {
  const styles = new Set(items.map((i) => i.style));
  if (styles.size < 2) return [];
  const occurrences: Occurrence[] = items.map((i) => occurrence(paras, i.para, i.from, i.from + i.text.length));
  return [{ key, check, title, maybe: false, occurrences, options: caseOptions(paras, items).filter((o) => o.replacements.length) as { label: string; count: number; replacements: Replacement[] }[] }];
}

export const itemOf = (paras: Para[], para: number, from = 0, to = paras[para].text.length): Item | null => {
  const text = paras[para].text.slice(from, to);
  const style = caseStyle(text);
  return style ? { para, text, from, style } : null;
};

/** Headings should use one case style at each level. */
export function checkHeadings(paras: Para[]): Issue[] {
  const byLevel = new Map<number, Item[]>();
  paras.forEach((p, i) => {
    if (!p.heading) return;
    const item = itemOf(paras, i);
    if (item) (byLevel.get(p.level ?? 1) ?? byLevel.set(p.level ?? 1, []).get(p.level ?? 1)!).push(item);
  });
  return [...byLevel].flatMap(([level, items]) =>
    caseIssue(paras, "headings", `headings:case:${level}`, level === 0 ? "Titles use different capitalisation" : `Heading ${level} uses different capitalisation`, items),
  );
}
