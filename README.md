# Wordwise

A free, open-source alternative to PerfectIt for Word. Wordwise finds inconsistent hyphenation, capitalisation, abbreviations, numbers and punctuation across a whole document, checks grammar, and applies your own wording rules. Checking happens inside the panel; document text is not sent anywhere. Grammar uses [Harper](https://github.com/Automattic/harper), which runs on the device and downloads about 8 MB the first time it is used. The panel does load Microsoft's Office.js from Microsoft's servers, as every Office add-in must.

Wordwise is not affiliated with or endorsed by Intelligent Editing. PerfectIt is a trademark of its owner, named here only to say what Wordwise is an alternative to.

## Try the panel without Word

    pnpm install
    pnpm dev

Open `http://<your server>:3000/taskpane.html`. Outside Word it uses sample text.

## Host it

Word only loads add-ins over HTTPS. Deploy the `Dockerfile` (it serves on port 80 behind your proxy) with this build argument:

    BASE_URL=https://wordwise.yourdomain.com

The build puts that address in the manifest, at `https://wordwise.yourdomain.com/manifest.xml`. Without Docker, run `BASE_URL=https://... pnpm build` and serve `dist/`.

Check the manifest with `pnpm validate` after building. This uses Microsoft's online service.

## Add it to Word

Download `manifest.xml` from your server, then:

- **Word on the web:** Add-ins > More Add-ins > My Add-ins > Upload My Add-in. The quickest way to test.
- **Mac:** copy it to `~/Library/Containers/com.microsoft.Word/Data/Documents/wef/` (create `wef` if needed) and restart Word.
- **Windows:** put it in a shared network folder, add that folder under File > Options > Trust Center > Trust Center Settings > Trusted Add-in Catalogs, tick "Show in Menu", and restart Word. It appears in the add-ins window under Shared Folder.

The button is on the Review tab. Changes you deploy later appear when the panel reopens; only manifest changes need adding again.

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
