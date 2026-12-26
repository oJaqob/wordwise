import type { Occurrence, Para, PartKind, Replacement, Run } from "../engine";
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

/** Contents, figure lists, authorities and indexes repeat text from elsewhere. Custom styles only show up by name. */
const CONTENTS = /^(toc|contents? ?\d|table ?of ?(contents|figures|authorities)|toa ?heading|index ?\d)/i;
/** A contents entry is a link to a heading followed by a tab and its page number, whatever style it has been given. */
const TOC_FIELD = /\u0013[^\u0014\u0015]*\bTOC\b|HYPERLINK \\l "?_Toc[^]*PAGEREF _Toc/;
const PAGE_LEADER = /\t\s*(\d+|[ivxlc]+)\s*$/i;
export const isContents = (style: string, name: string, raw: string) =>
  CONTENTS.test(style) || CONTENTS.test(name) || TOC_FIELD.test(raw) || PAGE_LEADER.test(visibleText(raw));
/** Word records "mark as decorative" as this extension on the picture's properties. */
const DECORATIVE = /<a16:decorative\b[^>]*\bval="(?:1|true)"/g;
/** Block quotations are someone else's words, so they are left as written. */
const QUOTE = /^(intense ?)?quot(e|ation)$|^block ?(quote|quotation|text)$/i;
/** Some Word builds wrap a title in angle brackets; the page doesn't show them. */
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

type HeaderType = "Primary" | "FirstPage" | "EvenPages";
/** Where a run of paragraphs lives, so it can be found again in a later Word.run. */
type Source =
  | { kind: "body" }
  | { kind: "header" | "footer"; section: number; type: HeaderType }
  | { kind: "footnote" | "endnote" | "textbox"; index: number }
  | { kind: "comment"; index: number; reply?: number };
/** A part of the document as last read: where its paragraphs start in the list the engine saw, and their text then. */
type TextSource = Exclude<Source, { kind: "comment" }>;
interface Block {
  source: Source;
  start: number;
  raw: string[];
}
const HEADER_TYPES: HeaderType[] = ["Primary", "FirstPage", "EvenPages"];
/** Footnote and endnote bodies begin with their reference mark, a control character. */
const noteText = (text: string) => visibleText(text).replace(/[\u0001-\u0008]/g, "");

const supports = (set: string, version: string) => typeof Office !== "undefined" && Office.context.requirements.isSetSupported(set, version);

/** Queues loads for everything outside the main text that can hold words. Some parts need newer Word. */
function containers(context: Word.RequestContext) {
  const body = context.document.body;
  const sections = context.document.sections;
  sections.load("items");
  const notes = supports("WordApi", "1.5");
  const footnotes = notes ? body.footnotes : undefined;
  const endnotes = notes ? body.endnotes : undefined;
  footnotes?.load("items");
  endnotes?.load("items");
  const comments = supports("WordApi", "1.4") ? body.getComments() : undefined;
  comments?.load("items/content,items/resolved");
  // Text boxes are only reachable in desktop Word.
  const shapes = supports("WordApiDesktop", "1.2") ? body.shapes : undefined;
  shapes?.load("items/type");
  return { sections, footnotes, endnotes, comments, shapes };
}
type Containers = ReturnType<typeof containers>;

/** The Word body holding a part, once its container has loaded. */
function bodyOf(context: Word.RequestContext, c: Containers, source: TextSource): Word.Body {
  const missing = () => {
    throw new StaleError();
  };
  switch (source.kind) {
    case "body":
      return context.document.body;
    case "header":
      return (c.sections.items[source.section] ?? missing()).getHeader(source.type);
    case "footer":
      return (c.sections.items[source.section] ?? missing()).getFooter(source.type);
    case "footnote":
      return (c.footnotes?.items[source.index] ?? missing()).body;
    case "endnote":
      return (c.endnotes?.items[source.index] ?? missing()).body;
    case "textbox":
      return (c.shapes?.items[source.index] ?? missing()).body;
  }
}

export class WordHost implements DocumentHost {
  private blocks: Block[] = [];

  private blockOf(para: number): Block {
    let found = this.blocks[0];
    for (const b of this.blocks) if (b.start <= para) found = b;
    return found;
  }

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
      const c = containers(context);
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
      pictures.forEach((c) => c.load("items/width,items/height,items/altTextDescription"));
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
      // A picture marked decorative needs no alt text. Word's API doesn't expose the flag, so read it from the markup of pictures that have none.
      const undescribed = (i: number) => pictures[i].items.filter((pic) => pic.width >= MIN_FIGURE && pic.height >= MIN_FIGURE && !pic.altTextDescription?.trim()).length;
      const markup = new Map(items.flatMap((p, i) => (undescribed(i) ? [[i, p.getOoxml()] as const] : [])));
      await context.sync();


