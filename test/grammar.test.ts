import { Dialect, LocalLinter } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";
import { beforeAll, describe, expect, it } from "vitest";
import { checkGrammar, dialectOf, type Para } from "../src/engine";

let linter: LocalLinter;
beforeAll(async () => {
  linter = new LocalLinter({ binary: binaryInlined, dialect: Dialect.British });
  await linter.setup();
}, 60_000);

const paras = (...texts: string[]): Para[] => texts.map((text) => ({ text }));
const grammar = (list: Para[], keepQuotes = true) => checkGrammar(list, linter, { keepQuotes });

describe("grammar", () => {
  it("offers only the likeliest split for two words run together", async () => {
    const [issue] = await grammar(paras("We met in a Tesco carpark that evening."));
    expect(issue.title).toBe("carpark → car park");
    expect(issue.options).toHaveLength(1);
  });

  it("leaves 'A&E' and 'ss.' before a number alone", async () => {
    expect(await grammar(paras("We sat in A&E for hours.", "See Harassment Act 1997, ss.1 and 2."))).toEqual([]);
  });

  it("accepts 'told to me' and 'I am unsure', which Harper wrongly flags", async () => {
    expect(await grammar(paras("Report what was told to me.", "I am unsure what he said."))).toEqual([]);
  });

  it("accepts 'their' before a capitalised policy name", async () => {
    expect(await grammar(paras("They would not attend due to their Right Care, Right Person policy."))).toEqual([]);
  });

  it("doesn't say 'overheard' clashes with its pronoun, but still catches a real clash", async () => {
    expect(await grammar(paras("She overheard me telling the officer."))).toEqual([]);
    expect((await grammar(paras("She go home."))).map((i) => i.title)).toEqual(["go → goes"]);
  });

  it("leaves out suggestions for a more vivid word unless asked for", async () => {
    const list = paras("My house remained very cold.");
    expect(await checkGrammar(list, linter, {})).toEqual([]);
    expect((await checkGrammar(list, linter, { stronger: true })).length).toBeGreaterThan(0);
  });

  it("groups the same mistake and fixes every place it appears", async () => {
    const issues = await grammar(paras("She could of left.", "We could of stayed."));
    const issue = issues.find((i) => i.title === "could of → could have");
    expect(issue?.check).toBe("grammar");
    expect(issue?.occurrences.map((o) => o.para)).toEqual([0, 1]);
    expect(issue?.options[0].replacements.map((r) => r.with)).toEqual(["could have", "could have"]);
  });

  it("points at the right words after an emoji in an earlier paragraph", async () => {
    const [issue] = await grammar(paras("Done 😀 today.", "He could of gone."));
    expect(issue.occurrences[0]).toMatchObject({ para: 1, start: 3, end: 11, text: "could of" });
  });

  it("leaves what someone said as written, unless quotations are checked too", async () => {
    const said = paras("He wrote “we could of won” in the letter.");
    expect(await grammar(said)).toEqual([]);
    expect((await grammar(said, false)).map((i) => i.title)).toContain("could of → could have");
  });

  it("leaves misspellings and repeated words to the other checks", async () => {
    expect(await grammar(paras("I recieved the the letter."))).toEqual([]);
  });

  it("skips headers, footers and comments", async () => {
    const list: Para[] = [
      { text: "They could of known.", part: { kind: "header", n: 1 } },
      { text: "They could of known.", part: { kind: "comment", n: 1 } },
    ];
    expect(await grammar(list)).toEqual([]);
  });

  it("gives an issue the same key on every check, so ignoring it lasts", async () => {
    const [a] = await grammar(paras("An user signed in."));
    const [b] = await grammar(paras("Later, an user signed in."));
    expect(a.key).toBe(b.key);
  });
});

describe("dialect", () => {
  it("holds a document to American English when it spells that way, and British otherwise", () => {
    expect(dialectOf(paras("We organize and analyze the color data."))).toBe("american");
    expect(dialectOf(paras("Short note."))).toBe("british");
  });
});
