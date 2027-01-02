import { describe, expect, it } from "vitest";
import { check, listAbbreviations, type CheckId, type Issue, type Para, type Rule } from "../src/engine";
import { DemoHost } from "../src/host/demo";

const run = (only: CheckId, texts: string[], rules: Rule[] = []) =>
  check(texts.map((text) => ({ text })), {
    enabled: { hyphenation: false, capitalisation: false, abbreviations: false, tense: false, rules: false, [only]: true },
    rules,
  });
const titles = (issues: Issue[]) => issues.map((i) => i.title);
async function fixed(texts: string[], issue: Issue, label: string) {
  const host = new DemoHost(texts.map((text) => ({ text })));
  await host.replace(issue.options.find((o) => o.label === label)!.replacements);
  return (await host.read()).map((p) => p.text);
}

describe("hyphenation", () => {
  it("groups forms and keeps plurals and capitals when fixing", async () => {
    const t = ["Send an email. E-mails are fine, but e-mail me first. EMAIL"];
    const [issue] = run("hyphenation", t);
    expect(issue.maybe).toBe(false);
    expect(await fixed(t, issue, "email")).toEqual(["Send an email. Emails are fine, but email me first. EMAIL"]);
    expect(await fixed(t, issue, "e-mail")).toEqual(["Send an e-mail. E-mails are fine, but e-mail me first. E-MAIL"]);
  });
  it("finds web site / website without a hyphenated form", () => {
    const issues = run("hyphenation", ["The web site is new. Our website is old."]);
    expect(issues).toHaveLength(1);
    expect(issues[0].maybe).toBe(false);
  });
  it("marks open against hyphenated as a maybe", () => {
    const [i] = run("hyphenation", ["A well-known fact is well known."]);
    expect(i.maybe).toBe(true);
  });
  it("leaves different words, ranges, dates and addresses alone", () => {
    expect(run("hyphenation", [
      "Some time ago, sometimes, every day in everyday life. To-do lists: what to do.",
      "Pages 10-20 on 2026-12-26, code 1020. Visit https://e-mail.com or me@e-mail.com by email.",
    ])).toEqual([]);
  });
});

describe("phrasal verbs and their nouns", () => {
  it("leaves break up (verb) and break-up (noun) alone", () => {
    expect(run("hyphenation", ["I will break up with him. The break-up was hard."])).toEqual([]);
  });
});

describe("tense", () => {
  const past = "I told him I was upset. He said he understood. She felt sorry. They left early. ";
  it("flags a present-tense sentence in a past-tense paragraph", () => {
    const [i] = run("tense", [past + "He says it is rude."]);
    expect(i.title).toBe("Mostly past tense, but a sentence is present");
    expect(i.occurrences.map((o) => o.text)).toEqual(["says"]);
  });
  it("flags a present-tense verb the list did not name, such as modify", () => {
    const [i] = run("tense", [past + "At this point, I modify the set boundary."]);
    expect(i.occurrences.map((o) => o.text)).toEqual(["modify"]);
  });
  it("leaves a first-person opinion alone in a past-tense paragraph", () => {
    expect(run("tense", [past + "I do not feel as though this was aimed at me."])).toEqual([]);
    expect(run("tense", [past + "I don’t think it matters."])).toEqual([]);
  });
  it("flags a past-tense sentence in a present-tense paragraph", () => {
    const [i] = run("tense", ["I think he is wrong. She says it is fine. They want it done. He told me no."]);
    expect(i.title).toBe("Mostly present tense, but a sentence is past");
  });
  it("leaves quoted speech, modals and 'now' alone", () => {
    expect(run("tense", [past + '"I feel sorry," she said. I would feel better. Now I feel fine.'])).toEqual([]);
  });
  it("leaves a consistent paragraph and short ones alone", () => {
    expect(run("tense", [past])).toEqual([]);
    expect(run("tense", ["I told him. I feel sad."])).toEqual([]);
  });
  it("does not read passives or adjectives as past tense", () => {
    expect(run("tense", ["I am tired. He is worried. She says it is finished. They want it done."])).toEqual([]);
  });
});

describe("capitalisation", () => {
  it("finds words that change mid-sentence", async () => {
    const t = ["The Government said so.", "Then the government agreed, and the government acted."];
    const [issue] = run("capitalisation", t);
    expect(issue.options[0].label).toBe("government");
    expect((await fixed(t, issue, "government"))[0]).toBe("The government said so.");
  });
  it("treats neighbouring capitals as one phrase", () => {
    expect(run("capitalisation", ["She joined Force Contact, and the force grew."])).toEqual([]);
    expect(run("capitalisation", ["Ask the Branch Manager. Each branch manager knows."])).toHaveLength(1);
  });
  it("ignores sentence starts, numbered labels and months", () => {
    expect(run("capitalisation", [
      "Results matter. The results are in. See Section 3 of this section. It may rain in May.",
      "Branch manager roles vary. A branch manager leads.",
    ])).toEqual([]);
  });
});

