
import css from "../src/style.css?raw";
import { describe, expect, it } from "vitest";

const theme = (selector: string) => {
  const block = css.slice(css.indexOf(`${selector} {`)).split("}")[0];
  return Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9a-f]+);/gi)].map((m) => [m[1], m[2]]));
};

const luminance = (hex: string) => {
  const full = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join("") : hex.slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(full.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const ratio = (a: string, b: string) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

const BACKGROUNDS = ["bg", "surface", "fill", "accent-soft"];
/** [foreground, backgrounds, least ratio WCAG AA allows]: 4.5 for text, 3 for the edges of controls. */
const PAIRS: [string, string[], number][] = [
  ...["text", "soft", "accent", "danger"].map((f): [string, string[], number] => [f, BACKGROUNDS, 4.5]),
  ["text", ["mark", "strike", "insert"], 4.5],
  ["on-accent", ["accent", "accent-hover"], 4.5],
  ["bg", ["text"], 4.5],
  ["edge", BACKGROUNDS, 3],
  // Only the all-clear icon, which is a graphic rather than text.
  ["success", BACKGROUNDS, 3],
];

describe.each([":root", ":root.dark"])("contrast in %s", (selector) => {
  const colours = theme(selector);
  it.each(PAIRS.flatMap(([f, backs, least]) => backs.map((b) => [f, b, least] as const)))("%s on %s is at least %s:1", (f, b, least) => {
    expect(ratio(colours[f], colours[b])).toBeGreaterThanOrEqual(least);
  });
});
