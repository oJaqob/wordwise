import { adaptCase, find, formOptions, word, type Form } from "./text";
import type { Issue, Occurrence, Para } from "./types";

/** British and American spellings of the same word. */
const UK_US: [string, string][] = [
  ["colour", "color"], ["favour", "favor"], ["behaviour", "behavior"], ["honour", "honor"], ["labour", "labor"],
  ["neighbour", "neighbor"], ["flavour", "flavor"], ["humour", "humor"], ["rumour", "rumor"], ["harbour", "harbor"],
  ["centre", "center"], ["metre", "meter"], ["litre", "liter"], ["theatre", "theater"], ["fibre", "fiber"],
  ["defence", "defense"], ["offence", "offense"], ["licence", "license"], ["pretence", "pretense"],
  ["catalogue", "catalog"], ["dialogue", "dialog"], ["analogue", "analog"],
  ["grey", "gray"], ["cheque", "check"], ["tyre", "tire"], ["plough", "plow"], ["programme", "program"],
  ["judgement", "judgment"], ["ageing", "aging"], ["acknowledgement", "acknowledgment"], ["fulfil", "fulfill"],
  ["enrol", "enroll"], ["skilful", "skillful"], ["travelling", "traveling"], ["travelled", "traveled"],
  ["cancelled", "canceled"], ["modelling", "modeling"], ["labelled", "labeled"], ["counsellor", "counselor"],
  ["towards", "toward"], ["whilst", "while"], ["amongst", "among"],
];

/** Words with an accented and a plain spelling. */
const ACCENTS: [string, string][] = [
  ["café", "cafe"], ["naïve", "naive"], ["fiancé", "fiance"], ["fiancée", "fiancee"], ["façade", "facade"],
  ["cliché", "cliche"], ["protégé", "protege"], ["déjà vu", "deja vu"], ["touché", "touche"], ["soufflé", "souffle"],
  ["jalapeño", "jalapeno"], ["piñata", "pinata"], ["coöperate", "cooperate"], ["rôle", "role"], ["entrée", "entree"],
  ["pâté", "pate"], ["résumé", "resume"], ["exposé", "expose"], ["communiqué", "communique"], ["attaché", "attache"],
];

const TYPOS: Record<string, string> = {
  teh: "the", recieve: "receive", recieved: "received", seperate: "separate", occured: "occurred", occurence: "occurrence",
  definately: "definitely", untill: "until", wich: "which", thier: "their", adress: "address", accomodate: "accommodate",
  begining: "beginning", beleive: "believe", existance: "existence", goverment: "government", enviroment: "environment",
  refered: "referred", tommorow: "tomorrow", wierd: "weird", acheive: "achieve", arguement: "argument",
  calender: "calendar", commitee: "committee", embarass: "embarrass", foriegn: "foreign", independant: "independent",
  neccessary: "necessary", noticable: "noticeable", occassion: "occasion", persistant: "persistent",
  publically: "publicly", reccomend: "recommend", relevent: "relevant", succesful: "successful", threshhold: "threshold",
};

const CONTRACTIONS: [string, string][] = [
  ["do not", "don’t"], ["does not", "doesn’t"], ["did not", "didn’t"], ["is not", "isn’t"], ["are not", "aren’t"],
  ["was not", "wasn’t"], ["were not", "weren’t"], ["have not", "haven’t"], ["has not", "hasn’t"], ["will not", "won’t"],
  ["would not", "wouldn’t"], ["could not", "couldn’t"], ["should not", "shouldn’t"], ["cannot", "can’t"],
  ["it is", "it’s"], ["that is", "that’s"], ["we are", "we’re"], ["they are", "they’re"], ["you are", "you’re"],
  ["we have", "we’ve"], ["they have", "they’ve"], ["I am", "I’m"], ["we will", "we’ll"], ["they will", "they’ll"],
];

/** Pairs that are a choice of word, not British against American: both are fine, so mixing them is only worth a look. */
const WORD_CHOICE = new Set(["whilst", "towards", "amongst"]);

