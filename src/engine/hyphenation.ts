import { mostCommon, occurrence, SMALL, tokenise } from "./text";
import type { Issue, Occurrence, Para } from "./types";

/**
 * Finds compounds written in more than one way: email / e-mail, web site / website.
 * Each form is stored as a "shape": where the joins fall and what is in them ("1-" for e-mail,
 * "" for email). Applying a shape to a word keeps its own capitals and plural.
 */
type Shape = string;

/** Pairs that mean different things joined and apart. */
const DIFFERENT = new Set(
  ("everyday sometime sometimes someone everyone anyone maybe already altogether anymore anyway onto into cannot " +
    "awhile alright resign recover recreate reform recount resent represent redress repress restore remark " +
    // Phrasal verbs are two words ("break up"), and the noun is hyphenated or closed ("a break-up").
    "breakup breakdown backup setup checkup takeaway workout makeup lookup rollout standoff handout printout cutoff " +
    "followup letdown comeback hangup shutdown warmup").split(" "),
);

const stem = (s: string) => {
  const low = s.toLowerCase();
  return low.length > 4 && low.endsWith("s") && !low.endsWith("ss") ? low.slice(0, -1) : low;
};

function applyShape(shape: Shape, raw: string): string {
  const letters = raw.replace(/[- ]/g, "");
  const joins = [...shape.matchAll(/(\d+)([- ])/g)].map((m) => ({ at: Number(m[1]), sep: m[2] }));
  if (!joins.length) {
    // Closing up "E-Mail" should give "Email", but "E-MAIL" should stay in capitals.
    if (letters === letters.toUpperCase()) return letters;
    const parts = raw.split(/[- ]/);
    return parts[0] + parts.slice(1).join("").toLowerCase();
  }
  let out = "";
  let from = 0;
  for (const { at, sep } of joins) {
    out += letters.slice(from, at) + sep;
    from = at;
  }
  return out + letters.slice(from);
}

export function checkHyphenation(paras: Para[]): Issue[] {
  const all = paras.map((p) => tokenise(p.text));
  const groups = new Map<string, Map<Shape, Occurrence[]>>();
  const add = (key: string, shape: Shape, occ: Occurrence) => {
    const forms = groups.get(key) ?? groups.set(key, new Map()).get(key)!;
    (forms.get(shape) ?? forms.set(shape, []).get(shape)!).push(occ);
  };

  // 1. Hyphenated compounds decide what to look for. Remember where each one's joins fall.
  const joinsByKey = new Map<string, string>();
  const closed = new Set<string>();
  all.forEach((tokens, p) => {
    for (let i = 0; i < tokens.length; i++) {
      let j = i;
      while (tokens[j].gap === "-" && j + 1 < tokens.length) j++;
      if (j === i) {
        closed.add(stem(tokens[i].text));
        continue;
      }
      const parts = tokens.slice(i, j + 1).map((t) => t.text);
      const key = stem(parts.join(""));
      if (/\p{L}/u.test(parts[parts.length - 1]) && key.length >= 4 && !DIFFERENT.has(key)) {
        let at = 0;
        const joins = parts.slice(0, -1).map((w) => (at += w.length));
        joinsByKey.set(key, joins.join());
        add(key, joins.map((n) => `${n}-`).join(""), occurrence(paras, p, tokens[i].start, tokens[j].end));
      }
      i = j;
    }
  });

  // 2. Look for the same letters written closed up, or as separate words.
  all.forEach((tokens, p) => {
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].gap === "-" || tokens[i - 1]?.gap === "-") continue;
      const single = stem(tokens[i].text);
      if (joinsByKey.has(single)) add(single, "", occurrence(paras, p, tokens[i].start, tokens[i].end));

      let joined = tokens[i].text;
      const joins: number[] = [];
      for (let j = i + 1; j < Math.min(tokens.length, i + 6); j++) {
        if (tokens[j - 1].gap !== " " || tokens[j].gap === "-") break;
        joins.push(joined.length);
        joined += tokens[j].text;
        const key = stem(joined);
        const words = tokens.slice(i, j + 1).map((t) => t.text.toLowerCase());
        const matchesHyphen = joinsByKey.get(key) === joins.join() && !words.every((w) => SMALL.has(w));
        const matchesClosed =
          j === i + 1 && !joinsByKey.has(key) && closed.has(key) && !DIFFERENT.has(key) &&
          words.every((w) => w.length >= 3 && !SMALL.has(w));
        if (matchesHyphen || matchesClosed) {
          add(key, joins.map((n) => `${n} `).join(""), occurrence(paras, p, tokens[i].start, tokens[j].end));
        }
      }
    }
  });

  // 3. Closed forms of the pairs found only as "web site" / "website".
  all.forEach((tokens, p) => {
    tokens.forEach((t, i) => {
      const key = stem(t.text);
      if (!joinsByKey.has(key) && groups.has(key) && t.gap !== "-" && tokens[i - 1]?.gap !== "-") {
        add(key, "", occurrence(paras, p, t.start, t.end));
      }
    });
  });

  const issues: Issue[] = [];
  for (const [key, forms] of groups) {
    if (forms.size < 2) continue;
    const sorted = [...forms].sort((a, b) => b[1].length - a[1].length);
    const everything = sorted.flatMap(([, occs]) => occs);
    // "well-known" / "well known" can both be right. "web site" / "website" is only a spelling choice.
    const open = sorted.some(([shape]) => shape.includes(" ")) && sorted.some(([shape]) => shape.includes("-"));
    // Offer each form in the same number (singular or plural) and lower case where possible.
    const sample = mostCommon(everything.map((o) => o.text.replace(/[- ]/g, "").toLowerCase()));
    const options = sorted.map(([shape, occs]) => ({
      label: applyShape(shape, sample),
      count: occs.length,
      replacements: everything
        .filter((o) => !occs.includes(o))
        .map((at) => ({ at, with: applyShape(shape, at.text) })),
    }));
    issues.push({
      key: `hyphenation:${key}`,
      check: "hyphenation",
      title: options.map((o) => o.label).join(" / "),
      note: open
        ? "This can depend on grammar: often hyphenated before a noun (a well-known case), but not after (it is well known)."
        : undefined,
      maybe: open,
      occurrences: everything,
      options,
    });
  }
  return issues;
}
