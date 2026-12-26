import type { Linter } from "harper.js";
import { checkGrammar, dialectOf, RULES_OFF, type CheckConfig, type Issue, type Para } from "./engine";

/**
 * Harper is about 20 MB of WebAssembly, so it is only fetched the first time grammar is checked, then kept by the browser.
 * It runs in a worker on this device, so a long document doesn't freeze the panel, and no text leaves it.
 */
let linter: Promise<{ harper: typeof import("harper.js"); linter: Linter }> | undefined;

function load() {
  linter ??= (async () => {
    const [harper, { binary }] = await Promise.all([import("harper.js"), import("harper.js/binary")]);
    const made = new harper.WorkerLinter({ binary, dialect: harper.Dialect.British });
    const known = await made.getLintConfig();
    await made.setLintConfig({ ...known, ...Object.fromEntries(RULES_OFF.filter((r) => r in known).map((r) => [r, false])) });
    return { harper, linter: made };
  })();
  // A failed download shouldn't stop the next check from trying again.
  linter.catch(() => (linter = undefined));
  return linter;
}

export async function grammarIssues(paras: Para[], config: CheckConfig): Promise<Issue[]> {
  const { harper, linter } = await load();
  await linter.setDialect(dialectOf(paras) === "american" ? harper.Dialect.American : harper.Dialect.British);
  return checkGrammar(paras, linter, config);
}
