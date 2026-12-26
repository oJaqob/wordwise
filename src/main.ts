import { check, listAbbreviations, type CheckId, type Issue, type Occurrence, type Para, type Replacement, type Rule } from "./engine";
import { DemoHost } from "./host/demo";
import { StaleError, type DocumentHost } from "./host/types";
import { WordHost } from "./host/word";
import { DEFAULTS, loadSettings, parseRules, saveSettings } from "./store";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const clone = (id: string) => ($<HTMLTemplateElement>(id).content.cloneNode(true) as DocumentFragment).firstElementChild as HTMLElement;
const part = <T extends HTMLElement = HTMLElement>(root: HTMLElement, selector: string) => root.querySelector<T>(selector)!;

const GROUPS: Record<CheckId, string> = {
  rules: "Your rules",
  hyphenation: "Hyphenation",
  capitalisation: "Capitalisation",
  abbreviations: "Abbreviations",
  tense: "Tense",
  dashes: "Dashes and compounds",
  spelling: "Spelling",
  style: "Style",
  punctuation: "Punctuation",
  headings: "Headings",
  lists: "Lists",
  tables: "Tables",
  captions: "Table and figure titles",
  formatting: "Formatting",
  draft: "Left in the text",
  spaces: "Spaces",
};
const SHOWN = 4;

const settings = loadSettings();
let host: DocumentHost;
let paras: Para[] = [];
let issues: Issue[] = [];
let busy = false;

const say = (text: string) => ($("status").textContent = text);

function save() {
  if (!saveSettings(settings)) say("Your settings can't be saved here, so they'll last until you close this panel.");
}

/** Runs one job against the document at a time, and turns failures into plain words. */
async function work(message: string, job: () => Promise<string | void>) {
  if (busy) return;
  busy = true;
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  say(message);
  let result: string | void;
  try {
    result = await job();
  } catch (error) {
    if (error instanceof StaleError) {
      await scan().catch(() => {});
      result = "The document had changed, so I checked it again. Nothing was altered.";
    } else {
      console.error(error);
      result = "Word couldn't do that. Check that the document can be edited, then try again.";
    }
  }
  busy = false;
  document.querySelectorAll("button").forEach((b) => (b.disabled = false));
  say(result ?? "");
  // Our own changes are not edits to wait on.
  lastSignature = await host.signature().catch(() => lastSignature);
  edited = false;
}

let lastSignature: string | undefined;
let lastEdit = 0;
let edited = false;

/** Re-checks once the document has been left alone for the chosen time after an edit. */
async function watch() {
  if (!settings.auto || busy || !$("modal").hidden) return;
  const now = await host.signature().catch(() => lastSignature);
  if (now === undefined) return;
  if (lastSignature !== undefined && now !== lastSignature) {
    edited = true;
    lastEdit = Date.now();
  }
  lastSignature = now;
  if (edited && Date.now() - lastEdit >= settings.autoSeconds * 1000) {
    edited = false;
    void work("Checking…", async () => {
      await scan();
      return summary();
    });
  }
}

async function scan() {
  paras = await host.read();
  issues = check(paras, settings).filter((i) => !settings.ignored.includes(i.key));
  render();
}

const summary = () =>
  issues.length === 0 ? "Nothing inconsistent found." : `${issues.length} ${issues.length === 1 ? "issue" : "issues"} found.`;

/** Every change made through this panel since it opened, for the list of changes. */
const log: { issue: string; from: string; to: string }[] = [];

function apply(changes: Replacement[], issue: string) {
  return work("Making changes…", async () => {
    await host.replace(changes, settings.track);
    log.push(...changes.map((c) => ({ issue, from: c.at.text, to: c.with })));
    renderReports();
    await scan();
    return `${changes.length} ${changes.length === 1 ? "change" : "changes"} made. ${summary()}`;
  });
}

