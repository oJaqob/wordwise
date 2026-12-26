import { caseIssue, itemOf, type Item } from "./headings";
import { occurrence } from "./text";
import type { Issue, Occurrence, Para } from "./types";

const CAPTION = /^(Table|Figure|Fig\.|Box|Chart|Exhibit|Map|Plate)\s+(\d+(?:\.\d+)?|[A-Z]\d*)(\s*[:.–—-])?\s*/i;

interface Caption {
  para: number;
  kind: string;
  label: string;
  number: string;
  sep: string;
  title: string;
  titleAt: number;
}

const kindOf = (label: string) => (/^fig/i.test(label) ? "figure" : label.toLowerCase());

function captions(paras: Para[]): Caption[] {
  return paras.flatMap((p, para) => {
    const m = CAPTION.exec(p.text);
    if (!m || p.text.length > 250 || (!p.caption && !m[3] && p.text.length > 120)) return [];
    if (!p.caption && !m[3] && /\b(?:shows?|is|are|was|were|presents?|lists?|gives?)\b/.test(p.text.slice(m[0].length, m[0].length + 20))) return [];
    return [{ para, kind: kindOf(m[1]), label: m[1], number: m[2], sep: (m[3] ?? "").trim(), title: p.text.slice(m[0].length), titleAt: m[0].length }];
  });
}

const sepName = (s: string) => (s === "" ? "no punctuation" : s === ":" ? "a colon" : s === "." ? "a full stop" : "a dash");

export function checkCaptions(paras: Para[]): Issue[] {
  const all = captions(paras);
  const issues: Issue[] = [];
  const prefix = (c: Caption): Occurrence => occurrence(paras, c.para, 0, c.titleAt === 0 ? c.label.length : paras[c.para].text.slice(0, c.titleAt).trimEnd().length);

  for (const kind of new Set(all.map((c) => c.kind))) {
    const of = all.filter((c) => c.kind === kind);
    const Kind = kind[0].toUpperCase() + kind.slice(1);

    // Label and punctuation after the number.
    const labels = new Set(of.map((c) => c.label.toLowerCase()));
    if (labels.size > 1) {
      issues.push({ key: `captions:label:${kind}`, check: "captions", title: `${Kind} captions are labelled in different ways`, maybe: false, occurrences: of.map(prefix), options: [] });
    }
    const seps = new Set(of.map((c) => c.sep));
    if (seps.size > 1) {
      const counts = new Map<string, number>();
      of.forEach((c) => counts.set(c.sep, (counts.get(c.sep) ?? 0) + 1));
      const want = [...counts].sort((a, b) => b[1] - a[1])[0][0];
      const wrong = of.filter((c) => c.sep !== want);
      issues.push({
        key: `captions:separator:${kind}`,
        check: "captions",
        title: `${Kind} captions follow the number with different punctuation`,
        maybe: false,
        occurrences: wrong.map(prefix),
        options: [
          {
            label: `Use ${sepName(want)}`,
            count: of.length - wrong.length,
            replacements: wrong.map((c) => {
              const at = prefix(c);
              return { at, with: `${c.label} ${c.number}${want}` };
            }),
          },
        ],
      });
    }

    // Numbers in order, with none missing or repeated.
    const numbers = of.map((c) => Number(c.number));
    if (of.every((c) => /^\d+$/.test(c.number))) {
      const off = of.filter((c, i) => Number(c.number) !== i + 1);
      if (off.length) {
        issues.push({ key: `captions:order:${kind}`, check: "captions", title: `${Kind} numbers are out of order, repeated or missing`, note: `Found ${numbers.join(", ")}.`, maybe: false, occurrences: off.map(prefix), options: [] });
      }
    }
  }

  // Titles in Title Case or Sentence case, and ending in a full stop or not.
  const items = all.map((c) => itemOf(paras, c.para, c.titleAt)).filter((x): x is Item => !!x);
  issues.push(...caseIssue(paras, "captions", "captions:case", "Caption titles use different capitalisation", items));
  const withTitle = all.filter((c) => c.title.trim());
  const stopped = withTitle.filter((c) => /[.!?]$/.test(c.title.trimEnd()));
  if (stopped.length && stopped.length < withTitle.length) {
    const drop = stopped.length <= withTitle.length / 2;
    const wrong = drop ? stopped : withTitle.filter((c) => !stopped.includes(c));
    issues.push({
      key: "captions:stop",
      check: "captions",
      title: "Some caption titles end in a full stop",
      maybe: true,
      occurrences: wrong.map((c) => occurrence(paras, c.para, c.titleAt, paras[c.para].text.trimEnd().length)),
      options: [
        {
          label: drop ? "Remove the full stops" : "Add full stops",
          count: 0,
          replacements: wrong.map((c) => {
            const end = paras[c.para].text.trimEnd().length;
            const at = occurrence(paras, c.para, end - 1, end);
            return { at, with: drop ? "" : `${at.text}.` };
          }),
        },
      ],
    });
  }

  // A caption with nothing after the number.
  const bare = all.filter((c) => !c.title.trim());
  if (bare.length) issues.push({ key: "captions:bare", check: "captions", title: "Captions with no title", maybe: false, occurrences: bare.map(prefix), options: [] });

  // Tables and pictures that have no caption beside them.
  const isCaption = (i: number) => all.some((c) => c.para === i);
  const near = (from: number, step: number) => {
    for (let i = from + step; i >= 0 && i < paras.length; i += step) if (paras[i].text.trim()) return i;
    return -1;
  };
  const anchor = (i: number): Occurrence | null => {
    const j = paras[i].text.trim() ? i : near(i, 1) >= 0 ? near(i, 1) : near(i, -1);
    if (j < 0) return null;
    const text = paras[j].text;
    const lead = text.length - text.trimStart().length;
    const end = Math.min(text.length, lead + 40);
    return occurrence(paras, j, lead, end);
  };
  const missing: Occurrence[] = [];
  const tables = new Map<number, { first: number; last: number }>();
  paras.forEach((p, i) => {
    if (!p.cell) return;
    const t = tables.get(p.cell.table) ?? { first: i, last: i };
    t.last = i;
    tables.set(p.cell.table, t);
  });
  const tableGaps: Occurrence[] = [];
  for (const { first, last } of tables.values()) {
    if (isCaption(near(first, -1)) || isCaption(near(last, 1)) || paras.slice(first, last + 1).some((_, k) => isCaption(first + k))) continue;
    const at = anchor(first);
    if (at) tableGaps.push(at);
  }
  // Pictures need alt text for screen readers; a caption is not required.
  paras.forEach((p, i) => {
    if (!p.noAlt) return;
    const at = anchor(i);
    if (at) missing.push(at);
  });
  if (tableGaps.length) issues.push({ key: "captions:missing:table", check: "captions", title: "Tables with no title", note: "Shown at the first text in each table.", maybe: false, occurrences: tableGaps, options: [] });
  if (missing.length) issues.push({ key: "captions:alt", check: "captions", title: "Pictures with no alt text", note: "Shown at the nearest text. Right-click the picture and choose View Alt Text.", maybe: false, occurrences: missing, options: [] });
  return issues;
}
