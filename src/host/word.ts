import type { Occurrence, Para, Replacement, Run } from "../engine";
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

/** Some Word builds wrap a title in angle brackets; the page doesn't show them. */
const CONTENTS = /^(toc|table ?of ?(contents|figures|authorities)|toa ?heading|index ?\d)/i;
/** Block quotations are someone else's words, so they are left as written. */
const QUOTE = /^(intense ?)?quot(e|ation)$|^block ?(quote|quotation|text)$/i;
const shown = (text: string, heading: boolean) => (heading ? text.replace(/^(\s*)<([^<>]*)>(\s*)$/, "$1$2$3") : text);

/** Places each word's formatting in the paragraph text, joining neighbours that share it. */
function runsOf(raw: string, words: Word.Range[]): Run[] | undefined {
  const runs: Run[] = [];
  let at = 0;
  for (const word of words) {
    const start = raw.indexOf(word.text, at);
    if (start < 0 || !word.text) return undefined;
    at = start + word.text.length;
    const run: Run = {
      start,
      end: at,
      italic: word.font.italic === true,
      sub: word.font.subscript === true,
      sup: word.font.superscript === true,
      highlight: word.font.highlightColor !== null,
    };
    const prev = runs[runs.length - 1];
    if (prev && prev.italic === run.italic && prev.sub === run.sub && prev.sup === run.sup && prev.highlight === run.highlight && /^\s*$/.test(raw.slice(prev.end, start))) prev.end = at;
    else runs.push(run);
  }
  return runs.filter((r) => r.italic || r.sub || r.sup || r.highlight);
}

/** Smallest side, in points, of a picture that counts as a figure. */
const MIN_FIGURE = 24;