      // Every other part: headers and footers per section, notes, text boxes. Their layout is their own, so only words are read.
      const sources: Exclude<TextSource, { kind: "body" }>[] = [
        ...c.sections.items.flatMap((_, section) => (["header", "footer"] as const).flatMap((kind) => HEADER_TYPES.map((type) => ({ kind, section, type })))),
        ...(["footnote", "endnote"] as const).flatMap((kind) => (kind === "footnote" ? c.footnotes : c.endnotes)?.items.map((_, index) => ({ kind, index })) ?? []),
        ...(c.shapes?.items.flatMap((shape, index) => (shape.type === "TextBox" ? [{ kind: "textbox" as const, index }] : [])) ?? []),
      ];
      const parts = sources.map((source) => {
        const found = bodyOf(context, c, source).paragraphs;
        found.load("items/style,items/styleBuiltIn");
        return { source, found };
      });
      const comments = (c.comments?.items ?? []).filter((comment) => !comment.resolved);
      comments.forEach((comment) => comment.replies.load("items/content"));
      await context.sync();
      const partTexts = parts.map((p) => p.found.items.map((item) => item.getReviewedText("Current")));
      await context.sync();

      const raw = texts.map((t) => t.value);
      this.blocks = [{ source: { kind: "body" }, start: 0, raw }];
      let table = -1;
      let last = { row: Infinity, col: Infinity };
      const paras = items.map((p, i) => {
        const style = String(p.styleBuiltIn);
        // A subtitle is a line of prose, so it is not held to a capitalisation style.
        const heading = /^(heading|title)/i.test(style);
        const level = /^heading(\d)/i.exec(style)?.[1];
        // Keep a contents entry's place but check nothing in it.
        const contents = isContents(style, p.style, texts[i].value);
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
        const bare = undescribed(i) - (markup.get(i)?.value.match(DECORATIVE) ?? []).length;
        if (bare > 0) para.noAlt = bare;
        const found = ranges.get(i);
        if (found) para.runs = runsOf(texts[i].value, found.items);
        return para;
      });

