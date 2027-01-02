import { escapeRegExp, find, occurrence } from "./text";
import type { Issue, Occurrence, Para, Run } from "./types";

const SUB = "₀₁₂₃₄₅₆₇₈₉";
const SUP: Record<string, string> = { "2": "²", "3": "³" };
const FORMULAE = "H2O CO2 O2 N2 CH4 NO2 SO2 H2SO4 O3 NH3 CaCO3 N2O H2O2 C6H12O6 NO3";
const UNITS = /(?<![\p{L}\p{N}])(?:mm|cm|km|m)[23](?![\p{L}\p{N}])/gu;

const covered = (runs: Run[] | undefined, start: number, end: number, flag: "italic" | "sub" | "sup") =>
  !!runs?.some((r) => r[flag] && r.start <= start && r.end >= end);

export function checkFormatting(paras: Para[]): Issue[] {
  const issues: Issue[] = [];
  const runsOf = (flag: (r: Run) => boolean) =>
    paras.flatMap((p, i) => (p.runs ?? []).filter(flag).map((r) => ({ para: i, run: r, occ: occurrence(paras, i, r.start, r.end) })));

  const highlighted = runsOf((r) => r.highlight).filter((h) => h.occ.text.trim());
  if (highlighted.length) {
    issues.push({ key: "formatting:highlight", check: "formatting", title: "Highlighted text", note: "Highlighting is often a note to self.", maybe: false, occurrences: highlighted.map((h) => h.occ), options: [] });
  }

  // A phrase in italics in some places and in plain text in others.
  const italics = new Map<string, Occurrence[]>();
  for (const { para, run, occ } of runsOf((r) => r.italic)) {
    const text = occ.text.trim();
    if (text.length < 2 || text.length > 60 || !/\p{L}/u.test(text) || (run.end - run.start >= paras[para].text.trim().length)) continue;
    (italics.get(text) ?? italics.set(text, []).get(text)!).push(occ);
  }
  for (const [text, inItalics] of italics) {
    const plain = find(paras, new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(text)}(?![\\p{L}\\p{N}])`, "gu"))
      .map((h) => h.occ)
      .filter((o) => !covered(paras[o.para].runs, o.start, o.end, "italic") && !paras[o.para].heading);
    if (!plain.length) continue;
    issues.push({
      key: `formatting:italic:${text}`,
      check: "formatting",
      title: `“${text}” is in italics in some places and not in others`,
      note: "Wordwise can't change formatting, so check each place yourself.",
      maybe: true,
      occurrences: [...inItalics, ...plain],
      options: [],
    });
  }

  // Formulae and units whose digits are not subscript or superscript.
  const unsub: { occ: Occurrence; fix: string }[] = [];
  const names = FORMULAE.split(" ").map(escapeRegExp).join("|");
  for (const { occ } of find(paras, new RegExp(`(?<![\\p{L}\\p{N}])(?:${names})(?![\\p{L}\\p{N}])`, "gu"))) {
    const runs = paras[occ.para].runs;
    const digits = [...occ.text.matchAll(/\d/g)];
    if (digits.every((d) => covered(runs, occ.start + d.index, occ.start + d.index + 1, "sub"))) continue;
    unsub.push({ occ, fix: occ.text.replace(/\d/g, (d) => SUB[Number(d)]) });
  }
  for (const { occ } of find(paras, UNITS)) {
    if (covered(paras[occ.para].runs, occ.end - 1, occ.end, "sup")) continue;
    unsub.push({ occ, fix: occ.text.slice(0, -1) + SUP[occ.text.slice(-1)] });
  }
  if (unsub.length) {
    issues.push({
      key: "formatting:subsup",
      check: "formatting",
      title: "Formulae and units written without subscripts or superscripts",
      note: "For example CO2 and m2. The fix swaps in subscript and superscript characters, which keep the same look in any font.",
      maybe: false,
      occurrences: unsub.map((u) => u.occ),
      options: [{ label: "Use subscript and superscript characters", action: true, count: 0, replacements: unsub.map((u) => ({ at: u.occ, with: u.fix })) }],
    });
  }
  return issues;
}