/** Consistency between two spellings, or among a few. `key` names each pair for the issue. */
function pairIssues(paras: Para[], pairs: [string, string][], kind: string, check: Issue["check"], names: [string, string]) {
  const issues: Issue[] = [];
  for (const [a, b] of pairs) {
    const hits = (w: string) => find(paras, new RegExp(word(w.replace(/ /g, "\\s+")), "giu")).map((h) => h.occ);
    const as = hits(a);
    const bs = hits(b);
    if (!as.length || !bs.length) continue;
    const forms: Form[] = [
      { label: a, occs: as },
      { label: b, occs: bs },
    ];
    issues.push({
      key: `${check}:${kind}:${a}`,
      check,
      title: `${a} / ${b}`,
      note: WORD_CHOICE.has(a) ? "Both forms are used. Either is correct, but a document reads more evenly with one." : `${names[0]} and ${names[1]} spellings are both used.`,
      maybe: WORD_CHOICE.has(a),
      occurrences: [...as, ...bs],
      options: formOptions(forms, (at, label) => adaptCase(at.text, label)),
    });
  }
  return issues;
}

/** Words ending -ise and -ize, split by ending. */
function endingHits(paras: Para[]) {
  const ise = find(paras, /(?<![\p{L}\p{N}])\p{L}{3,}(?:is(?:e|es|ed|ing|ation|ations)|iz(?:e|es|ed|ing|ation|ations))(?![\p{L}\p{N}])/giu);
  const stem = (w: string) => w.toLowerCase().replace(/iz/, "is");
  const bad = new Set("advise advised advises advising revise revised revises revising surprise surprised surprising comprise comprised comprises promise promised promises exercise exercised exercises franchise otherwise likewise disguise supervise supervised supervisor compromise rise arise arises premise premises treatise merchandise enterprise expertise paradise precise concise raise raised raising praise praised noise noises poise".split(" "));
  const s = ise.filter((h) => !bad.has(stem(h.occ.text)) && !bad.has(h.occ.text.toLowerCase()));
  return {
    ise: s.filter((h) => /is(?!t)/i.test(h.occ.text) && !/iz/i.test(h.occ.text)).map((h) => h.occ),
    ize: s.filter((h) => /iz/i.test(h.occ.text)).map((h) => h.occ),
  };
}

/** -ise and -ize endings, which should all go one way. */
function endings(paras: Para[]): Issue[] {
  const { ise: isS, ize: izs } = endingHits(paras);
  if (!isS.length || !izs.length) return [];
  return [
    {
      key: "spelling:ise-ize",
      check: "spelling",
      title: "-ise / -ize endings",
      note: "Both -ise and -ize spellings are used.",
      maybe: false,
      occurrences: [...isS, ...izs],
      options: formOptions(
        [
          { label: "-ise (organise)", occs: isS },
          { label: "-ize (organize)", occs: izs },
        ],
        (at, label) => {
          const toIse = label.startsWith("-ise");
          return at.text.replace(toIse ? /iz/i : /is(?=e|es|ed|ing|ation)/i, (m) => adaptCase(m, toIse ? "is" : "iz"));
        },
      ),
    },
  ];
}

/** Pairs where one form is also correct in the other variety (a check, a program, to meter), so one of them alone says nothing. */
const SHARED = new Set(["cheque", "tyre", "programme", "metre", "dialogue", "analogue", "towards", "whilst", "amongst"]);

function varieties(paras: Para[]) {
  const hits = (w: string) => find(paras, new RegExp(word(w), "giu")).map((h) => h.occ);
  const pairs = UK_US.filter(([uk]) => !SHARED.has(uk)).map(([uk, us]) => ({ uk, us, ukHits: hits(uk), usHits: hits(us) }));
  const { ise, ize } = endingHits(paras);
  const ukScore = pairs.reduce((n, p) => n + p.ukHits.length, ise.length);
  const usScore = pairs.reduce((n, p) => n + p.usHits.length, ize.length);
  return { pairs, british: ukScore >= 2 && usScore * 3 <= ukScore, american: usScore >= 2 && ukScore * 3 <= usScore };
}

