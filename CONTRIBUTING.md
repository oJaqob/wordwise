# Contributing

Bug reports and pull requests are welcome.

## Before you start

1. Install with `pnpm install`.
2. Run `pnpm typecheck` and `pnpm test`. Both must pass.
3. Read `AGENTS.md` for how the checks are laid out.

## Pull requests

- One logical change per pull request, with a test for new behaviour or a fixed bug.
- Commit messages follow Conventional Commits: `feat(scope): add a thing`, `fix: stop a thing`.
- Don't add a dependency without checking its licence and listing it in `THIRD-PARTY.md`.

## Reporting a bug

Open an issue with the bug template. **Never paste text from a private document.** Use a made-up sentence that shows the same problem.

Security problems go through the process in `SECURITY.md`, not a public issue.