function render() {
  $("intro").hidden = true;
  const out = $("issues");
  out.replaceChildren();
  const addGroup = (title: string, list: Issue[]) => {
    if (!list.length) return;
    const group = clone("group-template");
    part(group, "h2").textContent = title;
    part(group, ".cards").append(...list.map(card));
    out.append(group);
  };
  for (const id of Object.keys(GROUPS) as CheckId[]) {
    addGroup(GROUPS[id], issues.filter((i) => i.check === id && !i.maybe));
  }
  addGroup("Worth a look", issues.filter((i) => i.maybe));
}

function card(issue: Issue): HTMLElement {
  const el = clone("issue-template");
  part(el, "h3").textContent = issue.title;
  part(el, ".note").textContent = issue.note ?? "";
  let chosen = issue.options[0];
  let all = false;

  const optionBox = part(el, ".options");
  optionBox.hidden = issue.options.length < 2;
  issue.options.forEach((option) => {
    const row = clone("option-template");
    const radio = part<HTMLInputElement>(row, "input");
    radio.name = issue.key;
    radio.checked = option === chosen;
    radio.onchange = () => {
      chosen = option;
      update();
    };
    part(row, ".label").textContent = option.label;
    part(row, ".count").textContent = `(${option.count})`;
    optionBox.append(row);
  });

  const fixAll = part<HTMLButtonElement>(el, ".fix-all");
  const more = part<HTMLButtonElement>(el, ".more");
  more.onclick = () => {
    all = true;
    update();
  };
  part(el, ".ignore").onclick = () => {
    settings.ignored.push(issue.key);
    issues = issues.filter((i) => i !== issue);
    say(summary());
    save();
    render();
    renderIgnored();
  };

  function update() {
    const list = part(el, ".places");
    list.replaceChildren();
    for (const at of all ? issue.occurrences : issue.occurrences.slice(0, SHOWN)) {
      const row = clone("place-template");
      const text = paras[at.para].text;
      const from = Math.max(0, at.start - 28);
      part(row, ".pre").textContent = (from ? "…" : "") + text.slice(from, at.start);
      part(row, "mark").textContent = at.text;
      part(row, ".post").textContent = text.slice(at.end, at.end + 28) + (at.end + 28 < text.length ? "…" : "");
      part(row, ".go").onclick = () => work("", () => host.select(at));
      const within = (chosen?.replacements ?? []).filter((r) => inside(r.at, at));
      const fix = part(row, ".fix");
      fix.hidden = !within.length;
      if (within.length) {
        fix.title = within.length === 1 && within[0].at === at ? `Change to “${within[0].with}”` : `Change to “${chosen?.label}”`;
        fix.onclick = () => apply(within, issue.title);
      }
      list.append(row);
    }
    more.hidden = all || issue.occurrences.length <= SHOWN;
    more.textContent = `Show all ${issue.occurrences.length}`;
    const changes = chosen?.replacements ?? [];
    fixAll.hidden = !changes.length;
    const affected = issue.occurrences.filter((at) => changes.some((r) => inside(r.at, at))).length;
    fixAll.textContent = affected === 1 ? `Change 1 to “${chosen?.label}”` : `Change all ${affected} to “${chosen?.label}”`;
    fixAll.onclick = () => apply(changes, issue.title);
  }
  update();
  return el;
}

/** Whether a replacement lies within a flagged place (headings and lists change words inside the flagged text). */
const inside = (r: Occurrence, at: Occurrence) => r.para === at.para && r.start >= at.start && r.end <= at.end;

function renderIgnored() {
  const n = settings.ignored.length;
  $("ignored-count").textContent = n ? `${n} ignored on this device, in every document.` : "None.";
  $("clear-ignored").hidden = !n;
}