describe("abbreviations", () => {
  it("accepts a normal definition", () => {
    expect(run("abbreviations", ["Force Contact, Crime & Operations (FCCO) is busy. The FCCO grew in the UK."])).toEqual([]);
    expect(run("abbreviations", ["Write Hypertext Markup Language (HTML). I like HTML."])).toEqual([]);
    expect(run("abbreviations", ["The KPI (Key Performance Indicator) rose. Every KPI did."])).toEqual([]);
  });
  it("reports each kind of problem", () => {
    expect(run("abbreviations", ["The KPI rose."])).toEqual([]);
    expect(titles(run("abbreviations", ["The KPI rose. A Key Performance Indicator (KPI) helps. KPI."]))).toEqual(["KPI is used before it is defined"]);
    expect(titles(run("abbreviations", ["A Key Performance Indicator (KPI) helps."]))).toEqual(["KPI is defined but not used again"]);
    expect(titles(run("abbreviations", ["A Key Performance Indicator (KPI). A Key Performance Indicator (KPI). KPI."]))).toEqual(["KPI is defined twice"]);
    expect(titles(run("abbreviations", ["Local Area Team (LAT). Large Asset Tracker (LAT). LAT."]))).toEqual(["LAT is defined in different ways"]);
  });
  it("offers to shorten a full name used later", async () => {
    const t = ["A Key Performance Indicator (KPI) helps. The KPI rose. That Key Performance Indicator fell."];
    const [issue] = run("abbreviations", t);
    expect((await fixed(t, issue, "KPI"))[0]).toBe("A Key Performance Indicator (KPI) helps. The KPI rose. That KPI fell.");
  });
});

describe("rules", () => {
  it("keeps capitals and only matches whole words", async () => {
    const t = ["In order to win, reorder in order to go. Border to border."];
    const [issue] = run("rules", t, [{ find: "in order to", replace: "to" }]);
    expect((await fixed(t, issue, "to"))[0]).toBe("To win, reorder to go. Border to border.");
  });
  it("leaves text that already follows the rule", () => {
    const [issue] = run("rules", ["Staff members met staff."], [{ find: "staff", replace: "staff members" }]);
    expect(issue.occurrences.map((o) => o.start)).toEqual([18]);
  });
  it("flags without fixing when there is no preferred text", () => {
    expect(run("rules", ["It is C++ (clearly)."], [{ find: "clearly", replace: "" }])[0].options).toEqual([]);
  });
});

it("copes with a long document quickly", () => {
  const texts = Array.from({ length: 4000 }, (_, i) => `The Council sent e-mail ${i} to a Branch Manager, then an email to the council about well-known issues in the LST report.`);
  const start = performance.now();
  const issues = (["hyphenation", "capitalisation", "abbreviations"] as const).flatMap((c) => run(c, texts));
  expect(issues.length).toBeGreaterThan(1);
  expect(performance.now() - start).toBeLessThan(5000);
});

describe("dashes and compounds", () => {
  it("flags a pair written with an en dash and a hyphen", () => {
    const issues = run("dashes", ["The cost–benefit case. A cost-benefit table."]);
    expect(issues).toHaveLength(1);
    expect(issues[0].occurrences.map((o) => o.text)).toEqual(["cost–benefit", "cost-benefit"]);
  });
  it("flags numbers written with and without a hyphen", () => {
    expect(titles(run("dashes", ["sixty-six people and thirty four cats"]))).toHaveLength(1);
  });
  it("leaves consistent compounds alone", () => {
    expect(run("dashes", ["sixty-six and seventy-one"])).toEqual([]);
  });
});

describe("spelling", () => {
  it("flags British and American spellings together and can unify them", async () => {
    const t = ["The colour of the color wheel."];
    const [issue] = run("spelling", t);
    expect(issue.title).toBe("colour / color");
    expect(await fixed(t, issue, "colour")).toEqual(["The colour of the colour wheel."]);
  });
  it("flags -ise and -ize endings used together", () => {
    expect(titles(run("spelling", ["We organise it. They realize it."]))).toContain("-ise / -ize endings");
  });
  it("does not treat words that must end in -ise as a spelling choice", () => {
    expect(run("spelling", ["Advise them to realize the risk."])).toEqual([]);
  });
  it("flags accented and plain forms", () => {
    expect(titles(run("spelling", ["The café and the cafe."]))).toEqual(["café / cafe"]);
  });
  it("flags numbers written as words and as digits and can convert them", async () => {
    const t = ["We saw three birds and 5 cats."];
    const [issue] = run("spelling", t);
    expect(await fixed(t, issue, "Digits (3)")).toEqual(["We saw 3 birds and 5 cats."]);
  });
  it("corrects a common typo, keeping the capital", async () => {
    const t = ["Teh plan, and teh fix."];
    expect(await fixed(t, run("spelling", t)[0], "the")).toEqual(["The plan, and the fix."]);
  });
});

