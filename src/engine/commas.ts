import { find, occurrence } from "./text";
import type { Issue, Para } from "./types";

/** Words and phrases that open a sentence and are set off by a comma: "However, the panel met." */
const OPENERS = [
  "However", "Therefore", "Moreover", "Furthermore", "Nevertheless", "Nonetheless", "Consequently", "Additionally", "Accordingly",
  "Subsequently", "Alternatively", "Meanwhile", "Otherwise", "Instead", "Overall", "Similarly", "Indeed", "Finally", "Firstly",
  "Secondly", "Thirdly", "Unfortunately", "Fortunately", "Afterwards", "Specifically",
  "For example", "For instance", "In addition", "In conclusion", "In summary", "In particular", "In contrast", "By contrast",
  "As a result", "On the other hand", "In other words", "Above all", "At first", "Of course",
];
/** Linking words that take a comma after them following a semicolon: "; however, the panel met". */
const AFTER_SEMICOLON = ["however", "therefore", "moreover", "furthermore", "nevertheless", "nonetheless", "consequently", "otherwise", "meanwhile", "instead"];

/** What may follow without the comma being missing: "In addition to the panel", "Instead of waiting", "However you look at it". */
const NOT_AN_OPENER: Record<string, RegExp> = {
  "In addition": /^to$/i,
  "As a result": /^of$/i,
  Instead: /^of$/i,
  "At first": /^(?:sight|glance|light)$/i,
  "Of course": /^(?:not)$/i,
  However: /^(?:you|we|they|i|he|she|it|much|many|hard|long|well|far|often|few|little|great|high|low|bad|good|big|small|quickly|slowly|closely|carefully|strongly|then|ever)$/i,
  Overall: /^(?:responsibility|control|cost|budget)$/i,
};

const START = String.raw`(?<=^|[.!?]["”’)]*\s+)`;
const ahead = String.raw`(?=\s+(\p{L}+))`;

/** Words that start a clause which sets the scene for the main one: "If we cut contact, I will…". */
const CLAUSE_OPENERS = "If|Unless|When|Whenever|Although|Though|While|Whilst|Once|Because|Since|Even if|Even though|As soon as|As long as|Provided that";
const SUBJECT = "I|we|you|he|she|they|it";
const AUXILIARY = String.raw`(?:will|would|can|could|shall|should|may|might|must|do|does|did|am|is|are|was|were|have|has|had|cannot|won[’']t|can[’']t|[’']ll)`;
/** A word before the pronoun that means the pronoun starts a clause inside the first one: "If he says we should go, …". */
const REPORTS = /^(?:says?|said|thinks?|thought|believes?|believed|knows?|knew|hopes?|hoped|feels?|felt|means?|meant|suggests?|suggested|shows?|showed|found|finds?|that|and|but|or|than|as|so|what|how|why|whether|when|if|because|while|where|which|who|see|saw|agree[sd]?|decides?|decided|expects?|expected|assume[sd]?|realis(?:e[sd]?)|realiz(?:e[sd]?)|remember(?:s|ed)?|told|tell|tells|ask(?:s|ed)?|promise[sd]?|ensure[sd]?|confirm(?:s|ed)?|say)$/i;

/** A clause that opens a sentence and runs into the main one with no comma: "If we cut contact I will…". */
function clauses(paras: Para[]): Issue[] {
  const pattern = new RegExp(`${START}(${CLAUSE_OPENERS})((?:\\s+[\\p{L}’'-]+){2,14}?)\\s+(?=(?:${SUBJECT})\\s+${AUXILIARY}(?![\\p{L}]))`, "gu");
  const hits = find(paras, pattern)
    .filter((h) => !paras[h.occ.para].heading)
    .flatMap((h) => {
      const last = /([\p{L}’'-]+)$/u.exec(h.match[2])?.[1];
      if (!last || REPORTS.test(last)) return [];
      const end = h.occ.start + h.match[1].length + h.match[2].length;
      return [occurrence(paras, h.occ.para, end - last.length, end)];
    });
  if (!hits.length) return [];
  return [
    {
      key: "commas:clause",
      check: "commas",
      title: "Opening clause with no comma after it",
      note: "A clause that opens a sentence is set off from the main one: “If we cut contact, I will wipe the debt.”",
      maybe: true,
      occurrences: hits,
      options: [{ label: "Add the commas", count: 0, replacements: hits.map((at) => ({ at, with: `${at.text},` })) }],
    },
  ];
}

/** An opening word or phrase with no comma after it, such as "However the panel met". */
export function checkCommas(paras: Para[]): Issue[] {
  return [...openers(paras), ...clauses(paras)];
}

function openers(paras: Para[]): Issue[] {
  const phrase = OPENERS.map((o) => o.replace(/ /g, String.raw`\s+`)).join("|");
  const opening = find(paras, new RegExp(`${START}(${phrase})${ahead}`, "gu")).filter((h) => {
    const key = OPENERS.find((o) => o.replace(/ /g, " ") === h.match[1].replace(/\s+/g, " "));
    return !(key && NOT_AN_OPENER[key]?.test(h.match[2]));
  });
  const linking = find(paras, new RegExp(String.raw`(?<=;\s+)(${AFTER_SEMICOLON.join("|")})${ahead}`, "gu")).filter((h) => !/^of$/i.test(h.match[2]));
  const hits = [...opening, ...linking].filter((h) => !paras[h.occ.para].heading);
  if (!hits.length) return [];
  return [
    {
      key: "commas:introductory",
      check: "commas",
      title: "Opening words with no comma after them",
      note: "Words like “However” and phrases like “For example” are set off with a comma: “However, the panel met.”",
      maybe: true,
      occurrences: hits.map((h) => h.occ),
      options: [{ label: "Add the commas", count: 0, replacements: hits.map((h) => ({ at: h.occ, with: `${h.occ.text},` })) }],
    },
  ];
}