function openRuleModal(rule: Rule | undefined, onSaved: () => void) {
  const modal = $("modal");
  const find = $<HTMLInputElement>("rule-find");
  const replace = $<HTMLInputElement>("rule-replace");
  const matchCase = $<HTMLInputElement>("rule-case");
  const wild = $<HTMLInputElement>("rule-wild");
  const similar = $<HTMLInputElement>("rule-similar");
  const error = $("rule-error");
  const opener = document.activeElement as HTMLElement | null;
  $("modal-title").textContent = rule ? "Edit rule" : "Add rule";
  find.value = rule?.find ?? "";
  replace.value = rule?.replace ?? "";
  matchCase.checked = !!rule?.matchCase;
  wild.checked = !!rule?.wildcard;
  similar.checked = !!rule?.similar;
  error.hidden = true;
  $("rule-confirm").hidden = true;
  $("rule-actions").hidden = false;
  $("rule-remove").hidden = !rule;

  const close = () => {
    modal.hidden = true;
    document.removeEventListener("keydown", keys, true);
    modal.onmousedown = null;
    opener?.focus();
  };
  const keys = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") {
      const items = [...modal.querySelectorAll<HTMLElement>("input, button")].filter((x) => x.offsetParent !== null);
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };
  document.addEventListener("keydown", keys, true);
  modal.onmousedown = (event) => {
    if (event.target === modal) close();
  };
  $<HTMLFormElement>("rule-form").onsubmit = (event) => {
    event.preventDefault();
    if (!find.value.trim()) {
      error.hidden = false;
      find.focus();
      return;
    }
    const values = { find: find.value, replace: replace.value, matchCase: matchCase.checked, wildcard: wild.checked, similar: similar.checked };
    if (rule) Object.assign(rule, values);
    else settings.rules.push(values);
    save();
    close();
    onSaved();
  };
  $("rule-cancel").onclick = close;
  $("rule-remove").onclick = () => {
    $("rule-actions").hidden = true;
    $("rule-confirm").hidden = false;
    $("rule-confirm-no").focus();
  };
  $("rule-confirm-no").onclick = () => {
    $("rule-confirm").hidden = true;
    $("rule-actions").hidden = false;
    $("rule-remove").focus();
  };
  $("rule-confirm-yes").onclick = () => {
    if (rule) settings.rules.splice(settings.rules.indexOf(rule), 1);
    save();
    close();
    onSaved();
  };
  modal.hidden = false;
  find.focus();
}

function renderRules() {
  $("rules").replaceChildren(
    ...settings.rules.map((rule) => {
      const el = clone("rule-template");
      part(el, ".find-text").textContent = rule.find;
      part(el, ".use-text").textContent = rule.replace || "flag only";
      part(el, ".use-text").classList.toggle("soft", !rule.replace);
      part(el, ".summary").onclick = () => openRuleModal(rule, renderRules);
      return el;
    }),
  );
}

function renderReports() {
  $("log-count").textContent = log.length ? `${log.length} ${log.length === 1 ? "change" : "changes"} made since this panel opened.` : "No changes made yet.";
}

function setUpReports() {
  renderReports();
  $("insert-abbreviations").onclick = () =>
    work("Adding the table…", async () => {
      const found = listAbbreviations(await host.read());
      if (!found.length) return "No abbreviations are spelled out in the document, so there is nothing to list.";
      await host.insertTable([["Abbreviation", "Meaning"], ...found.map((a) => [a.abbr, a.long])]);
      return `Added a table of ${found.length} ${found.length === 1 ? "abbreviation" : "abbreviations"} at your cursor.`;
    });
  $("insert-log").onclick = () =>
    work("Adding the list…", async () => {
      if (!log.length) return "No changes have been made yet.";
      await host.insertTable([["Change", "From", "To"], ...log.map((l) => [l.issue, l.from, l.to])]);
      return `Added a list of ${log.length} ${log.length === 1 ? "change" : "changes"} at your cursor.`;
    });
}

