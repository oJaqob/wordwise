import { caseIssue, itemOf, type Item } from "./headings";
import { occurrence } from "./text";
import type { Issue, Occurrence, Para, Replacement } from "./types";

const words = (text: string) => /\p{L}{2,}/u.test(text) && !/^[\p{N}\s.,%£$€()+-]+$/u.test(text);

export function checkTables(paras: Para[]): Issue[] {
  const cells = paras.flatMap((p, i) => (p.cell && p.text.trim() ? [{ p, i, cell: p.cell }] : []));
  const tables = new Map<number, typeof cells>();
  for (const c of cells) (tables.get(c.cell.table) ?? tables.set(c.cell.table, []).get(c.cell.table)!).push(c);

  const issues: Issue[] = [];
  // Cells ending in a full stop and cells that do not, within one table.
  for (const [n, rows] of tables) {
    const body = rows.filter((c) => c.cell.row > 0 && words(c.p.text));
    const stopped = body.filter((c) => /[.!?]$/.test(c.p.text.trimEnd()));
    const bare = body.filter((c) => !stopped.includes(c));
    if (!stopped.length || !bare.length) continue;
    const dropStops = stopped.length <= bare.length;
    const wrong = dropStops ? stopped : bare;
    const spot = (c: (typeof body)[number]): Occurrence => occurrence(paras, c.i, c.p.text.trimEnd().length - 1, c.p.text.trimEnd().length);
    const fix = (c: (typeof body)[number]): Replacement => {
      const at = spot(c);
      return { at, with: dropStops ? "" : `${at.text}.` };
    };
    issues.push({
      key: `tables:punctuation:${n}`,
      check: "tables",
      title: `Table ${n + 1}: cells end with and without a full stop`,
      maybe: true,
      occurrences: wrong.map((c) => occurrence(paras, c.i, 0, c.p.text.length)),
      options: [{ label: dropStops ? "Remove the full stops" : "Add full stops", count: 0, replacements: wrong.map(fix) }],
    });
  }

  // Column headings in Title Case or Sentence case, across the whole document.
  const heads = cells.filter((c) => c.cell.row === 0 && tables.get(c.cell.table)!.some((x) => x.cell.row > 0)).map((c) => itemOf(paras, c.i)).filter((x): x is Item => !!x);
  issues.push(...caseIssue(paras, "tables", "tables:headings", "Table headings use different capitalisation", heads));
  return issues;
}
