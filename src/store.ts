import type { CheckConfig, Rule } from "./engine";

/** Settings stay in this browser (or Word's own web view). Storage can be blocked, so every call is guarded. */
export interface Settings extends CheckConfig {
  track: boolean;
  auto: boolean;
  autoSeconds: number;
  ignored: string[];
}

const KEY = "samewise.settings";

export const DEFAULTS: Settings = {
  enabled: { hyphenation: true, capitalisation: true, abbreviations: true, tense: true, rules: true, dashes: true, spelling: true, style: true, punctuation: true, headings: true, lists: true, tables: true, captions: true, formatting: true, draft: true, spaces: true },
  rules: [
    { find: "in order to", replace: "to" },
    { find: "utilise", replace: "use" },
  ],
  track: false,
  auto: false,
  autoSeconds: 5,
  ignored: [],
};

export function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return { ...structuredClone(DEFAULTS), ...saved, enabled: { ...DEFAULTS.enabled, ...saved.enabled } };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

/** Returns false when the settings could not be kept. */
export function saveSettings(settings: Settings): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

/** Reads a rules file, and explains what is wrong with a bad one. */
export function parseRules(json: string): Rule[] {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("That file isn't valid JSON.");
  }
  if (!Array.isArray(data)) throw new Error("The file should hold a list of rules.");
  return data.map((r, i) => {
    if (typeof r?.find !== "string" || !r.find.trim() || (r.replace !== undefined && typeof r.replace !== "string")) {
      throw new Error(`Rule ${i + 1} needs a "find" text, and "replace" must be text.`);
    }
    return { find: r.find, replace: r.replace ?? "", matchCase: !!r.matchCase, ...(r.wildcard && { wildcard: true }), ...(r.similar && { similar: true }), ...(typeof r.note === "string" && { note: r.note }) };
  });
}