/** Word's search accepts at most 255 characters. */
const MAX_SEARCH = 240;
const splitEnds = (text: string) => (text.length > MAX_SEARCH ? [text.slice(0, MAX_SEARCH / 2), text.slice(-MAX_SEARCH / 2)] : [text]);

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
      paragraphs.load("items/style,items/styleBuiltIn,items/isListItem,items/tableNestingLevel");
      await context.sync();
      const items = paragraphs.items;
      // "Current" leaves out text that is already deleted as a tracked change.
      const texts = items.map((p) => p.getReviewedText("Current"));
      const lists = items.map((p) => (p.isListItem ? p.listItemOrNullObject : null));
      const cells = items.map((p) => (p.tableNestingLevel > 0 ? p.parentTableCellOrNullObject : null));
      const pictures = items.map((p) => p.inlinePictures);
      const fonts = items.map((p) => p.font);
      lists.forEach((l) => l?.load("level,listString"));
      cells.forEach((c) => c?.load("rowIndex,cellIndex"));
      pictures.forEach((c) => c.load("items/width,items/height"));
      fonts.forEach((f) => f.load("italic,subscript,superscript,highlightColor"));
      await context.sync();

      // Words in paragraphs that are not plain, so italics, highlights and sub/superscripts can be placed.
      const mixed = items.flatMap((_, i) => {
        const f = fonts[i];
        const raw = texts[i].value;
        const odd = f.italic !== false || f.subscript !== false || f.superscript !== false || f.highlightColor !== null;
        return odd && raw.trim() && visibleText(raw) === raw ? [i] : [];
      });
      const ranges = new Map(mixed.map((i) => [i, items[i].getTextRanges([" "], true)]));
      ranges.forEach((r) => r.load("items/text,items/font/italic,items/font/subscript,items/font/superscript,items/font/highlightColor"));
      await context.sync();

      this.scanned = texts.map((t) => t.value);
      let table = -1;
      let last = { row: Infinity, col: Infinity };
      return items.map((p, i) => {
        const style = String(p.styleBuiltIn);
        // A subtitle is a line of prose, so it is not held to a capitalisation style.
        const heading = /^(heading|title)/i.test(style);
        const level = /^heading(\d)/i.exec(style)?.[1];
        // Contents, figure lists, authorities and indexes repeat text from elsewhere, so keep
        // their place but check nothing in them. Custom styles only show up by name.
        const contents = CONTENTS.test(style) || CONTENTS.test(p.style);
        const para: Para = {
          text: contents ? "" : shown(visibleText(texts[i].value), heading),
          heading,
          ...(heading && { level: level ? Number(level) : 0 }),
          ...(/^caption$/i.test(style) && { caption: true }),
          ...(contents && { contents: true }),
          ...((QUOTE.test(style) || QUOTE.test(p.style)) && { quote: true }),
        };
        const list = lists[i];
        if (list && !list.isNullObject) para.list = { numbered: /[\p{L}\p{N}]/u.test(list.listString), level: list.level };
        const cell = cells[i];
        if (cell && !cell.isNullObject) {
          const here = { row: cell.rowIndex, col: cell.cellIndex };
          if (here.row < last.row || (here.row === last.row && here.col < last.col) || table < 0) table++;
          last = here;
          para.cell = { table, ...here };
        } else {
          last = { row: Infinity, col: Infinity };
        }
        // Rules, bullets and spacer images are pictures to Word but not figures to a reader.
        const figures = pictures[i].items.filter((pic) => pic.width >= MIN_FIGURE && pic.height >= MIN_FIGURE).length;
        if (figures) para.pictures = figures;
        const found = ranges.get(i);
        if (found) para.runs = runsOf(texts[i].value, found.items);
        return para;
      });
    });
  }

  async insertTable(rows: string[][]): Promise<void> {
    await Word.run(async (context) => {
      const table = context.document.getSelection().insertTable(rows.length, rows[0].length, "After", rows);
      table.headerRowCount = 1;
      table.styleBuiltIn = Word.BuiltInStyleName.gridTable4_Accent1;
      await context.sync();
    });
  }

  async select(at: Occurrence): Promise<void> {
    await Word.run(async (context) => {
      const [range] = await this.locate(context, [at], true);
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

  /** With `nearest`, text Word can't find exactly (an object in the paragraph, say) falls back to its paragraph. */
  private async locate(context: Word.RequestContext, wanted: Occurrence[], nearest = false): Promise<Word.Range[]> {
    const paragraphs = context.document.body.paragraphs;
    paragraphs.load("items/styleBuiltIn");
    await context.sync();
    if (paragraphs.items.length !== this.scanned.length) throw new StaleError();

    const indexes = [...new Set(wanted.map((w) => w.para))];
    const now = indexes.map((i) => paragraphs.items[i].getReviewedText("Current"));
    // Word's search takes at most 255 characters, so a long span is found by its two ends.
    type Found = { ends: Word.RangeCollection[] };
    const searches = new Map<string, Found>();
    for (const w of wanted) {
      const key = `${w.para}:${w.text}`;
      if (searches.has(key)) continue;
      const ends = splitEnds(w.text).map((part) => {
        const found = paragraphs.items[w.para].search(searchText(part), { matchCase: true });
        found.load("items/text");
        return found;
      });
      searches.set(key, { ends });
    }
    await context.sync();
    if (indexes.some((i, n) => now[n].value !== this.scanned[i])) throw new StaleError();

    // Word also matches deleted text and straight quotes for curly ones. Keep exact, live matches only.
    const live = new Map([...searches].map(([key, { ends: found }]) => [key, found.map((c) => c.items.map((r) => r.getReviewedText("Current")))]));
    await context.sync();
    return wanted.map((w) => {
      const key = `${w.para}:${w.text}`;
      const matches = splitEnds(w.text).map((part, e) => searches.get(key)!.ends[e].items.filter((_, i) => live.get(key)![e][i].value === part));
      const first = matches[0][w.nth];
      const last = matches[matches.length - 1][w.nth];
      if (!first || !last) {
        if (nearest) return paragraphs.items[w.para].getRange("Content");
        throw new StaleError();
      }
      return first === last ? first : first.expandTo(last);
    });
  }
}
