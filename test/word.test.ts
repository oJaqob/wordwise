import { afterEach, describe, expect, it, vi } from "vitest";
import { StaleError } from "../src/host/types";
import { isContents, visibleText, WordHost } from "../src/host/word";

/**
 * A small imitation of the parts of Word that WordHost uses, including tracked deletions staying
 * findable. It checks our logic; it can't prove how Word itself behaves.
 */
type Run = { text: string; deleted?: boolean };
type Parts = { headers?: Run[][][]; footnotes?: Run[][][]; comments?: { content: string; resolved?: boolean; replies?: string[] }[] };
function fakeWord(paragraphs: Run[][], parts: Parts = {}) {
  const doc = { mode: "Off", selected: "", modes: [] as string[] };
  const live = (runs: Run[]) => runs.filter((r) => !r.deleted).map((r) => r.text).join("");
  const edits: { run: Run; i: number; length: number; value: string }[] = [];
  const collection = (paragraphs: Run[][]) => ({ load() {}, items: paragraphs.map((runs) => ({
    getRange: () => ({ select: () => (doc.selected = "paragraph") }),
    styleBuiltIn: "Normal",
    style: "Normal",
    isListItem: false,
    tableNestingLevel: 0,
    inlinePictures: { load() {}, items: [] as unknown[] },
    font: { load() {}, italic: false, subscript: false, superscript: false, highlightColor: null as string | null },
    getTextRanges: (): any => ({ load() {}, items: [] }),
    getOoxml: () => ({ value: "" }),
    getReviewedText: () => ({ value: live(runs) }),
    search(text: string) {
      if (text.length > 255) throw new Error("SearchStringInvalid");
      const found = runs.flatMap((run) => {
        const out: any[] = [];
        for (let i = run.text.indexOf(text); i !== -1; i = run.text.indexOf(text, i + text.length)) {
          const range = { text, run, i };
          out.push({
            ...range,
            getReviewedText: () => ({ value: run.deleted ? "" : text }),
            select: () => (doc.selected = `${text}@${i}`),
            expandTo: (end: { text: string; i: number }) => ({ select: () => (doc.selected = `${i}-${end.i + end.text.length}`) }),
            insertText: (value: string) => { edits.push({ run, i, length: text.length, value }); doc.modes.push(doc.mode); },
          });
        }
        return out;
      });
      return { load() {}, items: found };
    },
  })) });
  const body = collection(paragraphs);
  const items = body.items;
  // One section whose primary header holds each of `headers` in turn; other header types are empty.
  const headers = (parts.headers ?? []).map(collection);
  const empty = () => ({ paragraphs: collection([]) });
  const sections = { load() {}, items: [{ getHeader: (type: string) => (type === "Primary" && headers[0] ? { paragraphs: headers[0] } : empty()), getFooter: empty }] };
  const footnotes = { load() {}, items: (parts.footnotes ?? []).map((p) => ({ body: { paragraphs: collection(p) } })) };
  const comments = (parts.comments ?? []).map((c) => ({
    ...c,
    getRange: () => ({ select: () => (doc.selected = `comment:${c.content}`) }),
    replies: { load() {}, items: (c.replies ?? []).map((content) => ({ content })) },
  }));
  const context = {
    document: {
      body: { paragraphs: body, footnotes, endnotes: { load() {}, items: [] }, getComments: () => ({ load() {}, items: comments }) },
      sections,
      load() {},
      get changeTrackingMode() { return doc.mode; },
      set changeTrackingMode(m) { doc.mode = m; },
    },
    async sync() {
      for (const e of edits.splice(0).sort((a, b) => b.i - a.i)) e.run.text = e.run.text.slice(0, e.i) + e.value + e.run.text.slice(e.i + e.length);
    },
  };
  vi.stubGlobal("Word", { run: (job: any) => job(context) });
  vi.stubGlobal("Office", { context: { requirements: { isSetSupported: (set: string) => set === "WordApi" } } });
  return { doc, items, comments, text: () => paragraphs.map(live), part: (p: Run[][]) => p.map(live) };
}
afterEach(() => vi.unstubAllGlobals());
const at = (nth: number, text = "e-mail", para = 0) => ({ para, start: 0, end: 0, text, nth });