      // Linked headers repeat across sections, and unused ones are empty: keep one of each.
      const seen = new Set<string>();
      const count = new Map<string, number>();
      const add = (source: Exclude<Source, { kind: "body" }>, texts: string[], para: (text: string, i: number) => Para) => {
        const kind: PartKind = source.kind;
        const key = `${kind}\u0000${texts.join("\u0000")}`;
        if (!texts.some((t) => t.trim()) || ((kind === "header" || kind === "footer") && seen.has(key))) return;
        seen.add(key);
        const n = (count.get(kind) ?? 0) + 1;
        count.set(kind, n);
        this.blocks.push({ source, start: paras.length, raw: texts });
        paras.push(...texts.map((text, i) => ({ ...para(text, i), part: { kind, n } })));
      };
      parts.forEach(({ source, found }, k) => {
        const values = partTexts[k].map((t) => t.value);
        add(source, values, (text, i) => {
          const style = String(found.items[i].styleBuiltIn);
          const name = found.items[i].style;
          if (isContents(style, name, text)) return { text: "", contents: true };
          return { text: noteText(text), ...((QUOTE.test(style) || QUOTE.test(name)) && { quote: true }) };
        });
      });
      comments.forEach((comment, index) => {
        add({ kind: "comment", index }, [comment.content], (text) => ({ text }));
        comment.replies.items.forEach((reply, r) => add({ kind: "comment", index, reply: r }, [reply.content], (text) => ({ text })));
      });
      return paras;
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
      const note = await this.comment(context, at.para);
      const [range] = note ? [note.target.getRange()] : await this.locate(context, [at], true);
      range.select();
      await context.sync();
    });
  }

  async replace(changes: Replacement[], track: boolean): Promise<void> {
    await Word.run(async (context) => {
      const document = context.document;
      document.load("changeTrackingMode");
      const inComments = changes.filter((c) => this.blockOf(c.at.para).source.kind === "comment");
      const inText = changes.filter((c) => !inComments.includes(c));
      // Find every range before changing any, so one change can't shift the next.
      const ranges = await this.locate(context, inText.map((c) => c.at));
      const notes = await Promise.all([...new Set(inComments.map((c) => c.at.para))].map(async (para) => ({ para, note: (await this.comment(context, para))! })));
      const mode = document.changeTrackingMode;
      document.changeTrackingMode = track ? "TrackAll" : "Off";
      await context.sync();
      try {
        ranges.forEach((range, i) => range.insertText(inText[i].with, "Replace"));
        // A comment is plain text, so its changes are made to the string, last first.
        for (const { para, note } of notes) {
          const mine = inComments.filter((c) => c.at.para === para).sort((a, b) => b.at.start - a.at.start);
          note.edit.content = mine.reduce((text, c) => text.slice(0, c.at.start) + c.with + text.slice(c.at.end), note.edit.content);
        }
        await context.sync();
      } finally {
        document.changeTrackingMode = mode;
        await context.sync();
      }
    });
  }

  /** The comment or reply a paragraph came from, checked unchanged. `target` is the comment the selection goes to. */
  private async comment(context: Word.RequestContext, para: number): Promise<{ target: Word.Comment; edit: Word.Comment | Word.CommentReply } | undefined> {
    const block = this.blockOf(para);
    if (block.source.kind !== "comment") return undefined;
    const { index, reply } = block.source;
    const comments = context.document.body.getComments();
    comments.load("items/content,items/resolved");
    await context.sync();
    const target = comments.items.filter((c) => !c.resolved)[index];
    if (!target) throw new StaleError();
    let edit: Word.Comment | Word.CommentReply = target;
    if (reply !== undefined) {
      target.replies.load("items/content");
      await context.sync();
      edit = target.replies.items[reply];
    }
    if (!edit || edit.content !== block.raw[0]) throw new StaleError();
    return { target, edit };
  }

  /** With `nearest`, text Word can't find exactly (an object in the paragraph, say) falls back to its paragraph. */
  private async locate(context: Word.RequestContext, wanted: Occurrence[], nearest = false): Promise<Word.Range[]> {
    if (!wanted.length) return [];
    const blocks = [...new Set(wanted.map((w) => this.blockOf(w.para)))];
    const c = blocks.some((b) => b.source.kind !== "body") ? containers(context) : undefined;
    // A part's body can only be reached once its container has loaded.
    if (c) await context.sync();
    const collections = new Map(blocks.map((b) => [b, bodyOf(context, c!, b.source as TextSource).paragraphs]));
    collections.forEach((p) => p.load("items"));
    await context.sync();
    for (const [b, p] of collections) if (p.items.length !== b.raw.length) throw new StaleError();
    const paragraph = (i: number) => {
      const b = this.blockOf(i);
      return collections.get(b)!.items[i - b.start];
    };
    const scanned = (i: number) => {
      const b = this.blockOf(i);
      return b.raw[i - b.start];
    };

    const indexes = [...new Set(wanted.map((w) => w.para))];
    const now = indexes.map((i) => paragraph(i).getReviewedText("Current"));
    // Word's search takes at most 255 characters, so a long span is found by its two ends.
    type Found = { ends: Word.RangeCollection[] };
    const searches = new Map<string, Found>();
    for (const w of wanted) {
      const key = `${w.para}:${w.text}`;
      if (searches.has(key)) continue;
      const ends = splitEnds(w.text).map((part) => {
        const found = paragraph(w.para).search(searchText(part), { matchCase: true });
        found.load("items/text");
        return found;
      });
      searches.set(key, { ends });
    }
    await context.sync();
    if (indexes.some((i, n) => now[n].value !== scanned(i))) throw new StaleError();

    // Word also matches deleted text and straight quotes for curly ones. Keep exact, live matches only.
    const live = new Map([...searches].map(([key, { ends: found }]) => [key, found.map((f) => f.items.map((r) => r.getReviewedText("Current")))]));
    await context.sync();
    return wanted.map((w) => {
      const key = `${w.para}:${w.text}`;
      const matches = splitEnds(w.text).map((part, e) => searches.get(key)!.ends[e].items.filter((_, i) => live.get(key)![e][i].value === part));
      const first = matches[0][w.nth];
      const last = matches[matches.length - 1][w.nth];
      if (!first || !last) {
        if (nearest) return paragraph(w.para).getRange("Content");
        throw new StaleError();
      }
      return first === last ? first : first.expandTo(last);
    });
  }
}
