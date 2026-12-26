import type { Occurrence, Para, Replacement } from "../engine";
import { StaleError, type DocumentHost } from "./types";

/** `^` starts a special code in Word's search, so a literal one has to be doubled. */
const searchText = (s: string) => s.replace(/\^/g, "^^");

/**
 * Word marks fields (contents tables, page and cross references) with control characters around the
 * instruction text: "\u0013 TOC \o ... \u0014 result \u0015". Only the result is shown on the page.
 */
export function visibleText(text: string): string {
  let out = text;
  for (let prev = ""; prev !== out; ) {
    prev = out;
    out = out.replace(/\u0013[^\u0013\u0014\u0015]*[\u0014\u0015]/g, "");
  }
  return out.replace(/[\u0013\u0014\u0015]/g, "");
}

export class WordHost implements DocumentHost {
  private scanned: string[] = [];

  async signature(): Promise<string> {
    return Word.run(async (context) => {
      const body = context.document.body;
      body.load("text");
      await context.sync();
      return body.text;
    });
  }

  async read(): Promise<Para[]> {
    return Word.run(async (context) => {
      const paragraphs = context.document.body.paragraphs;
      paragraphs.load("items/styleBuiltIn");
      await context.sync();
      // "Current" leaves out text that is already deleted as a tracked change.
      const texts = paragraphs.items.map((p) => p.getReviewedText("Current"));
      await context.sync();

      this.scanned = texts.map((t) => t.value);
      return paragraphs.items.map((p, i) => {
        const style = String(p.styleBuiltIn);
        // Contents entries repeat the headings, so keep their place but check nothing in them.
        return { text: /^toc/i.test(style) ? "" : visibleText(texts[i].value), heading: /^(heading|title|subtitle)/i.test(style) };
      });
    });
  }

  async select(at: Occurrence): Promise<void> {
    await Word.run(async (context) => {
      const [range] = await this.locate(context, [at]);
      range.select();
      await context.sync();
    });
  }

  async replace(changes: Replacement[], track: boolean): Promise<void> {
    await Word.run(async (context) => {
      const document = context.document;
      document.load("changeTrackingMode");
      // Find every range before changing any, so one change can't shift the next.
      const ranges = await this.locate(context, changes.map((c) => c.at));
      const mode = document.changeTrackingMode;
      document.changeTrackingMode = track ? "TrackAll" : "Off";
      await context.sync();
      try {
        ranges.forEach((range, i) => range.insertText(changes[i].with, "Replace"));
        await context.sync();
      } finally {
        document.changeTrackingMode = mode;
        await context.sync();
      }
    });
  }

  private async locate(context: Word.RequestContext, wanted: Occurrence[]): Promise<Word.Range[]> {
    const paragraphs = context.document.body.paragraphs;
    paragraphs.load("items/styleBuiltIn");
    await context.sync();
    if (paragraphs.items.length !== this.scanned.length) throw new StaleError();

    const indexes = [...new Set(wanted.map((w) => w.para))];
    const now = indexes.map((i) => paragraphs.items[i].getReviewedText("Current"));
    const searches = new Map<string, Word.RangeCollection>();
    for (const w of wanted) {
      const key = `${w.para}:${w.text}`;
      if (searches.has(key)) continue;
      const found = paragraphs.items[w.para].search(searchText(w.text), { matchCase: true });
      found.load("items/text");
      searches.set(key, found);
    }
    await context.sync();
    if (indexes.some((i, n) => now[n].value !== this.scanned[i])) throw new StaleError();

    // Word also matches deleted text and straight quotes for curly ones. Keep exact, live matches only.
    const live = new Map([...searches].map(([key, found]) => [key, found.items.map((r) => r.getReviewedText("Current"))]));
    await context.sync();
    return wanted.map((w) => {
      const key = `${w.para}:${w.text}`;
      const range = searches.get(key)!.items.filter((_, i) => live.get(key)![i].value === w.text)[w.nth];
      if (!range) throw new StaleError();
      return range;
    });
  }
}
