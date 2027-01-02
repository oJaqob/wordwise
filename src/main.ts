import { check, listAbbreviations, type CheckId, type Issue, type Occurrence, type Para, type Replacement, type Rule } from "./engine";
import { DemoHost } from "./host/demo";
import { StaleError, type DocumentHost } from "./host/types";
import { WordHost } from "./host/word";
import { grammarIssues } from "./grammar";
import { DEFAULTS, PRESETS, checking, loadIgnored, loadLog, loadProfile, loadSettings, parseRules, saveIgnored, saveLog, saveProfile, saveSettings, type LogEntry, type PresetName } from "./store";
import { CHECKS, partName } from "./ui/checks";
import { hydrateIcons, icon, type IconName } from "./ui/icons";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const clone = (id: string) => {
  const el = ($<HTMLTemplateElement>(id).content.cloneNode(true) as DocumentFragment).firstElementChild as HTMLElement;
  hydrateIcons(el);
  return el;
};
const part = <T extends HTMLElement = HTMLElement>(root: HTMLElement, selector: string) => root.querySelector<T>(selector)!;
const plural = (n: number, one: string, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`;
const number = (n: number) => n.toLocaleString();

const SHOWN = 4;
const VIEWS = ["issues", "log", "settings"] as const;
type View = (typeof VIEWS)[number];

const settings = loadSettings();
/** Set when this document is marked as a kind of writing; `own` then holds the settings used everywhere else. */
let profile: PresetName | undefined;
let own = checking(settings);
let host: DocumentHost;
let docKey = "";
let ignored: string[] = [];
let paras: Para[] = [];
let issues: Issue[] = [];
/** Whether this panel has found anything since it opened, so a clean result can say it was fixed. */
let hadIssues = false;
let stats = "";
let busy = false;

let queued: string[] = [];

/** Tells screen readers something. Messages made close together are read as one, so none overwrites another. */
function announce(text: string) {
  const region = $("announcer");
  if (!queued.length) {
    // Emptied first, so that saying the same thing twice is still a change.
    region.textContent = "";
    setTimeout(() => {
      region.textContent = queued.join(" ");
      queued = [];
    }, 100);
  }
  queued.push(/[.!?…]$/.test(text) ? text : `${text}.`);
}

/** Puts focus back on the tab in view, for when the control that had it has gone. */
const focusTab = () => document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();

/**
 * Says something out of the way. A warning, or a message with an action such as undo, stays until it is closed.
 * Others go after a few seconds, but not while the pointer or focus is on them.
 */
function toast(text: string, options: { icon?: IconName; id?: string; action?: { label: string; run: () => void } } = {}) {
  const shelf = $("toasts");
  if (options.id) shelf.querySelector(`[data-id="${options.id}"]`)?.remove();
  const el = document.createElement("div");
  el.className = "toast";
  if (options.id) el.dataset.id = options.id;
  if (options.icon) el.insertAdjacentHTML("beforeend", icon(options.icon));
  const words = document.createElement("span");
  words.textContent = text;
  el.append(words);
  const stays = !!options.action || options.icon === "warning";
  const dismiss = () => {
    const focused = el.contains(document.activeElement);
    el.remove();
    if (focused) focusTab();
  };
  const addButton = (label: string, className: string, run: () => void) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `cursor-pointer rounded-control px-1.5 py-0.5 ${className}`;
    button.innerHTML = label;
    button.onclick = () => {
      dismiss();
      run();
    };
    el.append(button);
    return button;
  };
  if (options.action) addButton("", "ml-auto font-semibold underline", options.action.run).textContent = options.action.label;
  if (stays) addButton(icon("dismiss"), options.action ? "flex-none" : "ml-auto flex-none", () => {}).setAttribute("aria-label", "Close message");
  else {
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => (timer = setTimeout(() => (el.matches(":hover, :focus-within") ? wait() : el.remove()), 5000));
    wait();
    el.onpointerenter = () => clearTimeout(timer);
    el.onpointerleave = () => {
      clearTimeout(timer);
      wait();
    };
  }
  shelf.append(el);
  // The oldest passing message makes way first, so one waiting on an answer isn't lost.
  while (shelf.children.length > 3) (shelf.querySelector("[data-passing]") ?? shelf.firstElementChild)?.remove();
  if (!stays) el.dataset.passing = "";
  announce(options.action ? `${text}. ${options.action.label} is available in messages` : text);
}

function save() {
  if (keepSettings()) toast("Saved", { icon: "checkmark", id: "saved" });
  else toast("Settings can't be kept here, so they'll last until you close this panel.", { icon: "warning", id: "saved" });
}

/** Runs one job against the document at a time, and turns failures into plain words. */
async function work(job: () => Promise<string | void>, { quiet = false } = {}) {
  if (busy) return;
  busy = true;
  // Disabling a button, or rebuilding the list, drops focus; remember where it was.
  const focused = document.activeElement as HTMLElement | null;
  const at = cardIndex(focused);
  const actions = quiet ? [] : [...document.querySelectorAll<HTMLButtonElement>("main button, #run")].filter((b) => !b.disabled);
  actions.forEach((b) => (b.disabled = true));
  let result: string | void = undefined;
  try {
    result = await job();
  } catch (error) {
    if (error instanceof StaleError) {
      await scan().catch(() => {});
      result = "The document changed, so Wordwise checked it again. Nothing was altered.";
    } else {
      console.error(error);
      toast("Word couldn't do that. Check the document can be edited, then try again.", { icon: "warning" });
    }
  }
  busy = false;
  actions.forEach((b) => (b.disabled = false));
  if (result) toast(result, { id: "result" });
  if (focused && focused !== document.body && (!document.activeElement || document.activeElement === document.body)) {
    if (focused.isConnected && focused.offsetParent) focused.focus();
    else if (at >= 0) focusCard(at);
    else focusTab();
  }
  // Our own changes are not edits to wait on.
  lastSignature = await host.signature().catch(() => lastSignature);
  edited = false;
}

const cards = () => [...document.querySelectorAll<HTMLElement>("#issues .issue")];
const cardIndex = (el: Element | null) => cards().findIndex((c) => c.contains(el));

/** Moves focus to the issue now at this place in the list, or to the all-clear when there are none. */
function focusCard(index: number) {
  const list = cards();
  (list.length ? part(list[Math.min(index, list.length - 1)], "h3") : $("done-title")).focus();
}

let lastSignature: string | undefined;
let lastEdit = 0;
let edited = false;

/** Re-checks once the document has been left alone for the chosen time after an edit. */
async function watch() {
  if (!settings.auto || busy || !$("modal").hidden || !$("how").hidden) return;
  const now = await host.signature().catch(() => lastSignature);
  if (now === undefined) return;
  if (lastSignature !== undefined && now !== lastSignature) {
    edited = true;
    lastEdit = Date.now();
  }
  lastSignature = now;
  if (edited && Date.now() - lastEdit >= settings.autoSeconds * 1000) {
    edited = false;
    void work(() => scan(), { quiet: true });
  }
}

/** Reads and checks the document. Skeletons stand in for the results only when there are none on screen yet. */
async function scan({ loading = false } = {}) {
  const started = performance.now();
  const before = issues.length;
  if (loading) {
    announce("Checking the document");
    $("run-label").textContent = "Checking…";
    $("intro").hidden = $("done").hidden = $("summary").hidden = true;
    $("issues").replaceChildren();
    $("loading").hidden = false;
  }
  try {
    paras = await host.read();
    const found = check(paras, settings);
    if (settings.enabled.grammar) {
      try {
        found.push(...(await grammarIssues(paras, settings)));
      } catch {
        toast("Grammar couldn't be checked this time. The other checks still ran.", { icon: "warning", id: "grammar" });
      }
    }
    issues = found.filter((i) => !ignored.includes(i.key)).sort((a, b) => Number(a.maybe) - Number(b.maybe));
  } catch (error) {
    if (loading) announce("The check didn't finish");
    throw error;
  } finally {
    $("loading").hidden = true;
    $("run-label").textContent = "Check document";
  }
  stats = describeScan(performance.now() - started);
  render();
  // A check you asked for is always reported; one in the background only when the count moves.
  if (loading || issues.length !== before) announce(outcome());
}

/** "12 issues, 2 worth a look", or the all-clear. */
function outcome() {
  const maybe = issues.filter((i) => i.maybe).length;
  if (!issues.length) return `No issues. ${$("done-title").textContent}`;
  return `${plural(issues.length, "issue")}${maybe ? `, ${number(maybe)} worth a look` : ""}`;
}

/** "2,431 words · 3 footnotes · 1 comment · 0.4 s" */
function describeScan(ms: number) {
  const words = paras.reduce((n, p) => n + (p.text.match(/\S+/g)?.length ?? 0), 0);
  const parts = new Map<string, number>();
  for (const p of paras) if (p.part) parts.set(p.part.kind, Math.max(parts.get(p.part.kind) ?? 0, p.part.n));
  const names: Record<string, string> = { header: "header", footer: "footer", footnote: "footnote", endnote: "endnote", comment: "comment", textbox: "text box" };
  return [plural(words, "word"), ...[...parts].map(([kind, n]) => plural(n, names[kind])), ms < 100 ? "under 0.1 s" : `${(ms / 1000).toLocaleString(undefined, { maximumFractionDigits: 1, minimumFractionDigits: 1 })} s`].join(" · ");
}

const CLEAN: [string, string][] = [
  ["Spotless.", "Not a single inconsistency in sight."],
  ["Everything matches.", "Every hyphen, capital and number agrees with itself."],
  ["Consistent from top to bottom.", "Nothing to change. Your readers will never know how hard that was."],
  ["All in order.", "Wordwise looked everywhere and couldn't find a thing to fix."],
];

function render() {
  $("intro").hidden = true;
  const count = $("issue-count");
  count.hidden = !issues.length;
  count.textContent = number(issues.length);
  $("done").hidden = issues.length > 0;
  $("summary").hidden = !issues.length;
  if (issues.length) hadIssues = true;
  if (!issues.length) {
    const [title, text] = hadIssues ? ["That's the lot.", "Everything is fixed or ignored. Nicely done."] : CLEAN[Math.floor(Math.random() * CLEAN.length)];
    $("done-title").textContent = title;
    $("done-text").textContent = text;
    $("done-stats").textContent = `Checked ${stats}`;
  } else {
    $("summary").textContent = `${outcome()} · ${stats}`;
  }
  const out = $("issues");
  out.replaceChildren();
  const addGroup = (title: string, iconName: IconName, list: Issue[]) => {
    if (!list.length) return;
    const group = clone("group-template");
    part(group, ".group-icon").innerHTML = icon(iconName);
    part(group, ".group-title").textContent = title;
    part(group, ".group-count").textContent = number(list.length);
    part(group, ".cards").append(...list.map(card));
    out.append(group);
  };
  for (const c of CHECKS) addGroup(c.label, c.icon, issues.filter((i) => i.check === c.id && !i.maybe));
  addGroup("Worth a look", "lightbulb", issues.filter((i) => i.maybe));
}

/** What a change was, in words, and where it was made, for the log. */
function record(changes: Replacement[], issue: string) {
  const now = new Date().toISOString();
  const entries: LogEntry[] = changes.map((c) => {
    const where = paras[c.at.para]?.part;
    return { at: now, doc: docKey, issue, from: c.at.text, to: c.with, ...(where && { where: partName(where).label }) };
  });
  if (!saveLog([...loadLog(), ...entries])) toast("The log can't be kept here.", { icon: "warning" });
  renderLog();
}

/** `places` is how many flagged places the changes cover, which can be fewer than the words changed. */
function apply(changes: Replacement[], issue: string, places: number) {
  if (!settings.changes) return askHowToShow(() => void apply(changes, issue, places));
  return work(async () => {
    await host.replace(changes, settings.changes === "tracked");
    record(changes, issue);
    // A contents table copies headings and captions, and only Word can refresh it.
    const contents = paras.some((p) => p.contents) && changes.some((c) => paras[c.at.para]?.heading || paras[c.at.para]?.caption);
    await scan();
    if (contents) toast("Update the table of contents in Word to show the new wording.", { icon: "info" });
    return `Fixed ${plural(places, "place")}`;
  });
}

/** Formal words and wordy phrases are changed without a click when checking by hand; the log lists each one. */
function changeWording() {
  const found = issues.filter((i) => i.check === "formal" || i.check === "wordy");
  const changes = found.flatMap((i) => i.options[0].replacements);
  if (changes.length) void apply(changes, "Formal words and wordy phrases", changes.length);
}

/** Asked once, before the first fix; the answer can be changed in Settings. */
function askHowToShow(then: () => void) {
  const close = openDialog($("how"), $("how-tracked"));
  const choose = (changes: "tracked" | "direct") => () => {
    settings.changes = changes;
    save();
    showChanges();
    close();
    then();
  };
  $("how-tracked").onclick = choose("tracked");
  $("how-direct").onclick = choose("direct");
  $("how-cancel").onclick = close;
}

function showChanges() {
  document.querySelectorAll<HTMLInputElement>('input[name="changes"]').forEach((radio) => (radio.checked = radio.value === (settings.changes ?? "tracked")));
}

let cardCount = 0;

function card(issue: Issue): HTMLElement {
  const el = clone("issue-template");
  part(el, "h3").textContent = issue.title;
  part(el, ".note").textContent = issue.note ?? "";
  let chosen = issue.options[0];
  let all = false;
  const name = `issue-${++cardCount}`;

  const optionBox = part(el, ".options");
  optionBox.hidden = issue.options.length < 2;
  const choices = part(optionBox, ".segmented");
  issue.options.forEach((option) => {
    const row = clone("option-template");
    const radio = part<HTMLInputElement>(row, "input");
    radio.name = name;
    radio.checked = option === chosen;
    radio.onchange = () => {
      chosen = option;
      update();
    };
    part(row, ".label").textContent = option.label;
    part(row, ".count").textContent = option.count ? number(option.count) : "";
    choices.append(row);
  });

  const fixAll = part<HTMLButtonElement>(el, ".fix-all");
  const more = part<HTMLButtonElement>(el, ".more");
  more.onclick = () => {
    all = true;
    update();
    el.querySelectorAll<HTMLElement>(".places .go")[SHOWN]?.focus();
  };
  part(el, ".ignore").onclick = () => {
    const keep = (list: string[]) => {
      ignored = list;
      void saveIgnored(ignored).then((ok) => ok || toast("Word couldn't save that in the document.", { icon: "warning" }));
    };
    const index = cardIndex(el);
    keep([...ignored, issue.key]);
    issues = issues.filter((i) => i !== issue);
    render();
    renderIgnored();
    focusCard(index);
    toast("Ignored in this document", {
      icon: "eyeOff",
      action: {
        label: "Undo",
        run: () => {
          keep(ignored.filter((k) => k !== issue.key));
          void work(() => scan());
          renderIgnored();
        },
      },
    });
  };

  function update() {
    const list = part(el, ".places");
    list.replaceChildren();
    const changes = chosen?.replacements ?? [];
    // Only the places the chosen option will change; a card with nothing to apply lists everything it flagged.
    const affectedAt = changes.length ? issue.occurrences.filter((at) => changes.some((r) => inside(r.at, at))) : issue.occurrences;
    for (const at of all ? affectedAt : affectedAt.slice(0, SHOWN)) {
      const row = clone("place-template");
      const para = paras[at.para];
      const text = para.text;
      const from = Math.max(0, at.start - 28);
      if (para.part) {
        const where = part(row, ".where");
        const { label, icon: partIcon } = partName(para.part);
        where.innerHTML = icon(partIcon);
        where.append(label);
        where.hidden = false;
      }
      part(row, ".pre").textContent = (from ? "…" : "") + text.slice(from, at.start);
      part(row, "mark").textContent = at.text;
      part(row, ".post").textContent = text.slice(at.end, at.end + 28) + (at.end + 28 < text.length ? "…" : "");
      part(row, ".go").onclick = () => work(() => host.select(at), { quiet: true });
      const within = (chosen?.replacements ?? []).filter((r) => inside(r.at, at));
      const fix = part<HTMLButtonElement>(row, ".fix");
      fix.hidden = !within.length;
      if (within.length) {
        const to = within.length === 1 && within[0].at === at ? within[0].with : chosen!.label;
        fix.title = to ? `Change to “${to}”` : "Remove";
        // Begins with the button's own word, so that saying "Fix" to voice control finds it.
        fix.setAttribute("aria-label", `Fix ${at.text}: ${to ? `change to “${to}”` : "remove"}`);
        fix.onclick = () => apply(within, issue.title, 1);
      }
      list.append(row);
    }
    more.hidden = all || affectedAt.length <= SHOWN;
    more.textContent = `Show all ${number(affectedAt.length)}`;
    fixAll.hidden = !changes.length;
    const affected = changes.length ? affectedAt.length : 0;
    const label = part(el, ".fix-all-label");
    label.textContent = !chosen?.action
      ? `Change ${number(affected)} to “${chosen?.label}”`
      : affected > 1
        ? `${chosen.label}: ${number(affected)} places`
        : chosen.label;
    fixAll.title = label.textContent;
    fixAll.onclick = () => apply(changes, issue.title, affected);
  }
  update();
  return el;
}

/** Whether a replacement lies within a flagged place (headings and lists change words inside the flagged text). */
const inside = (r: Occurrence, at: Occurrence) => r.para === at.para && r.start >= at.start && r.end <= at.end;

function renderIgnored() {
  const n = ignored.length;
  $("ignored-count").textContent = n ? `${plural(n, "issue")} ignored in this document.` : "Nothing ignored in this document.";
  $("clear-ignored").hidden = !n;
}

/** Shows a modal, keeps focus inside it, and closes it on Escape or a click outside. */
function openDialog(overlay: HTMLElement, first: HTMLElement) {
  const opener = document.activeElement as HTMLElement | null;
  const close = () => {
    overlay.hidden = true;
    document.removeEventListener("keydown", keys, true);
    overlay.onmousedown = null;
    if (opener?.isConnected) opener.focus();
  };
  const keys = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") {
      const items = [...overlay.querySelectorAll<HTMLElement>("input, button")].filter((x) => x.offsetParent !== null);
      const [head, tail] = [items[0], items[items.length - 1]];
      if (event.shiftKey && document.activeElement === head) {
        event.preventDefault();
        tail.focus();
      } else if (!event.shiftKey && document.activeElement === tail) {
        event.preventDefault();
        head.focus();
      }
    }
  };
  document.addEventListener("keydown", keys, true);
  overlay.onmousedown = (event) => {
    if (event.target === overlay) close();
  };
  overlay.hidden = false;
  first.focus();
  return close;
}

/** Asks before something that can't be undone. */
function confirmFirst(title: string, text: string, yes: string, run: () => void) {
  $("confirm-title").textContent = title;
  $("confirm-text").textContent = text;
  const accept = $("confirm-yes");
  accept.textContent = yes;
  const close = openDialog($("confirm"), $("confirm-no"));
  $("confirm-no").onclick = close;
  accept.onclick = () => {
    close();
    run();
  };
}

function openRuleModal(rule: Rule | undefined) {
  const find = $<HTMLInputElement>("rule-find");
  const replace = $<HTMLInputElement>("rule-replace");
  const matchCase = $<HTMLInputElement>("rule-case");
  const wild = $<HTMLInputElement>("rule-wild");
  const similar = $<HTMLInputElement>("rule-similar");
  const error = $("rule-error");
  $("modal-title").textContent = rule ? "Edit rule" : "Add rule";
  find.value = rule?.find ?? "";
  replace.value = rule?.replace ?? "";
  matchCase.checked = !!rule?.matchCase;
  wild.checked = !!rule?.wildcard;
  similar.checked = !!rule?.similar;
  error.hidden = true;
  find.removeAttribute("aria-invalid");
  $("rule-confirm").hidden = true;
  $("rule-actions").hidden = false;
  $("rule-remove").hidden = !rule;
  const close = openDialog($("modal"), find);
  const done = (message: string) => {
    if (keepSettings()) toast(message, { icon: "checkmark", id: "saved" });
    else save();
    close();
    renderRules();
    // The rule's own row has been rebuilt.
    if (!document.activeElement || document.activeElement === document.body) $("add-rule").focus();
  };

  $<HTMLFormElement>("rule-form").onsubmit = (event) => {
    event.preventDefault();
    if (!find.value.trim()) {
      error.hidden = false;
      find.setAttribute("aria-invalid", "true");
      find.focus();
      return;
    }
    const values = { find: find.value, replace: replace.value, matchCase: matchCase.checked, wildcard: wild.checked, similar: similar.checked };
    if (rule) Object.assign(rule, values);
    else settings.rules.push(values);
    done(rule ? "Rule saved" : "Rule added");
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
    done("Rule removed");
  };
}

function renderRules() {
  const box = $("rules");
  box.hidden = !settings.rules.length;
  box.replaceChildren(
    ...settings.rules.map((rule) => {
      const el = clone("rule-template");
      part(el, ".find-text").textContent = rule.find;
      part(el, ".use-text").textContent = rule.replace || "flag only";
      part(el, ".use-text").classList.toggle("text-soft", !rule.replace);
      el.onclick = () => openRuleModal(rule);
      return el;
    }),
  );
}

const mine = () => loadLog().filter((e) => e.doc === docKey);

function renderLog() {
  const entries = mine().reverse();
  $("log-empty").hidden = entries.length > 0;
  $("log-tools").hidden = !entries.length;
  $("log-summary").textContent = `${plural(entries.length, "change")} in this document`;
  const days = new Map<string, LogEntry[]>();
  for (const e of entries) {
    const day = new Date(e.at).toDateString();
    days.set(day, [...(days.get(day) ?? []), e]);
  }
  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - 864e5).toDateString();
  $("log-list").replaceChildren(
    ...[...days].map(([day, list]) => {
      const section = clone("log-day-template");
      part(section, "h2").textContent =
        day === today ? "Today" : day === yesterday ? "Yesterday" : new Date(day).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
      part(section, "ol").append(
        ...list.map((e) => {
          const row = clone("log-entry-template");
          const time = part<HTMLTimeElement>(row, "time");
          time.dateTime = e.at;
          time.textContent = new Date(e.at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
          part(row, ".log-issue").textContent = e.issue;
          if (e.where) {
            const where = part(row, ".where");
            where.textContent = e.where;
            where.hidden = false;
          }
          part(row, "del").textContent = e.from;
          const to = part(row, "ins");
          to.textContent = e.to || "removed";
          to.classList.toggle("text-soft", !e.to);
          return row;
        }),
      );
      return section;
    }),
  );
}

function setUpLog() {
  renderLog();
  $("clear-log").onclick = () =>
    confirmFirst("Clear the log?", "This removes the list of changes made to this document. The changes themselves stay.", "Clear log", () => {
      saveLog(loadLog().filter((e) => e.doc !== docKey));
      renderLog();
      focusTab();
      toast("Log cleared", { icon: "checkmark" });
    });
}

const OXFORD: Record<string, string> = {
  "": "Follows whichever the document uses most.",
  always: "Red, green, and blue.",
  never: "Red, green and blue.",
};

/** A switch that saves as soon as it is flipped. */
function bindSwitch(box: HTMLInputElement, get: () => boolean, set: (on: boolean) => void) {
  box.checked = get();
  box.onchange = () => {
    set(box.checked);
    save();
  };
}

const ABOUT_PROFILE: Record<"" | PresetName, string> = {
  "": "Uses the same settings as your other unmarked documents.",
  formal: "Everything on. Informal words and wordy phrases change as soon as you check. Switches you change here stay with this document.",
  fiction: "For stories and novels: keeps contractions, informal words and numbers in words. Switches you change here stay with this document.",
};

/** Saves to the document when it is marked, leaving the reader's own settings as they were. */
function keepSettings() {
  if (!profile) return saveSettings(settings);
  keepProfile();
  return saveSettings({ ...settings, ...own });
}

function keepProfile() {
  void saveProfile(profile && { type: profile, ...checking(settings) }).then((ok) => ok || toast("Word couldn't save that in the document.", { icon: "warning" }));
}

function markDocument(name: PresetName | undefined) {
  if (!profile) own = checking(settings);
  profile = name;
  Object.assign(settings, structuredClone(name ? PRESETS[name] : own));
  keepProfile();
  setUpSettings();
  toast("Saved for this document", { icon: "checkmark", id: "saved" });
}

function openProfile() {
  const saved = loadProfile();
  if (!saved) return;
  own = checking(settings);
  profile = saved.type;
  Object.assign(settings, checking(saved));
}

function setUpSettings() {
  $("checks").replaceChildren(
    ...CHECKS.flatMap((c) => {
      const row = clone("check-template");
      part(row, ".check-icon").innerHTML = icon(c.icon);
      part(row, ".check-label").textContent = c.label;
      part(row, ".check-about").textContent = c.about;
      bindSwitch(part<HTMLInputElement>(row, "input"), () => !!settings.enabled[c.id], (on) => (settings.enabled[c.id as CheckId] = on));
      // The serial comma is part of the punctuation check, so its choice sits under that switch.
      return c.id === "punctuation" ? [row, clone("serial-comma-template")] : [row];
    }),
  );
  showChanges();
  document.querySelectorAll<HTMLInputElement>('input[name="changes"]').forEach((radio) => {
    // A click, not a change: picking the option already shown is still an answer.
    radio.onclick = () => {
      settings.changes = radio.value as "tracked" | "direct";
      save();
    };
  });
  bindSwitch($("figures"), () => settings.figures !== false, (on) => (settings.figures = on));
  $("profile-about").textContent = ABOUT_PROFILE[profile ?? ""];
  document.querySelectorAll<HTMLInputElement>('input[name="profile"]').forEach((radio) => {
    radio.checked = radio.value === (profile ?? "");
    radio.onchange = () => markDocument((radio.value || undefined) as PresetName | undefined);
  });
  bindSwitch($("stronger"), () => settings.stronger === true, (on) => (settings.stronger = on));
  bindSwitch($("keep-quotes"), () => settings.keepQuotes !== false, (on) => (settings.keepQuotes = on));
  const seconds = $<HTMLInputElement>("auto-seconds");
  seconds.value = String(settings.autoSeconds);
  bindSwitch($("auto"), () => settings.auto, (on) => {
    settings.auto = on;
    edited = false;
  });
  seconds.onchange = () => {
    const n = Math.round(Number(seconds.value));
    settings.autoSeconds = Number.isFinite(n) && seconds.value.trim() ? Math.min(60, Math.max(2, n)) : DEFAULTS.autoSeconds;
    seconds.value = String(settings.autoSeconds);
    save();
  };
  // Typing the number is part of the sentence; it shouldn't also flip the switch the label belongs to.
  seconds.onclick = (event) => event.preventDefault();

  const example = $("oxford-example");
  document.querySelectorAll<HTMLInputElement>('input[name="oxford"]').forEach((radio) => {
    radio.checked = radio.value === (settings.oxford ?? "");
    if (radio.checked) example.textContent = OXFORD[radio.value];
    radio.onchange = () => {
      settings.oxford = radio.value ? (radio.value as "always" | "never") : undefined;
      example.textContent = OXFORD[radio.value];
      save();
    };
  });

  $("add-rule").onclick = () => openRuleModal(undefined);
  const file = $<HTMLInputElement>("import-file");
  $("import").onclick = () => file.click();
  file.onchange = async () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    try {
      const incoming = parseRules(await chosen.text());
      const names = new Set(incoming.map((r) => r.find.toLowerCase()));
      settings.rules = [...settings.rules.filter((r) => !names.has(r.find.toLowerCase())), ...incoming];
      keepSettings();
      renderRules();
      toast(`Imported ${plural(incoming.length, "rule")}`, { icon: "checkmark" });
    } catch (error) {
      toast((error as Error).message, { icon: "warning" });
    }
    file.value = "";
  };
  $("export").onclick = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(settings.rules, null, 2)], { type: "application/json" }));
    link.download = "wordwise-rules.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  $("clear-ignored").onclick = () => {
    ignored = [];
    void saveIgnored(ignored);
    renderIgnored();
    if (paras.length) void work(() => scan());
    toast("Ignored issues are back", { icon: "checkmark" });
  };
  $("insert-abbreviations").onclick = () =>
    work(async () => {
      const found = listAbbreviations(await host.read());
      if (!found.length) return "No abbreviations are spelled out in the document, so there's nothing to list.";
      await host.insertTable([["Abbreviation", "Meaning"], ...found.map((a) => [a.abbr, a.long])]);
      return `Added a table of ${plural(found.length, "abbreviation")} at your cursor`;
    });
  $("version").textContent = `v${__APP_VERSION__}`;
  renderRules();
}

function show(view: View) {
  for (const name of VIEWS) {
    const tab = $(`tab-${name}`);
    $(`view-${name}`).hidden = name !== view;
    tab.setAttribute("aria-selected", String(name === view));
    tab.tabIndex = name === view ? 0 : -1;
  }
}

/** Tabs follow the ARIA pattern: click to choose, arrow keys to move between them. */
function setUpTabs() {
  VIEWS.forEach((name, i) => {
    const tab = $(`tab-${name}`);
    tab.onclick = () => show(name);
    tab.onkeydown = (event) => {
      const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (!step) return;
      const next = VIEWS[(i + step + VIEWS.length) % VIEWS.length];
      show(next);
      $(`tab-${next}`).focus();
    };
  });
}

/** Follows Word's own theme, or the system's outside Word. */
function setTheme() {
  const office = typeof Office === "undefined" ? undefined : Office.context?.officeTheme?.bodyBackgroundColor;
  const rgb = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(office ?? "");
  const dark = rgb ? rgb.slice(1).reduce((sum, h) => sum + parseInt(h, 16), 0) < 384 : matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle("dark", dark);
}

function banner(text: string) {
  $("banner-text").textContent = text;
  $("banner").hidden = false;
  announce(text);
}

function start(inWord: boolean) {
  hydrateIcons(document.body);
  setTheme();
  // Messages sit over the foot of the panel; leave room to scroll anything under them into view.
  new ResizeObserver(([shelf]) => {
    const height = shelf.contentRect.height;
    document.body.style.paddingBottom = height ? `${height + 24}px` : "";
    document.documentElement.style.scrollPaddingBottom = document.body.style.paddingBottom;
  }).observe($("toasts"));
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", setTheme);
  docKey = inWord ? Office.context.document.url || "untitled" : "preview";
  ignored = loadIgnored();
  openProfile();
  setUpTabs();
  setUpSettings();
  setUpLog();
  renderIgnored();
  if (inWord && !Office.context.requirements.isSetSupported("WordApi", "1.4")) {
    banner("This version of Word is too old for Wordwise. Try Word on the web or Microsoft 365.");
    $("run").hidden = true;
    return;
  }
  host = inWord ? new WordHost() : new DemoHost();
  if (!inWord) banner("Preview with sample text. Open Wordwise from Word to check a real document.");
  setInterval(() => void watch(), 2000);
  $("run").onclick = () => {
    show("issues");
    void work(() => scan({ loading: true })).then(changeWording);
  };
}

if (typeof Office === "undefined") start(false);
else void Office.onReady((info) => start(info.host === Office.HostType.Word));
