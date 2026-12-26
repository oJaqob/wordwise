# Third-party licences

What ships in the built add-in, and what is only used to build or test it. Checked with `pnpm licenses list` on 2026-12-26.

## Shipped

### Fluent UI System Icons

The inline SVG icons in `src/ui/icons.ts` come from [`@fluentui/svg-icons`](https://github.com/microsoft/fluentui-system-icons) 1.1.348.

- Licence: MIT. Copyright (c) Microsoft Corporation.
- The icons are bundled into the build as inline SVG, so the MIT notice travels with them through this file.
- The licence covers the artwork. It grants no rights to Microsoft's trademarks.

### Harper

The grammar check runs [`harper.js`](https://github.com/Automattic/harper) 3.2.0 in the panel as WebAssembly.

- Licence: Apache-2.0. Copyright 2024 Automattic Inc.
- No NOTICE file ships with it. The licence text is served beside the add-in at `/licences/harper.js.txt`.
- It depends on [`fflate`](https://github.com/101arrowz/fflate) 0.8.4, MIT, Copyright (c) Arjun Barrett, served at `/licences/fflate.txt`.

### Office.js

The panel loads `office.js` from Microsoft's servers at run time. It is not bundled or redistributed. Microsoft's own terms apply to it.

## Build and test only (not shipped)

Every other dependency is a development dependency used to build, type-check or test. The licences found:

| Licence | Examples |
| --- | --- |
| MIT | vite, vitest, tailwindcss, office-addin-manifest |
| Apache-2.0 | typescript |
| ISC, BSD-2-Clause, BSD-3-Clause, BlueOak-1.0.0 | picocolors, source-map-js, sax |
| MPL-2.0 | lightningcss (a Tailwind build tool; file-level copyleft that applies only if its own files are modified and distributed) |

No dependency is GPL, AGPL or without a licence. Re-run `pnpm licenses list` when adding one.

## Not covered by the MIT licence

The Wordwise name and logo. The software is free to use and fork; a fork should use its own name and logo.

PerfectIt is a trademark of its owner. Wordwise is not affiliated with it and uses the name only to describe what it is an alternative to.