function setUpSettings() {
  document.querySelectorAll<HTMLInputElement>("[data-check]").forEach((box) => {
    const id = box.dataset.check as CheckId;
    box.checked = !!settings.enabled[id];
    box.onchange = () => {
      settings.enabled[id] = box.checked;
      save();
    };
  });
  const track = $<HTMLInputElement>("track");
  track.checked = settings.track;
  track.onchange = () => {
    settings.track = track.checked;
    save();
  };
  document.querySelectorAll<HTMLInputElement>('input[name="oxford"]').forEach((radio) => {
    radio.checked = radio.value === (settings.oxford ?? "");
    radio.onchange = () => {
      settings.oxford = radio.value ? (radio.value as "always" | "never") : undefined;
      save();
    };
  });
  const auto = $<HTMLInputElement>("auto");
  const seconds = $<HTMLInputElement>("auto-seconds");
  auto.checked = settings.auto;
  seconds.value = String(settings.autoSeconds);
  seconds.disabled = !settings.auto;
  auto.onchange = () => {
    settings.auto = auto.checked;
    seconds.disabled = !auto.checked;
    edited = false;
    save();
  };
  seconds.onchange = () => {
    const n = Math.round(Number(seconds.value));
    settings.autoSeconds = Number.isFinite(n) ? Math.min(60, Math.max(2, n)) : DEFAULTS.autoSeconds;
    seconds.value = String(settings.autoSeconds);
    save();
  };
  $("add-rule").onclick = () => openRuleModal(undefined, renderRules);
  const share = $("share");
  const shareToggle = $("share-toggle");
  shareToggle.onclick = () => {
    share.hidden = !share.hidden;
    shareToggle.setAttribute("aria-expanded", String(!share.hidden));
  };
  const file = $<HTMLInputElement>("import-file");
  $("import").onclick = () => file.click();
  file.onchange = async () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    try {
      const incoming = parseRules(await chosen.text());
      const names = new Set(incoming.map((r) => r.find.toLowerCase()));
      settings.rules = [...settings.rules.filter((r) => !names.has(r.find.toLowerCase())), ...incoming];
      say(`${incoming.length} ${incoming.length === 1 ? "rule" : "rules"} imported.`);
      save();
      renderRules();
    } catch (error) {
      say((error as Error).message);
    }
    file.value = "";
  };
  $("export").onclick = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(settings.rules, null, 2)], { type: "application/json" }));
    link.download = "samewise-rules.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  $("clear-ignored").onclick = () => {
    settings.ignored = [];
    save();
    renderIgnored();
    say("Ignored issues will show at the next check.");
  };
  renderRules();
  renderIgnored();
}

function show(view: "issues" | "settings") {
  for (const name of ["issues", "settings"] as const) {
    $(`view-${name}`).hidden = name !== view;
    $(`tab-${name}`).setAttribute("aria-pressed", String(name === view));
  }
}

function setTheme() {
  const office = typeof Office === "undefined" ? undefined : Office.context?.officeTheme?.bodyBackgroundColor;
  const rgb = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(office ?? "");
  const dark = rgb
    ? rgb.slice(1).reduce((sum, h) => sum + parseInt(h, 16), 0) < 384
    : matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle("dark", dark);
}

function start(inWord: boolean) {
  setTheme();
  setUpSettings();
  setUpReports();
  $("tab-issues").onclick = () => show("issues");
  $("tab-settings").onclick = () => show("settings");
  if (inWord && !Office.context.requirements.isSetSupported("WordApi", "1.4")) {
    say("This version of Word is too old for Samewise. Try Word on the web or Microsoft 365.");
    $<HTMLButtonElement>("run").hidden = true;
    return;
  }
  host = inWord ? new WordHost() : new DemoHost();
  if (!inWord) say("Preview with sample text. Open this from Word to check a real document.");
  setInterval(() => void watch(), 2000);
  $("run").onclick = () => {
    show("issues");
    void work("Checking…", async () => {
      await scan();
      return summary();
    });
  };
}

if (typeof Office === "undefined") start(false);
else void Office.onReady((info) => start(info.host === Office.HostType.Word));