/** Which spelling the document mostly uses, when it clearly leans one way. */
export function spellingVariety(paras: Para[]): "british" | "american" | undefined {
  const { british, american } = varieties(paras);
  return british ? "british" : american ? "american" : undefined;
}

/** A spelling from the other variety in a document that is otherwise British or American. */
function loneVariants(paras: Para[]): Issue[] {
  const { pairs, british, american } = varieties(paras);
  if (!british && !american) return [];
  return pairs.flatMap(({ uk, us, ukHits, usHits }) => {
    const lone = british ? usHits : ukHits;
    if (!lone.length || (british ? ukHits : usHits).length) return [];
    const right = british ? uk : us;
    const wrong = british ? us : uk;
    return [
      {
        key: `spelling:lone:${uk}`,
        check: "spelling" as const,
        title: `${wrong} → ${right}`,
        note: `The rest of the document uses ${british ? "British" : "American"} spelling.${uk === "licence" ? " In British English “licence” is the noun and “license” the verb." : ""}`,
        maybe: true,
        occurrences: lone,
        options: [{ label: right, count: 0, replacements: lone.map((at) => ({ at, with: adaptCase(at.text, right) })) }],
      },
    ];
  });
}

/** Words after ’s that show it stands for "has" (he’s got, she’s been); otherwise it is "is". */
const HAS_NEXT = /^\s+(?:got|gotten|been|had|done|become|made|taken|seen|never|already|just)(?![\p{L}])/iu;
/** Words after ’d that show it stands for "had" (he’d been, she’d cheated); otherwise it is "would". */
const HAD_NEXT = /^\s+(?:been|had|gone|done|seen|taken|better|already|never|\p{L}+ed)(?![\p{L}])/iu;

/**
 * What a contraction stands for, or null where it could be more than one thing and nothing around it says which.
 * `after` is the text that follows it; ’s and ’d are read from the next word.
 */
function expand(t: string, after = ""): string | null {
  const low = t.toLowerCase().replace("'", "’");
  if (low === "can’t") return adaptCase(t, "cannot");
  if (low === "won’t") return adaptCase(t, "will not");
  if (low === "shan’t") return adaptCase(t, "shall not");
  const not = /^(\p{L}+)n’t$/u.exec(low);
  if (not) return not[1] === "ai" ? null : `${t.slice(0, not[1].length)} not`;
  const pronoun = /^(\p{L}+)’([sd])$/u.exec(low);
  if (pronoun) {
    const stem = t.slice(0, pronoun[1].length);
    if (pronoun[2] === "s") return `${stem} ${HAS_NEXT.test(after) ? "has" : "is"}`;
    return `${stem} ${HAD_NEXT.test(after) ? "had" : "would"}`;
  }
  const rest = /^(\p{L}+)’(re|ve|ll|m)$/u.exec(low);
  return rest ? t.slice(0, rest[1].length) + { re: " are", ve: " have", ll: " will", m: " am" }[rest[2]] : null;
}

const SPELT_OUT = word(String.raw`(?:(?:do|does|did|is|are|was|were|have|has|had|would|could|should|must)\s+not|cannot)`);
const CONTRACTED = word(String.raw`(?:\p{L}+n[’']t|\p{L}+[’'](?:re|ve|ll|m)|(?:i|you|he|she|it|we|they|who|that|there|here|what)[’'](?:d|s))`);

/** Contractions in a document that otherwise spells them out. `taken` are ones another issue already lists. */
function looseContractions(paras: Para[], taken: Set<string>): Issue[] {
  const spelt = find(paras, new RegExp(SPELT_OUT, "giu")).length;
  const loose = find(paras, new RegExp(CONTRACTED, "giu"))
    .map((h) => h.occ)
    .filter((o) => !taken.has(`${o.para}:${o.start}`));
  if (spelt < 4 || !loose.length || loose.length > spelt) return [];
  const replacements = loose.flatMap((at) => {
    const full = expand(at.text, paras[at.para].text.slice(at.end));
    return full ? [{ at, with: full }] : [];
  });
  return [
    {
      key: "spelling:contraction-register",
      check: "spelling",
      title: "Contractions in a document that spells them out",
      note: "Most of the document writes “do not”, so “don’t” stands out. “he’s” and “I’d” are written out as “is”, “has”, “would” or “had” from the word after them, so check those.",
      maybe: true,
      occurrences: loose,
      options: replacements.length ? [{ label: "Write them out (do not)", count: 0, replacements }] : [],
    },
  ];
}