it("changes only the chosen match, tracked, then restores the tracking mode", async () => {
  const word = fakeWord([[{ text: "e-mail and e-mail and e-mail" }]]);
  const host = new WordHost();
  await host.read();
  await host.replace([{ at: at(1), with: "email" }], true);
  expect(word.text()).toEqual(["e-mail and email and e-mail"]);
  expect(word.doc.modes).toEqual(["TrackAll"]);
  expect(word.doc.mode).toBe("Off");
});
it("skips matches that are already deleted", async () => {
  const word = fakeWord([[{ text: "e-mail", deleted: true }, { text: "an e-mail" }]]);
  const host = new WordHost();
  expect((await host.read())[0].text).toBe("an e-mail");
  await host.replace([{ at: at(0), with: "email" }], true);
  expect(word.text()).toEqual(["an email"]);
});
it("changes nothing if the document was edited since the check", async () => {
  const runs = [{ text: "an e-mail" }];
  const word = fakeWord([runs]);
  const host = new WordHost();
  await host.read();
  runs[0].text = "one e-mail";
  await expect(host.replace([{ at: at(0), with: "email" }], true)).rejects.toThrow(StaleError);
  expect(word.text()).toEqual(["one e-mail"]);
});

describe("field codes", () => {
  it("keeps what a field shows and drops its instructions", () => {
    const raw = "See Section \u0013 REF _Ref1 \\r \\h \u00141.2\u0015 and \u0013 PAGEREF _Toc1 \\h \u0014 3\u0015.";
    expect(visibleText(raw)).toBe("See Section 1.2 and  3.");
  });
  it("drops a field that has no result", () => {
    expect(visibleText("a\u0013 TOC \\o \u0015b")).toBe("ab");
  });
});

it("reads where italic and highlighted words sit in a paragraph", async () => {
  const word = fakeWord([[{ text: "Smith et al. found a note" }]]);
  const para = word.items[0];
  para.font.italic = null as never;
  para.font.highlightColor = "" as never;
  const range = (text: string, italic: boolean, highlight: string | null) => ({
    text,
    font: { italic, subscript: false, superscript: false, highlightColor: highlight },
  });
  para.getTextRanges = () => ({
    load() {},
    items: [range("Smith", false, null), range("et", true, null), range("al.", true, null), range("found", false, null), range("a", false, null), range("note", false, ""), ],
  });
  const [read] = await new WordHost().read();
  expect(read.runs?.map((r) => [read.text.slice(r.start, r.end), r.italic, r.highlight])).toEqual([
    ["et al.", true, false],
    ["note", false, true],
  ]);
});

it("counts a figure as a picture but not a horizontal rule or bullet image", async () => {
  const word = fakeWord([[{ text: "" }], [{ text: "" }], [{ text: "" }]]);
  word.items[0].inlinePictures.items = [{ width: 300, height: 200 }];
  word.items[1].inlinePictures.items = [{ width: 450, height: 1.5 }];
  word.items[2].inlinePictures.items = [{ width: 8, height: 8 }];
  const read = await new WordHost().read();
  expect(read.map((p) => p.pictures)).toEqual([1, undefined, undefined]);
});

it("notes a figure that has no alt text", async () => {
  const word = fakeWord([[{ text: "" }], [{ text: "" }]]);
  word.items[0].inlinePictures.items = [{ width: 300, height: 200, altTextDescription: "" }];
  word.items[1].inlinePictures.items = [{ width: 300, height: 200, altTextDescription: "A bar chart" }];
  const read = await new WordHost().read();
  expect(read.map((p) => p.noAlt)).toEqual([1, undefined]);
});

it("does not ask for alt text on a picture marked decorative", async () => {
  const word = fakeWord([[{ text: "" }], [{ text: "" }]]);
  for (const item of word.items) item.inlinePictures.items = [{ width: 300, height: 200, altTextDescription: "" }];
  word.items[0].getOoxml = () => ({ value: '<wp:docPr id="1" name="Picture 1"><a:extLst><a:ext><a16:decorative xmlns:a16="http://schemas.microsoft.com/office/drawing/2017/decorative" val="1"/></a:ext></a:extLst></wp:docPr>' });
  const read = await new WordHost().read();
  expect(read.map((p) => p.noAlt)).toEqual([undefined, 1]);
});

