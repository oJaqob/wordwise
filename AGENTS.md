# Wordwise

A free, open-source alternative to PerfectIt: a Word add-in that checks a document for inconsistencies (hyphenation, capitalisation, abbreviations, punctuation, numbers, spelling variety) applies the user's own wording rules, and checks grammar on the device with [Harper](https://github.com/Automattic/harper).

## Commands

- `pnpm dev`: the panel in a browser, with sample text instead of Word.
- `pnpm test`: Vitest.
- `pnpm typecheck`: `tsc --noEmit`.
- `pnpm build`: typecheck, Vite build, then the manifest. `BASE_URL=https://... ` sets the address written into the manifest.

Run `pnpm typecheck` and `pnpm test` before finishing a change.

## Layout

- `src/engine/`: the checks. Plain functions from paragraphs to `Issue[]`, with no knowledge of Word. `index.ts` wires them up.
- `src/engine/grammar.ts`: turns Harper's lints into issues. It leaves spelling, repeated words and regional wording to Word and the other checks, and skips quotes, headers, footers and comments. `src/grammar.ts` loads Harper in a web worker the first time grammar is checked.
- `src/host/word.ts`: reads, selects and replaces text in Word. `demo.ts` stands in for it in a browser.
- `src/ui/`: icons (Fluent System Icons, inline SVG via `?raw`) and the name and description of each check in `checks.ts`.
- `taskpane.html`: all of the panel's markup, including templates. `src/main.ts` fills them in.
- `src/store.ts`: settings, ignored issues and the change log. Keys start `wordwise.`; the old `samewise.` keys are still read.
- `test/`: engine, store and Word host tests.

To add a check: write a function returning `Issue[]`, call it in `src/engine/index.ts`, add its name to `CheckId` and to `CHECKS` in `src/ui/checks.ts`, and add tests in `test/engine.test.ts`.

## Rules for this repo

- Document text is private. Never write it to disk, logs or tests with real content, and never send it anywhere.
- The "abbreviation never defined" check was removed on purpose. Don't re-add it without asking.
- Vanilla TypeScript, Tailwind v4. No framework.
- Flat UI: hairline borders, no decorative gradients, shadows only on things that float. Inputs are 16px on mobile. Numbers use tabular figures. Custom controls only, never native dialogs.
- The Features list in `README.md` must match the app. Update it in the same change that adds, removes or alters something a user can do.
- Use Conventional Commits.
- Release when a `feat` or `fix` is ready for users, batching small ones made on the same day. `docs`, `test`, `refactor` and `chore` changes wait for the next release.
- To release, bump the version by hand in `package.json` (while on 0.x: middle number for a `feat`, last number for fixes only) in a `chore(release): vX.Y.Z` commit, then tag it and push the tag. The release workflow creates the GitHub release.
- Check a dependency's licence before adding it, and record it in `THIRD-PARTY.md`.
- Secrets never go in the repo.

## Hosting

Docker image served by nginx, built with `BASE_URL`. Word loads add-ins over HTTPS only.