describe("style and spaces", () => {
  it("flags decades written two ways", () => {
    expect(titles(run("style", ["The 1990s and the 1980’s."]))).toEqual(["Decades are written in different ways"]);
  });
  it("flags thousand separators used inconsistently, but not years", () => {
    expect(run("style", ["In 2019 we sold 12,000 and 15000."]).map((i) => i.key)).toEqual(["style:thousands"]);
    expect(run("style", ["In 2019 we sold 12,000."])).toEqual([]);
  });
  it("offers a non-breaking space between a number and its unit", () => {
    expect(run("style", ["It weighs 5 kg."])[0].key).toBe("style:nbsp");
  });
  it("removes extra spaces", async () => {
    const t = ["Two  spaces here ."];
    const issues = run("spaces", t);
    expect(issues.map((i) => i.key)).toEqual(["spaces:double", "spaces:before"]);
    expect(await fixed(t, issues[0], "Use one space")).toEqual(["Two spaces here ."]);
  });
});

describe("punctuation", () => {
  const serial = (texts: string[], oxford?: "always" | "never") =>
    check(texts.map((text) => ({ text })), { enabled: { punctuation: true }, rules: [], oxford });
  it("flags a mixture of serial comma styles", () => {
    expect(serial(["Red, green, and blue. Cats, dogs and mice."]).map((i) => i.key)).toEqual(["punctuation:serial"]);
  });
  it("leaves a document that is consistent alone", () => {
    expect(serial(["Red, green and blue. Cats, dogs or mice."])).toEqual([]);
  });
  it("applies the chosen preference even when the document is consistent", async () => {
    const t = ["Red, green and blue."];
    const [issue] = serial(t, "always");
    const host = new DemoHost(t.map((text) => ({ text })));
    await host.replace(issue.options[0].replacements);
    expect((await host.read())[0].text).toBe("Red, green, and blue.");
  });
  it("flags a bracket that is never closed", () => {
    expect(serial(["Open (here and close (there)."]).map((i) => i.occurrences[0].text)).toEqual(["("]);
  });
});

describe("left in the text", () => {
  it("finds notes to self and placeholders", () => {
    expect(titles(run("draft", ["TODO: check this. Insert chart here."]))).toHaveLength(2);
  });
});

describe("abbreviation forms", () => {
  it("flags an abbreviation in capitals and in title case", () => {
    expect(titles(run("abbreviations", ["NASA said so. Nasa agreed."]))).toContain("NASA / Nasa");
  });
});

describe("wildcard rules", () => {
  it("matches any run of letters for *", () => {
    const [issue] = run("rules", ["The program and the programme."], [{ find: "program*", replace: "programme", wildcard: true }]);
    expect(issue.occurrences.map((o) => o.text)).toEqual(["program"]);
  });
});

const structured = (only: CheckId, paras: Para[]) =>
  check(paras, { enabled: { [only]: true }, rules: [] });

describe("headings", () => {
  it("flags headings at one level that mix Title Case and Sentence case, and fixes them", async () => {
    const paras: Para[] = [
      { text: "Annual Staff Report", heading: true, level: 1 },
      { text: "Our Staff Plans", heading: true, level: 1 },
      { text: "Our staff plans for next year", heading: true, level: 1 },
    ];
    const [issue] = structured("headings", paras);
    expect(issue.title).toBe("Heading 1 uses different capitalisation");
    const host = new DemoHost(paras);
    await host.replace(issue.options.find((o) => o.label === "Title Case")!.replacements);
    expect((await host.read())[2].text).toBe("Our Staff Plans for Next Year");
  });
  it("leaves different levels alone", () => {
    expect(structured("headings", [
      { text: "Annual Staff Report", heading: true, level: 1 },
      { text: "Staff numbers by year", heading: true, level: 2 },
    ])).toEqual([]);
  });
});

describe("lists", () => {
  const item = (text: string): Para => ({ text, list: { numbered: false, level: 0 } });
  it("flags items that end differently and makes them match", async () => {
    const paras = [item("Apples;"), item("Pears"), item("Plums."), { text: "After." }];
    const [issue] = structured("lists", paras);
    const host = new DemoHost(paras);
    await host.replace(issue.options[0].replacements);
    expect((await host.read()).map((p) => p.text)).toEqual(["Apples;", "Pears;", "Plums.", "After."]);
  });
  it("flags a list whose items start with different cases", () => {
    const issues = structured("lists", [item("Apples"), item("pears"), item("Plums")]);
    expect(issues.map((i) => i.key.split(":")[1])).toEqual(["capitals"]);
  });
  it("leaves a tidy list alone", () => {
    expect(structured("lists", [item("apples;"), item("pears;"), item("plums.")])).toEqual([]);
  });
});

