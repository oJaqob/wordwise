import { find, formOptions } from "./text";
import type { Issue, Occurrence, Para } from "./types";

/** What can sit between a numeric date and its time, by the word the option uses and the text it writes. */
const DATE_TIME_JOINS = { Comma: ", ", "At sign (@)": " @ ", "“at”": " at ", Space: " " } as const;

/** "27/07/2025, 08:59" written with a comma in one place and an @, “at” or a space in another. */
export function checkDates(paras: Para[]): Issue[] {
  const hits = find(paras, /(?<![\p{L}\p{N}/.-])\d{1,2}([/.-])\d{1,2}\1\d{2,4}(,\s?|\s@\s|\sat\s|\s)(?=\d{1,2}[:.]\d{2}(?![\p{N}]))/giu);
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
      key: "dates:time-joins",
      check: "dates",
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
