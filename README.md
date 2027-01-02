# <img src="docs/readme-logo.svg" alt="" width="32" height="37" align="absmiddle"> Wordwise

A free, open-source alternative to PerfectIt for Word. Wordwise finds inconsistent hyphenation, capitalisation, abbreviations, numbers and punctuation across a whole document, checks grammar, and applies your own wording rules. Checking happens inside the panel; document text is not sent anywhere. Grammar uses [Harper](https://github.com/Automattic/harper), which runs on the device and downloads about 8 MB the first time it is used. The panel does load Microsoft's Office.js from Microsoft's servers, as every Office add-in must.

![Wordwise beside a Word document, fixing inconsistent wording in a click](docs/demo.gif)

## Features

### Checking

- Checks the whole document: main text, tables, headers, footers, footnotes, endnotes, comments and text boxes (see [Limits](#limits)).
- Groups what it finds by check, with possibly deliberate differences under **Worth a look**.
- Shows each place in context, and selects it in your document when you click it.
- Offers a choice of forms where there is more than one, with the most common first.
- Leaves quotations and Quote styles as written.
- Can check again by itself once you stop typing, after a delay you choose.

### What it checks

Each check has its own switch.

| Check | What it finds or does |
| --- | --- |
| Your rules | Your preferred wording in place of words you choose |
| Grammar | Agreement, its and it’s, a and an, “could of” and other slips, with optional stronger-word suggestions |
| Hyphenation | One word hyphenated, spaced or joined (e-mail, email) |
| Capitalisation | One word with and without a capital (Board, board) |
| Abbreviations | Abbreviations written more than one way (U.K., UK) |
| Tense | Sentences that slip between past and present |
| Dashes and compounds | Prefixes and compound numbers joined in different ways |
| Commas | Opening words with no comma after them |
| Contractions | Every contraction, with the full form (off by default) |
| Formal words | Changes informal words such as “mum” and “kids” to “mother” and “children” (off by default) |
| Wordy phrases | Shortens phrases such as “due to the fact that” to “because” (off by default) |
| Dates and times | Dates and times joined in different ways |
| Spelling | British and American spellings, -ise and -ize, common typos, repeated words and how numbers are written |
| Style | Months, decades, thousands separators and units written in different ways |
| Punctuation | Serial commas, unclosed brackets and quotation marks, straight and curly quotes, and punctuation around quotes |
| Headings | Title Case mixed with Sentence case |
| Lists | Mixed capitals and full stops in list items |
| Tables | Table cells that end in different ways |
| Table and figure titles | Missing, misnumbered or mismatched captions, and pictures with no alt text |
| Formatting | Inconsistent italics, highlighting and missing subscripts or superscripts |
| Left in the text | Placeholders and notes such as TODO, TBC and [insert] |
| Spaces | Double spaces and spaces before punctuation |

Formal words and Wordy phrases are applied as soon as you press **Check document**. Other changes wait until you choose them.

### Fixing

- Fix one place, or every place in an issue at once.
- Use Word’s Track Changes or change the text directly. Wordwise asks before your first fix.
- Ignore an issue for that document, and bring ignored issues back later.
- See a log of the changes made in each document, with the time, and clear it.

### Settings

- **Presets for each document:** mark a document as **Formal** or **Fiction**, or use your own settings. Word keeps the choice in the file.
- **Your rules:** flag or replace words, match capitals, use wildcards and catch near misspellings. Import and export them as a file.
- **Serial comma:** follow the document, always or never.
- **Numbers:** choose whether numbers above ten should be figures.

### Extras

- Add a table of the abbreviations your document spells out.
- Grammar checking runs on your device, and your text is not sent anywhere.

## Try the panel without Word

    pnpm install
    pnpm dev

Open `http://<your server>:3000/taskpane.html`. Outside Word it uses sample text.

## Why it isn’t in Microsoft’s marketplace

Sorry: you can’t install Wordwise from the add-in store in Word. I haven’t published it there because Microsoft needs me to be a business, among other things, and I’m not one. Until that changes, you add it to Word yourself, using either my hosted copy or your own.

## Use my hosted copy

You don’t need a server. Download [the manifest](https://wordwise.jacoboakley.uk/manifest.xml) and follow [Add it to Word](#add-it-to-word), using that file.

It’s free, and comes with no promise that it will always be up. You get changes as soon as I release them. If you would rather control when it changes, or not depend on my server, host your own.

## Privacy

**Your document’s text is not sent to me or anyone else by Wordwise.** All checking, including grammar, happens inside the panel on your device. There are no accounts, adverts or analytics.

What goes over the network:

- The panel loads Office.js from Microsoft’s servers, as every Office add-in must.
- The panel’s own files, including the grammar engine, come from wherever it is hosted. Like any web server, that records ordinary request details such as your IP address, the time and the file asked for. My hosted copy also sits behind Cloudflare, which processes those requests and may ask your browser to report connection errors to it.

What is kept, and where:

- **On your device:** your settings, your wording rules and a log of the changes made. The log includes the words that were changed, and you can clear it from the panel.
- **Inside the Word file:** the issues you ignored, and whether you marked the document as Formal or Fiction. Ignored issues can include short fragments of the text, and they travel with the file if you share it.

If you host your own copy, its server logs are yours and I see nothing. See also the [privacy policy](https://wordwise.jacoboakley.uk/privacy.html) for my hosted copy.

## Host it yourself

### What you need

- A server that stays on.
- A domain or subdomain pointing at it, such as `wordwise.yourdomain.com`.
- HTTPS on that address. Word won’t load an add-in over plain HTTP. A reverse proxy such as Caddy, Traefik or nginx with a certificate will do this.
- Docker, or Node 22 if you would rather not use Docker.

### 1. Get the code

    git clone https://github.com/oJaqob/wordwise.git
    cd wordwise

### 2. Build and run it

`BASE_URL` is the address people will reach your copy at. It is written into the file Word installs, so it must be exact.

With Docker:

    docker build --build-arg BASE_URL=https://wordwise.yourdomain.com -t wordwise .
    docker run -d --name wordwise --restart unless-stopped -p 127.0.0.1:8080:80 wordwise

Then point your reverse proxy at port 8080. With Caddy, for example, this is the whole configuration, certificate included:

    wordwise.yourdomain.com {
        reverse_proxy 127.0.0.1:8080
    }

If your host builds from a Dockerfile (a deployment platform), give it this repository, set `BASE_URL` as a **build** argument (a runtime environment variable is not enough) and send traffic to port 80.

Without Docker:

    corepack enable
    pnpm install
    BASE_URL=https://wordwise.yourdomain.com pnpm build

Then serve the `dist/` folder with any web server. Use `nginx.conf` as a guide: the files under `assets/` need `Access-Control-Allow-Origin: *`, or grammar checking won’t load.

**For Word on the web,** your server or proxy must not send an `X-Frame-Options` header, or a `frame-ancestors` rule that blocks Office. Word shows the panel in a frame.

### 3. Check it works

Open `https://wordwise.yourdomain.com/taskpane.html`. You should see the panel with sample text. `https://wordwise.yourdomain.com/manifest.xml` should show a file mentioning your address.

You can also check the manifest with `pnpm validate` after a build. This uses Microsoft’s online service.

## Add it to Word

Download `manifest.xml` (from [my hosted copy](https://wordwise.jacoboakley.uk/manifest.xml) or your own server), then:

- **Word on the web:** Add-ins > More Add-ins > My Add-ins > Upload My Add-in. The quickest way to test.
- **Mac:** copy it to `~/Library/Containers/com.microsoft.Word/Data/Documents/wef/` (create `wef` if needed) and restart Word.
- **Windows:** put it in a shared network folder, add that folder under File > Options > Trust Center > Trust Center Settings > Trusted Add-in Catalogs, tick "Show in Menu", and restart Word. It appears in the add-ins window under Shared Folder.

The button is on the Review tab.

## Update your own copy

    git pull
    docker build --build-arg BASE_URL=https://wordwise.yourdomain.com -t wordwise .
    docker rm -f wordwise
    docker run -d --name wordwise --restart unless-stopped -p 127.0.0.1:8080:80 wordwise

Reopen the panel to see the changes. You only need to add the add-in to Word again if the manifest changes.

## Code

- `src/engine/`: the checks. Plain functions from paragraphs to issues, with no knowledge of Word.
- `src/host/word.ts`: reads, selects and replaces text in Word. `demo.ts` stands in for it in a browser.
- `src/engine/grammar.ts`: turns Harper's lints into issues. `src/grammar.ts` loads Harper in a web worker.
- `src/engine/quotes.ts`: masks quoted words so wording checks leave what someone said as written.
- `taskpane.html`: all of the panel's structure, including templates for repeated parts. `src/main.ts` fills them in.
- `src/ui/`: the icons (Fluent System Icons, MIT; see `THIRD-PARTY.md`) and the name, description and icon of each check.
- `src/style.css`: Tailwind v4 theme tokens and the handful of shared component classes.

To add a check, write a function that returns `Issue[]`, call it in `src/engine/index.ts`, and add its name to `CheckId` and to `CHECKS` in `src/ui/checks.ts`.

Rules files are JSON:

    [{ "find": "utilise", "replace": "use", "matchCase": false, "note": "Optional" }]

## Limits

- Needs Word on the web or Microsoft 365 (WordApi 1.4).
- Footnotes and endnotes need WordApi 1.5. Text boxes are only read in Word for Windows and Mac (WordApiDesktop 1.2).
- Resolved comments are skipped.
- A table of contents isn't checked, and Wordwise can't refresh it: after a heading changes, update it from References > Update Table.
- Written for English.
- Settings, your rules and the change log are kept per device. Ignored issues are saved in the document.

## Licence

MIT, see `LICENSE.md`. Third-party licences are in `THIRD-PARTY.md`. The Wordwise name and logo are not covered by it.