describe("tables", () => {
  const cell = (text: string, table: number, row: number, col: number): Para => ({ text, cell: { table, row, col } });
  it("flags cells with and without a full stop in one table", () => {
    const issues = structured("tables", [cell("Item", 0, 0, 0), cell("Red apples.", 0, 1, 0), cell("Green pears.", 0, 2, 0), cell("Plums", 0, 3, 0)]);
    expect(issues.map((i) => i.key)).toEqual(["tables:punctuation:0"]);
  });
  it("flags table headings in different case styles", () => {
    const issues = structured("tables", [
      cell("Total Cost", 0, 0, 0), cell("Total cost", 0, 0, 1), cell("1", 0, 1, 0), cell("2", 0, 1, 1),
    ]);
    expect(issues.map((i) => i.key)).toEqual(["tables:headings"]);
  });
});

describe("table and figure titles", () => {
  it("flags captions that are out of order", () => {
    const issues = structured("captions", [{ text: "Table 1: Costs" }, { text: "Table 3: Totals" }]);
    expect(issues.map((i) => i.key)).toEqual(["captions:order:table"]);
  });
  it("flags different punctuation after the number and unifies it", async () => {
    const paras = [{ text: "Figure 1: Map" }, { text: "Figure 2: Chart" }, { text: "Figure 3. Plan" }];
    const [issue] = structured("captions", paras);
    const host = new DemoHost(paras);
    await host.replace(issue.options[0].replacements);
    expect((await host.read())[2].text).toBe("Figure 3: Plan");
  });
  it("flags a table with no caption", () => {
    const cell = (text: string, row: number): Para => ({ text, cell: { table: 0, row, col: 0 } });
    const issues = structured("captions", [{ text: "Some text." }, cell("Head", 0), cell("Value", 1), { text: "More text." }]);
    expect(issues.map((i) => i.key)).toEqual(["captions:missing:table"]);
  });
  it("asks for alt text on a picture but not for a caption", () => {
    const paras: Para[] = [{ text: "Intro." }, { text: "A picture follows.", pictures: 1, noAlt: 1 }, { text: "Outro." }, { text: "Another.", pictures: 1 }];
    const issues = structured("captions", paras);
    expect(issues.map((i) => i.key)).toEqual(["captions:alt"]);
    expect(issues[0].occurrences).toHaveLength(1);
  });
  it("accepts a table that has a caption above it", () => {
    const issues = structured("captions", [{ text: "Table 1: Costs" }, { text: "Head", cell: { table: 0, row: 0, col: 0 } }]);
    expect(issues).toEqual([]);
  });
});

describe("spaces", () => {
  it("leaves tabs alone, as in a footer laid out with tab stops", () => {
    expect(structured("spaces", [{ text: "Confidential\t\tPage 1 of 2", part: { kind: "footer", n: 1 } }])).toEqual([]);
  });
  it("flags two spaces between words", () => {
    expect(structured("spaces", [{ text: "One  two." }]).map((i) => i.key)).toEqual(["spaces:double"]);
  });
});

describe("formatting", () => {
  it("flags highlighted text", () => {
    const issues = structured("formatting", [{ text: "Check this later.", runs: [{ start: 6, end: 10, italic: false, sub: false, sup: false, highlight: true }] }]);
    expect(issues[0].occurrences[0].text).toBe("this");
  });
  it("flags a phrase that is italic in one place and plain in another", () => {
    const issues = structured("formatting", [
      { text: "Smith et al. found it.", runs: [{ start: 6, end: 11, italic: true, sub: false, sup: false, highlight: false }] },
      { text: "Jones et al. agreed." },
    ]);
    expect(issues.map((i) => i.key)).toEqual(["formatting:italic:et al"]);
  });
  it("offers subscript and superscript characters for formulae and units", async () => {
    const paras = [{ text: "CO2 in an area of 5 m2." }];
    const [issue] = structured("formatting", paras);
    const host = new DemoHost(paras);
    await host.replace(issue.options[0].replacements);
    expect((await host.read())[0].text).toBe("CO₂ in an area of 5 m².");
  });
  it("accepts digits that are already subscript", () => {
    const runs = [{ start: 2, end: 3, italic: false, sub: true, sup: false, highlight: false }];
    expect(structured("formatting", [{ text: "CO2 is a gas.", runs }])).toEqual([]);
  });
});

describe("similar words", () => {
  it("flags near misses of a preferred name", () => {
    const [issue] = run("rules", ["Hampshire Country Council agreed. Hampshire County Council met."], [
      { find: "hcc", replace: "Hampshire County Council", similar: true },
    ]);
    expect(issue.occurrences.map((o) => o.text)).toEqual(["Hampshire Country Council"]);
  });
});

describe("abbreviation table", () => {
  it("lists each abbreviation that is spelled out", () => {
    expect(listAbbreviations([{ text: "The Key Performance Indicator (KPI) rose. KPI." }])).toEqual([{ abbr: "KPI", long: "Key Performance Indicator" }]);
  });
});

