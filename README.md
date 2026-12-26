# Samewise

A Word add-in that finds inconsistent hyphenation, capitalisation and abbreviations, and applies your own wording rules. Checking happens inside the panel; document text is not sent anywhere. The panel does load Microsoft's Office.js from Microsoft's servers, as every Office add-in must.

## Try the panel without Word

    npm install
    npm run dev

Open `http://<your server>:3000/taskpane.html`. Outside Word it uses sample text.

## Host it

Word only loads add-ins over HTTPS. Deploy the `Dockerfile` (it serves on port 80 behind your proxy) with this build argument:

    BASE_URL=https://samewise.yourdomain.com

The build puts that address in the manifest, at `https://samewise.yourdomain.com/manifest.xml`. Without Docker, run `BASE_URL=https://... npm run build` and serve `dist/`.

Check the manifest with `npm run validate` after building. This uses Microsoft's online service.

## Add it to Word

Download `manifest.xml` from your server, then:

- **Word on the web:** Add-ins > More Add-ins > My Add-ins > Upload My Add-in. The quickest way to test.
- **Mac:** copy it to `~/Library/Containers/com.microsoft.Word/Data/Documents/wef/` (create `wef` if needed) and restart Word.
- **Windows:** put it in a shared network folder, add that folder under File > Options > Trust Center > Trust Center Settings > Trusted Add-in Catalogs, tick "Show in Menu", and restart Word. It appears in the add-ins window under Shared Folder.

The button is on the Review tab. Changes you deploy later appear when the panel reopens; only manifest changes need adding again.

## Code

- `src/engine/`: the checks. Plain functions from paragraphs to issues, with no knowledge of Word.
- `src/host/word.ts`: reads, selects and replaces text in Word. `demo.ts` stands in for it in a browser.
- `taskpane.html`: all of the panel's structure, including templates for repeated parts. `src/main.ts` fills them in.

To add a check, write a function that returns `Issue[]`, call it in `src/engine/index.ts`, and add its name to `CheckId`, `GROUPS` and the settings page.

Rules files are JSON:

    [{ "find": "utilise", "replace": "use", "matchCase": false, "note": "Optional" }]

## Limits

- Needs Word on the web or Microsoft 365 (WordApi 1.4).
- Checks the main text and tables, not headers, footers, footnotes, comments or text boxes.
- Written for English.
- Settings and ignored issues are kept per device.
