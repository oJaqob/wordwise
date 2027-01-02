import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULTS, PRESETS, loadIgnored, loadLog, loadProfile, loadSettings, saveProfile, saveIgnored, saveLog, saveSettings, type LogEntry } from "../src/store";

function fakeStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.stubGlobal("localStorage", fakeStorage());
});

describe("settings", () => {
  it("drops ignored issues saved by older versions, which now live in each document", () => {
    localStorage.setItem("wordwise.settings", JSON.stringify({ ignored: ["a"], track: true }));
    const settings = loadSettings();
    expect(settings).not.toHaveProperty("ignored");
    expect(settings.changes).toBe("tracked");
    expect(settings.keepQuotes).toBe(DEFAULTS.keepQuotes);
    expect(settings.stronger).toBe(false);
  });

  it("keeps settings saved under the old name, and moves them on the next save", () => {
    localStorage.setItem("samewise.settings", JSON.stringify({ track: true }));
    expect(loadSettings().changes).toBe("tracked");
    saveSettings({ ...loadSettings(), auto: true });
    expect(localStorage.getItem("samewise.settings")).toBeNull();
    expect(loadSettings()).toMatchObject({ changes: "tracked", auto: true });
  });

  it("asks how to show changes when Track Changes was left off", () => {
    localStorage.setItem("wordwise.settings", JSON.stringify({ track: false }));
    expect(loadSettings().changes).toBeUndefined();
  });

  it("has a formal preset with every check on, and a fiction one that keeps the writer's voice", () => {
    expect(Object.keys(PRESETS.formal.enabled).sort()).toEqual(Object.keys(DEFAULTS.enabled).sort());
    expect(Object.values(PRESETS.formal.enabled).every(Boolean)).toBe(true);
    expect(PRESETS.fiction.enabled).toMatchObject({ grammar: true, spelling: true, contractions: false, formal: false, wordy: false });
  });

  it("remembers what a document was marked as, and forgets when unmarked", async () => {
    await saveProfile({ type: "fiction", ...PRESETS.fiction, enabled: { ...PRESETS.fiction.enabled, tables: true } });
    expect(loadProfile()).toMatchObject({ type: "fiction", enabled: { tables: true, contractions: false } });
    await saveProfile(undefined);
    expect(loadProfile()).toBeUndefined();
  });

  it("falls back to the defaults when the saved settings are unreadable", () => {
    localStorage.setItem("wordwise.settings", "{not json");
    expect(loadSettings()).toEqual(DEFAULTS);
  });
});

describe("change log", () => {
  const entry = (n: number): LogEntry => ({ at: String(n), doc: "d", issue: "Hyphenation", from: "e-mail", to: "email" });

  it("keeps only the most recent 500 changes", () => {
    saveLog(Array.from({ length: 510 }, (_, n) => entry(n)));
    const log = loadLog();
    expect(log).toHaveLength(500);
    expect(log[0].at).toBe("10");
    expect(log.at(-1)?.at).toBe("509");
  });
});

describe("ignored issues", () => {
  it("are saved in the document when running in Word", async () => {
    const values = new Map<string, unknown>();
    const settings = {
      get: (key: string) => values.get(key),
      set: (key: string, value: unknown) => void values.set(key, value),
      saveAsync: (done: (result: { status: string }) => void) => done({ status: "succeeded" }),
    };
    vi.stubGlobal("Office", { context: { document: { settings } }, AsyncResultStatus: { Succeeded: "succeeded" } });
    expect(await saveIgnored(["x"])).toBe(true);
    expect(loadIgnored()).toEqual(["x"]);
    expect(localStorage.getItem("wordwise.ignored")).toBeNull();
  });

  it("read a document's list saved under the old name", () => {
    vi.stubGlobal("Office", { context: { document: { settings: { get: (k: string) => (k === "samewise.ignored" ? ["kept"] : undefined) } } } });
    expect(loadIgnored()).toEqual(["kept"]);
  });

  it("start empty for a document that has none, even if this device has old ones", () => {
    localStorage.setItem("wordwise.ignored", JSON.stringify(["old"]));
    vi.stubGlobal("Office", { context: { document: { settings: { get: () => undefined } } } });
    expect(loadIgnored()).toEqual([]);
  });
});
