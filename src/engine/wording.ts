import { adaptCase, find } from "./text";
import type { CheckId, Issue, Para } from "./types";

/** [what to find, what to write]. A pattern may use spaces; apostrophes match straight or curly. */
type Swap = [string, string];

const INFORMAL: Swap[] = [
  ["mum", "mother"], ["mums", "mothers"], ["mom", "mother"], ["moms", "mothers"], ["mummy", "mother"],
  ["dad", "father"], ["dads", "fathers"], ["daddy", "father"],
  ["gran", "grandmother"], ["granny", "grandmother"], ["grandma", "grandmother"],
  ["grandad", "grandfather"], ["granddad", "grandfather"], ["grandpa", "grandfather"],
  ["kid", "child"], ["kids’", "children’s"], ["kids", "children"],
  ["telly", "television"], ["gonna", "going to"], ["wanna", "want to"], ["kinda", "somewhat"], ["sorta", "somewhat"],
];

const WORDY: Swap[] = [
  ["(?:(?:a|the) )?light at the end of the tunnel", "hope"],
  // Only as an aside: "looking back at the house" means what it says.
  [String.raw`looking back(?: (?:on|at) (?:it|this|that)(?: now)?)?(?=\s*,| (?:I|we)(?![\p{L}]))`, "in hindsight"],
  ["at this moment in time", "now"], ["at this point in time", "now"], ["due to the fact that", "because"],
  ["in spite of the fact that", "although"], ["despite the fact that", "although"], ["in the event that", "if"],
  ["for the purpose of", "for"], ["a large number of", "many"], ["in the near future", "soon"],
  ["each and every", "every"], ["first and foremost", "first"],
];

function swaps(paras: Para[], list: Swap[], check: CheckId, note: string): Issue[] {
  const taken = new Set<string>();
  return list.flatMap(([from, to]) => {
    const source = from.replace(/ /g, String.raw`\s+`).replace(/’/g, "[’']");
    const hits = find(paras, new RegExp(String.raw`(?<![\p{L}\p{N}’'-])(?:${source})(?![\p{L}\p{N}-])`, "giu"))
      .map((h) => h.occ)
      // "kids’" is listed before "kids", so the shorter form leaves its places alone.
      .filter((o) => !taken.has(`${o.para}:${o.start}`));
    if (!hits.length) return [];
    for (const o of hits) taken.add(`${o.para}:${o.start}`);
    const shown = hits[0].text.toLowerCase();
    return [
      {
        key: `${check}:${to}:${shown}`,
        check,
        title: `${shown} → ${to}`,
        note,
        maybe: false,
        occurrences: hits,
        options: [{ label: to, count: 0, replacements: hits.map((at) => ({ at, with: adaptCase(at.text, to) })) }],
      },
    ];
  });
}

export const checkFormalWords = (paras: Para[]) => swaps(paras, INFORMAL, "formal", "An informal word.");
export const checkWordyPhrases = (paras: Para[]) => swaps(paras, WORDY, "wordy", "A long phrase where a word or two will do.");
