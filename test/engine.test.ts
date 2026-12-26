import { describe, expect, it } from "vitest";
import { check, type CheckId, type Issue, type Rule } from "../src/engine";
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
  it("flags a phrase used both in full and contracted", () => {
    expect(titles(run("spelling", ["We do not mind. We don’t care."]))).toEqual(["do not / don’t"]);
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
