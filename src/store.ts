import type { CheckConfig, CheckId, Rule } from "./engine";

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
  figures: true,
};

const everyCheck = (on: boolean) => Object.fromEntries(Object.keys(DEFAULTS.enabled).map((id) => [id, on])) as Record<CheckId, boolean>;

/** Starting points for a kind of writing. They set what is checked, and leave rules and behaviour alone. */
export const PRESETS = {
  formal: { enabled: everyCheck(true), keepQuotes: true, stronger: true, figures: true },
  // Informal words, contractions and long phrases are a narrator's or character's voice; italics often mark thoughts.
  fiction: {
    enabled: { ...everyCheck(true), contractions: false, formal: false, wordy: false, abbreviations: false, tables: false, captions: false, formatting: false },
    keepQuotes: true,
    stronger: false,
    figures: false,
  },
} satisfies Record<string, Partial<Settings>>;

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

export type PresetName = keyof typeof PRESETS;
/** The settings a preset covers. */
export type Checking = Pick<Settings, "enabled" | "keepQuotes" | "stronger" | "figures">;
/** The kind of writing a document was marked as, with any switches changed since. */
export type Profile = Checking & { type: PresetName };

const PROFILE = "wordwise.profile";

export const checking = ({ enabled, keepQuotes, stronger, figures }: Checking): Checking => structuredClone({ enabled, keepQuotes, stronger, figures });

/** Undefined when the document hasn't been marked, so the reader's own settings apply. */
export function loadProfile(): Profile | undefined {
  const store = documentSettings();
  const saved: Profile | null | undefined = store ? store.get(PROFILE) : read<Profile | null>(PROFILE, null);
  if (!saved || !Object.hasOwn(PRESETS, saved.type)) return undefined;
  // A check added since the document was marked takes the preset's setting.
  return { ...saved, enabled: { ...PRESETS[saved.type].enabled, ...saved.enabled } };
}

/** Marks the document, or unmarks it with undefined. Resolves false when that could not be kept. */
export function saveProfile(profile: Profile | undefined): Promise<boolean> {
  const store = documentSettings();
  if (!store) return Promise.resolve(write(PROFILE, profile ?? null));
  if (profile) store.set(PROFILE, profile);
  else store.remove(PROFILE);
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
