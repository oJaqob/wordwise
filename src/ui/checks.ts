import type { CheckId, PartKind } from "../engine";
import type { IconName } from "./icons";

/** Every check, in the order its group is shown, with what it looks for in a reader's terms. */
export const CHECKS: { id: CheckId; label: string; about: string; icon: IconName }[] = [
  { id: "rules", label: "Your rules", about: "Swaps words for your preferred wording.", icon: "bookLetter" },
  { id: "grammar", label: "Grammar", about: "Agreement, its and it’s, a and an, could of, and other slips.", icon: "grammarError" },
  { id: "hyphenation", label: "Hyphenation", about: "The same word hyphenated, spaced or joined (e-mail, email).", icon: "continuous" },
  { id: "capitalisation", label: "Capitalisation", about: "The same word with and without a capital (Board, board).", icon: "changeCase" },
  { id: "abbreviations", label: "Abbreviations", about: "Abbreviations written more than one way (U.K., UK).", icon: "uppercase" },
  { id: "tense", label: "Tense", about: "Sentences that slip between past and present.", icon: "clock" },
  { id: "dashes", label: "Dashes and compounds", about: "Prefixes and compound numbers joined in different ways.", icon: "dash" },
  { id: "commas", label: "Commas", about: "Opening words with no comma after them (However, For example).", icon: "comma" },
  { id: "contractions", label: "Contractions", about: "Every contraction (it’s, there’s, don’t), for formal writing.", icon: "grammar" },
  { id: "formal", label: "Formal words", about: "Changes informal words (mum, dad, kids) to formal ones when you press Check document.", icon: "bookLetter" },
  { id: "wordy", label: "Wordy phrases", about: "Shortens long phrases (light at the end of the tunnel → hope) when you press Check document.", icon: "editStyle" },
  { id: "dates", label: "Dates and times", about: "Dates and times joined in different ways (27/07/2025, 08:59 and 27/07/2025 @ 08:59).", icon: "calendar" },
  { id: "spelling", label: "Spelling", about: "British and American spellings, -ise and -ize, numbers as words or digits.", icon: "proofing" },
  { id: "style", label: "Style", about: "Decades, thousands, units and spacing written different ways.", icon: "editStyle" },
  { id: "punctuation", label: "Punctuation", about: "Serial commas, brackets or quotation marks left open, and full stops inside or outside quotes.", icon: "period" },
  { id: "headings", label: "Headings", about: "Headings in a mix of Title Case and Sentence case.", icon: "heading" },
  { id: "lists", label: "Lists", about: "List items with mixed capitals and full stops.", icon: "bullets" },
  { id: "tables", label: "Tables", about: "Table cells that end in different ways.", icon: "table2" },
  { id: "captions", label: "Table and figure titles", about: "Missing, misnumbered or mismatched captions, and pictures without alt text.", icon: "image" },
  { id: "formatting", label: "Formatting", about: "Words italicised in some places only, highlights, missing subscripts.", icon: "italic" },
  { id: "draft", label: "Left in the text", about: "Placeholders and notes such as TODO, TBC and [insert].", icon: "noteEdit" },
  { id: "spaces", label: "Spaces", about: "Double spaces and spaces before punctuation.", icon: "spacebar" },
];


const PART_NAMES: Record<PartKind, [string, IconName]> = {
  header: ["Header", "header"],
  footer: ["Footer", "footer"],
  footnote: ["Footnote", "note"],
  endnote: ["Endnote", "note"],
  comment: ["Comment", "comment"],
  textbox: ["Text box", "textbox"],
};

/** "Footnote 3", or plain "Header" for the first header, as most documents have only one. */
export function partName(part: { kind: PartKind; n: number }) {
  const [name, icon] = PART_NAMES[part.kind];
  const plain = (part.kind === "header" || part.kind === "footer") && part.n === 1;
  return { label: plain ? name : `${name} ${part.n}`, icon };
}
