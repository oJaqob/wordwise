# Accessibility

Wordwise should be usable by everyone who uses Word. This page describes what the panel does today and where it falls short. It has not had a formal accessibility audit and we don't claim conformance with WCAG.

## What the panel does

- **Keyboard.** The controls are native buttons, inputs and radio buttons, and most show a visible focus outline. The left and right arrow keys move between the Issues, Log and Settings tabs.
- **Dialogs.** Focus moves into a dialog when it opens, stays there, and returns to where it was when the dialog closes. Escape closes it.
- **Screen readers.** Tabs, dialogs and switches have roles and names. Short messages and errors are marked to be announced. Decorative icons are hidden.
- **Theme.** The panel follows Word's light or dark theme, or the system's in a browser.
- **Motion.** Animations and transitions are turned off when your system asks for reduced motion.

## Known limitations

- Messages disappear after a few seconds, including those with a button, and can't be paused.
- The progress and results of a check are not reliably announced to screen readers.
- Much of the secondary text is small.
- Colour contrast has not been measured.
- The panel has not been systematically tested with screen readers, high contrast mode or large zoom levels.

## Reporting a problem

Open an [issue](https://github.com/oJaqob/wordwise/issues) and say what you were trying to do, and which version of Word, operating system and assistive technology you use. Never paste text from a private document.
