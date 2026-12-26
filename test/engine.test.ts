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