it("selects a paragraph longer than Word's search limit", async () => {
  const long = `${"alpha ".repeat(60)}omega`;
  const word = fakeWord([[{ text: long }]]);
  const host = new WordHost();
  await host.read();
  await host.select({ para: 0, start: 0, end: long.length, text: long, nth: 0 });
  expect(word.doc.selected).toBe(`0-${long.length}`);
});

it("treats a subtitle as prose and drops angle brackets Word wraps round a title", async () => {
  const word = fakeWord([[{ text: "<The Cost of Staying>" }], [{ text: "<The relationship I need to escape>" }]]);
  word.items[0].styleBuiltIn = "Title";
  word.items[1].styleBuiltIn = "Subtitle";
  const [title, subtitle] = await new WordHost().read();
  expect([title.text, title.heading]).toEqual(["The Cost of Staying", true]);
  expect(subtitle.heading).toBe(false);
});

it("falls back to the paragraph when text can't be found exactly", async () => {
  const word = fakeWord([[{ text: "/" }]]);
  const host = new WordHost();
  await host.read();
  await host.select({ para: 0, start: 0, end: 1, text: "\u0001", nth: 0 });
  expect(word.doc.selected).toBe("paragraph");
});

describe("beyond the main text", () => {
  it("reads headers once, footnotes and open comments, each labelled with its part", async () => {
    fakeWord([[{ text: "Body e-mail." }]], {
      headers: [[[{ text: "Draft e-mail policy" }]]],
      footnotes: [[[{ text: "\u0002 See the email." }]]],
      comments: [{ content: "Use e-mail?", replies: ["Yes, e-mail."] }, { content: "Done", resolved: true }],
    });
    const read = await new WordHost().read();
    expect(read.map((p) => [p.text, p.part?.kind, p.part?.n])).toEqual([
      ["Body e-mail.", undefined, undefined],
      ["Draft e-mail policy", "header", 1],
      [" See the email.", "footnote", 1],
      ["Use e-mail?", "comment", 1],
      ["Yes, e-mail.", "comment", 2],
    ]);
  });
  it("changes words in a footnote and a comment reply", async () => {
    const note = [[{ text: "See the e-mail." }]];
    const word = fakeWord([[{ text: "Body." }]], { footnotes: [note], comments: [{ content: "Use e-mail?", replies: ["Yes, e-mail."] }] });
    const host = new WordHost();
    await host.read();
    await host.replace(
      [
        { at: { para: 1, start: 8, end: 14, text: "e-mail", nth: 0 }, with: "email" },
        { at: { para: 3, start: 5, end: 11, text: "e-mail", nth: 0 }, with: "email" },
      ],
      false,
    );
    expect(word.part(note)).toEqual(["See the email."]);
    expect(word.comments[0].replies.items[0].content).toBe("Yes, email.");
  });
  it("changes nothing in a comment that was edited since the check", async () => {
    const word = fakeWord([[{ text: "Body." }]], { comments: [{ content: "Use e-mail?" }] });
    const host = new WordHost();
    await host.read();
    word.comments[0].content = "Use e-mail now?";
    await expect(host.replace([{ at: { para: 1, start: 4, end: 10, text: "e-mail", nth: 0 }, with: "email" }], false)).rejects.toThrow(StaleError);
    expect(word.comments[0].content).toBe("Use e-mail now?");
  });
  it("selects a comment's text when an issue is in the comment", async () => {
    const word = fakeWord([[{ text: "Body." }]], { comments: [{ content: "Use e-mail?" }] });
    const host = new WordHost();
    await host.read();
    await host.select({ para: 1, start: 4, end: 10, text: "e-mail", nth: 0 });
    expect(word.doc.selected).toBe("comment:Use e-mail?");
  });
});

describe("contents entries", () => {
  it("recognises an entry by its fields and page number when its style gives nothing away", () => {
    const entry = "\u0013 HYPERLINK \\l \"_Toc1\" \u00141\tDisrespect\t\u0013 PAGEREF _Toc1 \\h \u00143\u0015\u0015";
    expect(isContents("Normal", "Normal", entry)).toBe(true);
    expect(isContents("Normal", "Normal", "1\tDisrespect and boundaries\t3")).toBe(true);
  });
  it("does not mistake a sentence with a cross-reference for one", () => {
    expect(isContents("Normal", "Normal", "See page \u0013 PAGEREF _Toc1 \\h \u0014 3\u0015 for more.")).toBe(false);
    expect(isContents("Normal", "Normal", "Plain prose.")).toBe(false);
  });
});