describe("quotations", () => {
  it("leaves contractions inside quotation marks as the speaker said them", () => {
    const t = ["She said, “I don’t know.” We do not agree, and we do not accept it."];
    expect(run("contractions", t)).toEqual([]);
  });
  it("leaves quoted spellings alone and doesn't count them towards the document's form", () => {
    const t = ["He wrote: ‘We’ve organized everything.’ The council organised it.", "The authors’ view was that the e-mail was fine."];
    expect(titles(run("spelling", t)).join()).not.toMatch(/organi[sz]e/);
  });
  it("still finds the same word outside a quotation, and points at the right one in Word", () => {
    const t = ["They said “send an e-mail” so I sent an e-mail. Emails are quicker."];
    const [issue] = run("hyphenation", t);
    expect(issue.occurrences.map((o) => [o.text, o.nth])).toEqual([["e-mail", 1], ["Emails", 0]]);
  });
  it("treats a paragraph in the Quote style as quoted throughout", () => {
    const issues = check([{ text: "Send an e-mail.", quote: true }, { text: "Send an email." }], { enabled: { hyphenation: true }, rules: [] });
    expect(issues).toEqual([]);
  });
  it("checks quotations too when that setting is off", () => {
    const t = ["They said “send an e-mail” so I sent an email."];
    expect(check(t.map((text) => ({ text })), { enabled: { hyphenation: true }, rules: [], keepQuotes: false })).toHaveLength(1);
  });
});

describe("number references", () => {
  it("doesn't count section and subsection numbers as numbers to spell out", () => {
    const t = ["Under s.1(4) and ss.1 and 2 of the Act, and section 3, three people applied."];
    expect(run("spelling", t)).toEqual([]);
  });
  it("doesn't count an incident or exhibit number as a number to spell out", () => {
    const t = ["Two officers attended (Appendix A, incident 2) and three left (Exhibit 3, case 4)."];
    expect(run("spelling", t)).toEqual([]);
  });
});

describe("date and time joins", () => {
  const t = ["Seen on 21/03/2025, 17:47.", "Seen on 25/03/2025, 20:05.", "Seen on 27/07/2025 @ 08:59.", "Meeting on 1.2.2025 at noon."];
  it("flags a date and time joined differently from the rest", async () => {
    const [issue] = run("dates", t);
    expect(issue.title).toBe("Dates and times joined in different ways");
    expect(issue.occurrences).toHaveLength(3);
    expect(await fixed(t, issue, "Comma")).toEqual(["Seen on 21/03/2025, 17:47.", "Seen on 25/03/2025, 20:05.", "Seen on 27/07/2025, 08:59.", "Meeting on 1.2.2025 at noon."]);
  });
  it("leaves dates and times joined the same way alone", () => {
    expect(run("dates", ["On 21/03/2025, 17:47 and 25/03/2025, 20:05."])).toEqual([]);
  });
});

describe("commas", () => {
  it("adds the comma after an opening word or phrase", async () => {
    const t = ["However the panel met. For example the chair spoke; however it ended."];
    const [issue] = run("commas", t);
    expect(issue.occurrences.map((o) => o.text)).toEqual(["However", "For example", "however"]);
    expect(await fixed(t, issue, "Add the commas")).toEqual(["However, the panel met. For example, the chair spoke; however, it ended."]);
  });
  it("leaves phrases that need no comma, and openers that already have one", () => {
    const t = ["However, it ended. Instead of waiting we left. In addition to this we met. However you look at it we won."];
    expect(run("commas", t)).toEqual([]);
  });
});

describe("headers, footers, notes and comments", () => {
  it("holds a footnote to the document's wording", () => {
    const issues = check([{ text: "Send an email." }, { text: "Send an email." }, { text: "Or an e-mail.", part: { kind: "footnote", n: 1 } }], { enabled: { hyphenation: true }, rules: [] });
    expect(issues[0].occurrences.map((o) => o.para)).toEqual([0, 1, 2]);
  });
  it("leaves comments out of layout checks like doubled spaces", () => {
    const issues = check([{ text: "Fine." }, { text: "Check  this", part: { kind: "comment", n: 1 } }], { enabled: { spaces: true }, rules: [] });
    expect(issues).toEqual([]);
  });
});