/** Every contraction, for documents that should have none. Off unless chosen. */
export function checkContractions(paras: Para[]): Issue[] {
  const hits = find(paras, new RegExp(CONTRACTED, "giu")).map((h) => h.occ);
  if (!hits.length) return [];
  const replacements = hits.flatMap((at) => {
    const full = expand(at.text, paras[at.para].text.slice(at.end));
    return full ? [{ at, with: full }] : [];
  });
  return [
    {
      key: "contractions:all",
      check: "contractions",
      title: "Contractions",
      note: "Formal writing spells these out. “he’s” and “I’d” are written out as “is”, “has”, “would” or “had” from the word after them, so check those.",
      maybe: true,
      occurrences: hits,
      options: replacements.length ? [{ label: "Write them out", count: 0, replacements }] : [],
    },
  ];
}

export function checkSpelling(paras: Para[]): Issue[] {
  const issues = [
    ...pairIssues(paras, UK_US, "variant", "spelling", ["British", "American"]),
    ...endings(paras),
    ...loneVariants(paras),
    ...pairIssues(paras, ACCENTS, "accent", "spelling", ["Accented", "plain"]),
  ];

  for (const [typo, right] of Object.entries(TYPOS)) {
    const hits = find(paras, new RegExp(word(typo), "giu")).map((h) => h.occ);
    if (!hits.length) continue;
    issues.push({
      key: `spelling:typo:${typo}`,
      check: "spelling",
      title: `${typo} → ${right}`,
      note: "Common misspelling.",
      maybe: false,
      occurrences: hits,
      options: [{ label: right, count: 0, replacements: hits.map((at) => ({ at, with: adaptCase(at.text, right) })) }],
    });
  }

  // The same word twice in a row: "and and". Some doublings are grammatical ("had had", "that that").
  const doubled = new Map<string, { at: Occurrence; with: string }[]>();
  for (const h of find(paras, /(?<![\p{L}\p{N}’'-])(\p{L}+)[ \t]+\1(?![\p{L}\p{N}’-])/giu)) {
    const w = h.match[1].toLowerCase();
    if (w === "had" || w === "that") continue;
    (doubled.get(w) ?? doubled.set(w, []).get(w)!).push({ at: h.occ, with: h.match[1] });
  }
  for (const [w, fixes] of doubled) {
    issues.push({
      key: `spelling:repeat:${w}`,
      check: "spelling",
      title: `${w} ${w} → ${w}`,
      note: "The same word twice in a row.",
      maybe: false,
      occurrences: fixes.map((f) => f.at),
      options: [{ label: w, count: 0, replacements: fixes }],
    });
  }

  // Contractions used both ways for the same wording.
  const taken = new Set<string>();
  for (const [full, short] of CONTRACTIONS) {
    const fulls = find(paras, new RegExp(word(full.replace(/ /g, "\\s+")), "gu")).map((h) => h.occ);
    const shorts = find(paras, new RegExp(word(short.replace("’", "[’']")), "gu")).map((h) => h.occ);
    if (!fulls.length || !shorts.length) continue;
    for (const o of shorts) taken.add(`${o.para}:${o.start}`);
    issues.push({
      key: `spelling:contraction:${full}`,
      check: "spelling",
      title: `${full} / ${short}`,
      note: "Used both in full and as a contraction.",
      maybe: true,
      occurrences: [...fulls, ...shorts],
      options: formOptions(
        [
          { label: full, occs: fulls },
          { label: short, occs: shorts },
        ],
        (at, label) => adaptCase(at.text, label),
      ),
    });
  }
  issues.push(...looseContractions(paras, taken));
  return issues;
}
