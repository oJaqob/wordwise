import type { CheckConfig, Rule } from "./engine";

/** Settings stay in this browser (or Word's own web view). Storage can be blocked, so every call is guarded. */
export interface Settings extends CheckConfig {
  /** How fixes appear in Word. Unset until the user is asked, at the first fix. */
  changes?: "tracked" | "direct";
  auto: boolean;
  autoSeconds: number;
}

const KEY = "wordwise.settings";
/** The app was called Samewise: what it saved under that name is still read, so nothing is lost. */
const legacy = (key: string) => key.replace(/^wordwise\./, "samewise.");

export const DEFAULTS: Settings = {
  enabled: { grammar: true, hyphenation: true, capitalisation: true, abbreviations: true, tense: true, rules: true, dashes: true, dates: true, commas: true, contractions: false, formal: false, wordy: false, spelling: true, style: true, punctuation: true, headings: true, lists: true, tables: true, captions: true, formatting: true, draft: true, spaces: true },
  rules: [
    { find: "in order to", replace: "to" },
    { find: "utilise", replace: "use" },
  ],
  auto: false,
  autoSeconds: 5,
  keepQuotes: true,
  stronger: false,
};

const read = <T>(key: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? localStorage.getItem(legacy(key)) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    localStorage.removeItem(legacy(key));
    return true;
  } catch {
    return false;
  }
};

export function loadSettings(): Settings {
  // Ignored issues used to be kept here for every document; they now live in each document.
  const { ignored: _old, track, ...saved } = read<Partial<Settings> & { ignored?: unknown; track?: boolean }>(KEY, {});
  // Track Changes used to be a switch. On was a choice; off was only the default, so those users are still asked.
  if (track) saved.changes ??= "tracked";
  return { ...structuredClone(DEFAULTS), ...saved, enabled: { ...DEFAULTS.enabled, ...saved.enabled } };
}

/** Returns false when the settings could not be kept. */
export const saveSettings = (settings: Settings): boolean => write(KEY, settings);

/** Word keeps a document's own settings inside the file; outside Word there is no document. */
const documentSettings = () => (typeof Office !== "undefined" ? Office.context?.document?.settings : undefined);
const IGNORED = "wordwise.ignored";

/** Ignored issues belong to the document they were ignored in, and travel with it. */
export function loadIgnored(): string[] {
  const store = documentSettings();
  const inDocument = store?.get(IGNORED) ?? store?.get(legacy(IGNORED));
  return Array.isArray(inDocument) ? inDocument : documentSettings() ? [] : read(IGNORED, []);
}

/** Resolves false when the list could not be kept. */
export function saveIgnored(keys: string[]): Promise<boolean> {
  const store = documentSettings();
  if (!store) return Promise.resolve(write(IGNORED, keys));
  store.set(IGNORED, keys);
  return new Promise((resolve) => store.saveAsync((result) => resolve(result.status === Office.AsyncResultStatus.Succeeded)));
}

/** A change made from Wordwise, for the log. `doc` tells documents apart, so each shows only its own. */
export interface LogEntry {
  at: string;
  doc: string;
  issue: string;
  from: string;
  to: string;
  where?: string;
}
const LOG = "wordwise.log";
const LOG_LIMIT = 500;

export const loadLog = (): LogEntry[] => read<LogEntry[]>(LOG, []);
/** Keeps the newest entries, and returns false when the log could not be kept. */
export const saveLog = (entries: LogEntry[]) => write(LOG, entries.slice(-LOG_LIMIT));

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