describe("number style", () => {
  const spelt = (t: string[]) => run("spelling", t);
  it("turns a digit range into words with “to”, not a dash", async () => {
    const t = ["It took 2–8 minutes, then two to three days, and five more."];
    const [issue] = spelt(t);
    expect(await fixed(t, issue, "Words (three)")).toEqual(["It took two to eight minutes, then two to three days, and five more."]);
    expect(await fixed(t, issue, "Digits (3)")).toEqual(["It took 2–8 minutes, then 2–3 days, and 5 more."]);
  });
  it("leaves footers and “Page 1 of 2” alone", () => {
    const t = [{ text: "We saw three birds and 5 cats." }, { text: "Confidential Page 1 of 2", part: { kind: "footer" as const, n: 1 } }, { text: "See page 1 of 2." }];
    const issues = check(t, { enabled: { spelling: true }, rules: [] });
    expect(issues.flatMap((i) => i.occurrences.map((o) => o.para)).every((p) => p === 0)).toBe(true);
  });
  it("leaves a range alone when it runs past twenty", () => {
    expect(spelt(["Allow 5–50 minutes, or three days."])).toEqual([]);
  });
  it("writes a number up to ten that starts a sentence as a word, and leaves larger ones as figures", async () => {
    const t = ["3 officers attended. 15 more came later. 145 calls were received."];
    const issue = spelt(t).find((i) => i.key === "numbers:start")!;
    expect(issue.occurrences.map((o) => o.text)).toEqual(["3"]);
    expect(await fixed(t, issue, "Write as words")).toEqual(["Three officers attended. 15 more came later. 145 calls were received."]);
  });
  it("leaves numbers in words when figures are switched off", () => {
    const issues = check([{ text: "Fifteen came." }], { enabled: { spelling: true }, rules: [], figures: false });
    expect(issues).toEqual([]);
  });
  it("writes numbers above ten as figures", async () => {
    const t = ["Fifteen came, from ten to twenty were expected and twenty-one stayed. Nine left. One hundred and twenty watched fifteen 30-minute talks."];
    const issue = spelt(t).find((i) => i.key === "numbers:over-ten")!;
    expect(await fixed(t, issue, "Write as figures")).toEqual(["15 came, from 10 to 20 were expected and 21 stayed. Nine left. One hundred and twenty watched fifteen 30-minute talks."]);
  });
  it("writes the first of two adjacent numbers as a word", async () => {
    const t = ["We ran 12 30-minute sessions."];
    const issue = spelt(t).find((i) => i.key === "numbers:adjacent")!;
    expect(await fixed(t, issue, "Write the first as a word")).toEqual(["We ran twelve 30-minute sessions."]);
  });
  it("writes rough figures as words", async () => {
    const t = ["We took 100s of calls and had a 1,000 reasons."];
    const issue = spelt(t).find((i) => i.key === "numbers:rough")!;
    expect(await fixed(t, issue, "Write as words")).toEqual(["We took hundreds of calls and had a thousand reasons."]);
  });
  it("mixes figures and words for large round numbers", async () => {
    const t = ["It cost £2,000,000,000, helped 3,000,000 people, and three million more; 1,234,567 stays."];
    const issue = spelt(t).find((i) => i.key === "numbers:round")!;
    expect(issue.occurrences).toHaveLength(3);
    expect(await fixed(t, issue, "Figure and word (3 million)")).toEqual(["It cost £2 billion, helped 3 million people, and 3 million more; 1,234,567 stays."]);
  });
});

describe("months", () => {
  it("flags a month written in full and abbreviated, and converts either way", async () => {
    const t = ["Started Oct 2024, reviewed on 5 October 2025, may change."];
    const [issue] = run("style", t);
    expect(issue.key).toBe("style:months");
    expect(await fixed(t, issue, "Full (October)")).toEqual(["Started October 2024, reviewed on 5 October 2025, may change."]);
    expect(await fixed(t, issue, "Abbreviated (Oct)")).toEqual(["Started Oct 2024, reviewed on 5 Oct 2025, may change."]);
  });
  it("leaves a month alone when it is written one way", () => {
    expect(run("style", ["Oct 2024 and 5 Nov 2024."])).toEqual([]);
  });
});

describe("headers and footers", () => {
  const footer = (text: string) => ({ text, part: { kind: "footer" as const, n: 1 } });
  const all = { enabled: { hyphenation: true, spelling: true, tense: true, dashes: true, capitalisation: true, spaces: true } as Record<string, boolean>, rules: [] };
  it("still holds a footer to the body's spelling", () => {
    const issues = check([{ text: "Send an email." }, { text: "Send an email today." }, footer("Our e-mail policy")], all);
    expect(issues[0].occurrences.map((o) => o.para)).toEqual([0, 1, 2]);
  });
  it("leaves wording style and layout checks out of footers", () => {
    const issues = check([{ text: "Plain body text here." }, footer("Draft – Confidential  Page 1 of 2"), footer("we saw three birds and 5 cats")], all);
    expect(issues).toEqual([]);
  });
});

