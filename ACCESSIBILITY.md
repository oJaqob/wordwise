# Accessibility

Wordwise should be usable by everyone who uses Word. This page describes what the panel does today and where it falls short. It has not had a formal accessibility audit and we don't claim conformance with WCAG.

## What the panel does

- **Keyboard.** The controls are native buttons, inputs and radio buttons with a visible focus outline. The left and right arrow keys move between the Issues, Log and Settings tabs. After you fix or ignore an issue, focus moves to the issue now in its place.
- **Dialogs.** Focus moves into a dialog when it opens, stays there, and returns when the dialog closes. Escape closes it.
- **Messages.** Warnings, and messages with a button such as Undo, stay until you close them. Short confirmations go after about five seconds, but not while the pointer or focus is on them.
- **Screen readers.** Tabs, dialogs and switches have roles and names. The panel announces when a check you start begins, what it found, and other messages. A background check is announced only when the number of issues changes. Decorative icons are hidden.
- **Text and zoom.** No text is smaller than 13px at the default size. The panel reflows to 320px wide without scrolling sideways, and the header scrolls away in short windows.
- **Contrast.** Text colours meet 4.5:1 against the backgrounds they're used on, and control borders meet 3:1, in both themes. An automated test checks the theme colours. Disabled buttons are faded and fall below this.
- **High contrast.** In forced colours mode, the selected tab, choices, switches and highlighted text stay visible.
- **Theme.** The panel follows Word's light or dark theme, or the system's in a browser.
- **Motion.** Animations and transitions are turned off when your system asks for reduced motion.

## How it was tested

In January 2027, in Chromium with the sample text, not inside Word:

- [axe-core](https://github.com/dequelabs/axe-core) on each tab and on the dialogs for adding a rule and choosing how changes are shown, in the light and dark themes, with no violations reported.
- A 320 × 256px window, the size of a 1280 × 1024 screen at 400% zoom, with extra line, letter and word spacing.
- Emulated forced colours.

## Known limitations

- The panel has not been tested with a screen reader such as NVDA, JAWS, Narrator or VoiceOver. We know what it asks them to announce, not what you will hear.
- It has not been tested inside Word, in Windows contrast themes or at high zoom there.
- The grammar check and Word can be slow on long documents, and there is no progress report between the start of a check and its result.

## Reporting a problem

Open an [issue](https://github.com/oJaqob/wordwise/issues) and say what you were trying to do, and which version of Word, operating system and assistive technology you use. Never paste text from a private document.
