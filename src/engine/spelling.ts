import { adaptCase, find, formOptions, type Form } from "./text";
import type { Issue, Para } from "./types";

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

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** Words that number what follows them: section 2, s.1(4), ss.1 and 2, page 3, Article 8. */
const REFERENCE =
  /(?:^|[^\p{L}])(?:ss?|pp?|paras?|arts?|regs?|cl|chs?|figs?|nos?|r|rr|sch|pt|vol|v|ch|section|sections|paragraph|paragraphs|clause|clauses|article|articles|chapter|chapters|page|pages|figure|figures|table|tables|rule|rules|regulation|regulations|schedule|schedules|part|parts|step|steps|item|items|appendix|annex|version|level|stage|phase|grade|year|volume|question|questions|box|note|notes)\.?\s*(?:\d+[\p{L}]?(?:\(\w+\))*\s*(?:,|and|or|to|&|–|-)\s*)*\(?$/iu;

/** Whether the digit at `at` labels something (section 2) or sits in a reference (s.1(4)), rather than counting. */
function isReference(text: string, at: number): boolean {
  const before = text.slice(Math.max(0, at - 40), at);
  return REFERENCE.test(before) || /[\p{L}\p{N}]\($/u.test(before);
}

const word = (w: string) => `(?<![\\p{L}\\p{N}’'-])${w}(?![\\p{L}\\p{N}’-])`;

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
      note: `${names[0]} and ${names[1]} spellings are both used.`,
      maybe: false,
      occurrences: [...as, ...bs],
      options: formOptions(forms, (at, label) => adaptCase(at.text, label)),
    });
  }
  return issues;
}

/** -ise and -ize endings, which should all go one way. */
function endings(paras: Para[]): Issue[] {
  const ise = find(paras, /(?<![\p{L}\p{N}])\p{L}{3,}(?:is(?:e|es|ed|ing|ation|ations)|iz(?:e|es|ed|ing|ation|ations))(?![\p{L}\p{N}])/giu);
  const stem = (w: string) => w.toLowerCase().replace(/iz/, "is");
  const bad = new Set("advise advised advises advising revise revised revises revising surprise surprised surprising comprise comprised comprises promise promised promises exercise exercised exercises franchise otherwise likewise disguise supervise supervised supervisor compromise rise arise arises premise premises treatise merchandise enterprise expertise paradise precise concise raise raised raising praise praised noise noises poise".split(" "));
  const s = ise.filter((h) => !bad.has(stem(h.occ.text)) && !bad.has(h.occ.text.toLowerCase()));
  const isS = s.filter((h) => /is(?!t)/i.test(h.occ.text) && !/iz/i.test(h.occ.text)).map((h) => h.occ);
  const izs = s.filter((h) => /iz/i.test(h.occ.text)).map((h) => h.occ);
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

function numbers(paras: Para[]): Issue[] {
  const words = find(paras, new RegExp(word(`(?:${NUMBER_WORDS.slice(2).join("|")})`), "giu")).map((h) => h.occ);
  // Digits on their own, not part of a figure, a unit, a date or a reference.
  const digits = find(paras, /(?<![\p{L}\p{N}.,/:%$£€#-])(?:[2-9]|10)(?![\p{L}\p{N}%/:-]|[.,]\d)/gu)
    .filter((h) => !isReference(paras[h.occ.para].text, h.occ.start))
    .map((h) => h.occ);
  if (!words.length || !digits.length) return [];
  return [
    {
      key: "spelling:numbers",
      check: "spelling",
      title: "Numbers up to ten as words and as digits",
      maybe: true,
      note: "Often words below 10 and figures from 10 up, but measurements and lists may differ.",
      occurrences: [...words, ...digits],
      options: formOptions(
        [
          { label: "Words (three)", occs: words },
          { label: "Digits (3)", occs: digits },
        ],
        (at, label) =>
          label.startsWith("Words")
            ? NUMBER_WORDS[Number(at.text)]
            : String(NUMBER_WORDS.indexOf(at.text.toLowerCase())),
      ),
    },
  ];
}

export function checkSpelling(paras: Para[]): Issue[] {
  const issues = [
    ...pairIssues(paras, UK_US, "variant", "spelling", ["British", "American"]),
    ...endings(paras),
    ...pairIssues(paras, ACCENTS, "accent", "spelling", ["Accented", "plain"]),
    ...numbers(paras),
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

  // Contractions: only when the same wording is used both ways.
  for (const [full, short] of CONTRACTIONS) {
    const fulls = find(paras, new RegExp(word(full.replace(/ /g, "\\s+")), "gu")).map((h) => h.occ);
    const shorts = find(paras, new RegExp(word(short.replace("’", "[’']")), "gu")).map((h) => h.occ);
    if (!fulls.length || !shorts.length) continue;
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
  return issues;
}
