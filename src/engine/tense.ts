import { occurrence, tokenise, type Token } from "./text";
import type { Issue, Para } from "./types";

/**
 * Finds paragraphs written mostly in the past (or present) tense with a sentence in the other.
 * It reads tense from common verbs only: was/were/had, -ed and irregular past forms after a subject
 * pronoun, and is/are/am or a common verb after a pronoun for the present. Sentences it cannot judge
 * (modals, quotes, "now", mixed tenses) are skipped, so it misses some shifts rather than inventing them.
 */
type Tense = "past" | "present";

const PRONOUNS = new Set("i he she they we you it".split(" "));
/** Words that can sit between a pronoun and its verb: "he repeatedly ignored", "I also feel". */
const BETWEEN = new Set("also never just still always often usually really then even only already".split(" "));
const PAST_BE = new Set("was were wasn weren had hadn didn".split(" "));
const PRESENT_BE = new Set("is are am isn aren doesn don m re".split(" "));
const AUX = new Set("be been being am is are was were have has had having do does did".split(" "));
const SKIP_SENTENCE = new Set(
  ("will would could should might may can cannot must shall ll won now today currently nowadays tomorrow if " +
    "whenever usually generally typically").split(" "),
);

const IRREGULAR_PAST = new Set(
  ("said told came made took saw knew felt thought began ran gave found got became left kept brought bought stood " +
    "heard held wrote sat spoke lost met paid sent built fell understood meant led chose drove ate slept wore threw " +
    "broke forgot woke showed asked replied").split(" "),
);
/** Base forms of common verbs. Not ones whose past is spelt the same (put, set, read, cut, let). */
const VERBS = (
  "say tell feel think know want need find get go make take see seem ask keep become continue try believe hope have do " +
  "come give leave look live love like hate end begin start remain hold modify change move add use create update review " +
  "check adjust apply run work open close build write read_ choose pick select edit remove delete save send share " +
  "show set_ turn call help join manage meet plan prepare provide record replace require reset restore return " +
  "review run store submit support test track try understand verify visit wait watch accept allow answer arrange " +
  "assign begin bring buy carry cover decide define describe determine discuss enter explain follow include increase " +
  "learn list mark mean note offer order pay prefer produce reduce refer remember report reply respond rely repeat " +
  "sign sit speak spend stand stop suggest talk teach trust update walk win wish wonder wrap fix finish drop draw " +
  "handle log lock load map match merge name notice pass print push raise reach reject rename resolve sort split " +
  "switch tag tick toggle type upload view"
)
  .split(" ")
  .filter((v) => !v.endsWith("_"));
/** Base forms and their -s forms: "I modify", "he modifies". */
const PRESENT = new Set(
  VERBS.flatMap((v) => [v, /(?:s|x|ch|sh|z|o)$/.test(v) ? `${v}es` : /[^aeiou]y$/.test(v) ? `${v.slice(0, -1)}ies` : `${v}s`]).concat(["has", "does", "goes"]),
);
/** Ends in "ed" but is not a past tense verb. */
const NOT_PAST = new Set(
  "need indeed hundred speed feed seed breed sacred naked wicked beloved red bed shed embed proceed exceed succeed creed weed bleed hatred kindred".split(" "),
);

/** "I feel", "I do not think": the writer's view now, which is correctly present tense in any story. */
const OPINION = /\bI\s+(?:(?:do|don['’]?t|not|also|really|still|just|always|never)\s+)*(?:feel|think|believe|know|want|hope|wonder|suppose|guess|understand|worry|doubt|agree|see|mean)\b/i;

/** Blanks out quoted speech without moving anything else. */
const unquote = (text: string) =>
  text.replace(/“[^”]*”|"[^"]*"|‘[^’]*’(?=\W|$)/g, (m) => " ".repeat(m.length));

/** The word that makes `tokens[i]` a verb: the subject pronoun before it, ignoring small adverbs. */
function afterPronoun(tokens: Token[], i: number): boolean {
  let j = i - 1;
  while (j >= 0 && (BETWEEN.has(tokens[j].text.toLowerCase()) || /ly$/i.test(tokens[j].text))) j--;
  return j >= 0 && PRONOUNS.has(tokens[j].text.toLowerCase()) && tokens[j].gap.trim() === "";
}

interface Marker {
  tense: Tense;
  token: Token;
}

function markers(tokens: Token[]): Marker[] | null {
  const found: Marker[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const w = t.text.toLowerCase();
    if (SKIP_SENTENCE.has(w)) return null;
    if (PAST_BE.has(w) && w !== "had") found.push({ tense: "past", token: t });
    else if (w === "had" && !AUX.has(tokens[i - 1]?.text.toLowerCase() ?? "")) found.push({ tense: "past", token: t });
    else if (PRESENT_BE.has(w)) found.push({ tense: "present", token: t });
    else if (afterPronoun(tokens, i)) {
      if (PRESENT.has(w)) found.push({ tense: "present", token: t });
      else if (IRREGULAR_PAST.has(w) || (w.length > 4 && w.endsWith("ed") && !NOT_PAST.has(w))) {
        found.push({ tense: "past", token: t });
      }
    }
  }
  return found;
}

export function checkTense(paras: Para[]): Issue[] {
  const issues: Issue[] = [];
  paras.forEach((para, p) => {
    if (para.heading) return;
    const text = unquote(para.text);
    const classified: { tense: Tense; token: Token }[] = [];
    for (const m of text.matchAll(/[^.!?\n]+[.!?]*/g)) {
      if (!/\p{L}/u.test(m[0]) || OPINION.test(m[0])) continue;
      const tokens = tokenise(m[0]).map((t) => ({ ...t, start: t.start + m.index, end: t.end + m.index }));
      const found = markers(tokens);
      if (!found?.length) continue;
      const tenses = new Set(found.map((f) => f.tense));
      if (tenses.size === 1) classified.push({ tense: found[0].tense, token: found[0].token });
    }
    if (classified.length < 3) return;

    const past = classified.filter((c) => c.tense === "past");
    const present = classified.filter((c) => c.tense === "present");
    const [main, mainTense, odd, oddTense]: [typeof past, Tense, typeof past, Tense] =
      past.length >= present.length ? [past, "past", present, "present"] : [present, "present", past, "past"];
    if (!odd.length || main.length < 2 * odd.length) return;

    issues.push({
      key: `tense:${para.text.slice(0, 40)}:${odd.map((o) => o.token.start).join(",")}`,
      check: "tense",
      title: `Mostly ${mainTense} tense, but ${odd.length === 1 ? "a sentence is" : `${odd.length} sentences are`} ${oddTense}`,
      note: "Check whether the change of tense is deliberate. Samewise reads tense from common verbs, so it can misjudge a sentence.",
      maybe: true,
      occurrences: odd.map((o) => occurrence(paras, p, o.token.start, o.token.end)),
      options: [],
    });
  });
  return issues;
}