describe("quote marks", () => {
  it("flags straight marks among curly ones and fixes them in the right direction", async () => {
    const t = ["He said 'no' and it’s someone's call, ‘yes’."];
    const issue = run("punctuation", t).find((i) => i.key === "punctuation:quote-marks")!;
    expect(await fixed(t, issue, "Curly (“ ” ‘ ’)")).toEqual(["He said ‘no’ and it’s someone’s call, ‘yes’."]);
    expect(await fixed(t, issue, "Straight (\" ')")).toEqual(["He said 'no' and it's someone's call, 'yes'."]);
  });
  it("flags a quotation that opens straight and closes curly", () => {
    expect(run("punctuation", ["'I would not care’ she said."]).map((i) => i.key)).toContain("punctuation:quote-marks");
  });
  it("leaves a document that uses one kind alone, and inch marks", () => {
    expect(run("punctuation", ["It's \"fine\" and he's 5'10\"."]).filter((i) => i.key === "punctuation:quote-marks")).toEqual([]);
    expect(run("punctuation", ["It’s ‘fine’ and he is 5'10\"."]).filter((i) => i.key === "punctuation:quote-marks")).toEqual([]);
  });
  it("flags a single quote that is never closed but not an apostrophe", () => {
    const issues = run("punctuation", ["‘I cannot calm down, ‘I’m begging you."]);
    expect(issues.find((i) => i.key === "punctuation:brackets")?.occurrences.map((o) => o.start)).toEqual([21]);
    expect(issues.some((i) => i.key === "punctuation:missing-close-quote")).toBe(true);
    expect(run("punctuation", ["‘Fine’, said the authors’ editor, who’d left ‘tis behind."]).filter((i) => i.key === "punctuation:brackets")).toEqual([]);
  });
});

describe("one spelling variety", () => {
  it("flags a lone American spelling in a British document and fixes it", async () => {
    const t = ["We apologise. We realised, organised and recognised it.", "The license is valid."];
    const issue = run("spelling", t).find((i) => i.key === "spelling:lone:licence")!;
    expect(issue.maybe).toBe(true);
    expect(await fixed(t, issue, "licence")).toEqual([t[0], "The licence is valid."]);
  });
  it("flags a lone British spelling in an American document", () => {
    const t = ["We apologize. We realized and organized it.", "The colour is red."];
    expect(run("spelling", t).map((i) => i.title)).toContain("colour → color");
  });
  it("says nothing when the variety is not clear or the word is shared", () => {
    expect(run("spelling", ["The license is valid and the color is red."]).filter((i) => i.key.startsWith("spelling:lone"))).toEqual([]);
    expect(run("spelling", ["We apologise, realised and organised. Write a program, then check it."]).filter((i) => i.key.startsWith("spelling:lone"))).toEqual([]);
  });
});

describe("number ranges", () => {
  it("offers an en dash or words for a hyphenated range", async () => {
    const t = ["It takes 20-45 minutes, from 3-5 days."];
    const [issue] = run("spelling", t).filter((i) => i.key === "numbers:hyphen-range");
    expect(await fixed(t, issue, "En dash (20–45)")).toEqual(["It takes 20–45 minutes, from 3-5 days."]);
    expect(await fixed(t, issue, "Words (20 to 45)")).toEqual(["It takes 20 to 45 minutes, from 3 to 5 days."]);
  });
  it("leaves scores, dates, phone numbers and en dashes", () => {
    const t = ["We won 3-2. Call 555-1234 or on 2024-06-05. Open 9-5. See 10–20. COVID-19."];
    expect(run("spelling", t).filter((i) => i.key === "numbers:hyphen-range")).toEqual([]);
  });
});

describe("the contractions check", () => {
  it("flags every contraction, however the document is written", async () => {
    const t = ["It’s late and there's no bus. I’ll walk, but don’t wait for Sam’s lift."];
    const [issue] = run("contractions", t);
    expect(issue.occurrences.map((o) => o.text)).toEqual(["It’s", "there's", "I’ll", "don’t"]);
    expect(await fixed(t, issue, "Write them out")).toEqual(["It is late and there is no bus. I will walk, but do not wait for Sam’s lift."]);
  });
  it("reads ’s and ’d from the next word", async () => {
    const t = ["He’s got a cat. She’s paying. We think he’d been there, and she’d cheated, but he’d leave."];
    const [issue] = run("contractions", t);
    expect(await fixed(t, issue, "Write them out")).toEqual(["He has got a cat. She is paying. We think he had been there, and she had cheated, but he would leave."]);
  });
  it("is the only check that reports contractions", () => {
    expect(run("spelling", ["We do not mind. We don’t care. They did not reply, did not call, cannot come and it’s late."])).toEqual([]);
  });
});

describe("formal words and wordy phrases", () => {
  it("writes informal words formally, keeping capitals and possessives", async () => {
    const t = ["Mum and dad took the kids. My mum’s car and the kids’ bags."];
    const host = new DemoHost(t.map((text) => ({ text })));
    await host.replace(run("formal", t).flatMap((i) => i.options[0].replacements));
    expect((await host.read())[0].text).toBe("Mother and father took the children. My mother’s car and the children’s bags.");
  });
  it("shortens wordy phrases, but not a literal look back", async () => {
    const t = ["Looking back, I saw a light at the end of the tunnel. She was looking back at the house."];
    const host = new DemoHost(t.map((text) => ({ text })));
    await host.replace(run("wordy", t).flatMap((i) => i.options[0].replacements));
    expect((await host.read())[0].text).toBe("In hindsight, I saw hope. She was looking back at the house.");
  });
  it("leaves quoted words as they were said", () => {
    expect(run("formal", ["He said, “Ask your mum.”"])).toEqual([]);
  });
});

describe("space before a closing quotation mark", () => {
  it("removes the space, and leaves an apostrophe alone", async () => {
    const t = ["He said ‘let go’, ‘I really cannot calm down, ’ and “wait ” then left. They’re done ’til noon ’."];
    const issue = run("spaces", t).find((i) => i.key === "spaces:before")!;
    expect(issue.occurrences).toHaveLength(3);
    expect(await fixed(t, issue, "Remove")).toEqual(["He said ‘let go’, ‘I really cannot calm down,’ and “wait” then left. They’re done ’til noon’."]);
  });
});

describe("repeated words", () => {
  it("flags a word written twice in a row and removes the second", async () => {
    const t = ["Red and and blue. The the end, and we won."];
    const issues = run("spelling", t).filter((i) => i.key.startsWith("spelling:repeat"));
    expect(issues.map((i) => i.title)).toEqual(["and and → and", "the the → the"]);
    expect(await fixed(t, issues[1], "the")).toEqual(["Red and and blue. The end, and we won."]);
  });
  it("leaves doublings that are grammatical", () => {
    expect(run("spelling", ["She had had enough. I know that that is odd."]).filter((i) => i.key.startsWith("spelling:repeat"))).toEqual([]);
  });
});

describe("quote placement", () => {
  const t = ["He said “yes,” then “no”. She wrote “maybe,” too."];
  it("moves the minority full stop or comma to match the rest", async () => {
    const [issue] = run("punctuation", t).filter((i) => i.key === "punctuation:quote-placement");
    expect(issue.occurrences).toHaveLength(3);
    expect(await fixed(t, issue, "Put them inside (“yes,”)")).toEqual(["He said “yes,” then “no.” She wrote “maybe,” too."]);
  });
  it("leaves a document that is consistent, and ellipses, alone", () => {
    const keys = (texts: string[]) => run("punctuation", texts).map((i) => i.key);
    expect(keys(["He said “yes,” then “no.” Done."])).not.toContain("punctuation:quote-placement");
    expect(keys(["“Wait…” she said “and”, “well...”."])).not.toContain("punctuation:quote-placement");
  });
  it("handles straight quotes", async () => {
    const s = ['He said "yes," then "no". She wrote "maybe," too.'];
    const [issue] = run("punctuation", s).filter((i) => i.key === "punctuation:quote-placement");
    expect(await fixed(s, issue, "Put them inside (“yes,”)")).toEqual(['He said "yes," then "no." She wrote "maybe," too.']);
  });
});

describe("closing quotation mark facing the wrong way", () => {
  it("turns a stray ‘ at the end of a quotation into ’ and closes the quotation", async () => {
    const t = ["She said ‘I’m so sorry’, ‘I really cannot calm down, ‘ and left."];
    const issues = run("punctuation", t);
    expect(issues.find((i) => i.key === "punctuation:brackets")).toBeUndefined();
    const issue = issues.find((i) => i.key === "punctuation:wrong-way-quote")!;
    expect(await fixed(t, issue, "Use ’ and remove the space")).toEqual(["She said ‘I’m so sorry’, ‘I really cannot calm down,’ and left."]);
  });
});

describe("closing quotation mark missing", () => {
  it("adds ’ before the comma when the next quotation opens while one is still open", async () => {
    const t = ["Real: ‘I’m so sorry’, ‘I really cannot calm down, ‘I’m begging you’, and ‘baby, are you there?’."];
    const issues = run("punctuation", t);
    const issue = issues.find((i) => i.key === "punctuation:missing-close-quote")!;
    expect(await fixed(t, issue, "Add ’ before it")).toEqual(["Real: ‘I’m so sorry’, ‘I really cannot calm down’, ‘I’m begging you’, and ‘baby, are you there?’."]);
    expect(issues.find((i) => i.key === "punctuation:brackets")).toBeUndefined();
  });
});

describe("while and whilst", () => {
  it("flags both being used as a word choice, not a British and American spelling", () => {
    const [issue] = run("spelling", ["We waited while it rained.", "Whilst we waited, it rained."]).filter((i) => i.key === "spelling:variant:whilst");
    expect(issue.maybe).toBe(true);
    expect(issue.note).not.toMatch(/American/);
  });
  it("leaves a document that only says whilst alone", () => {
    expect(run("spelling", ["Whilst we waited, it rained."]).map((i) => i.key)).not.toContain("spelling:variant:whilst");
  });
});
