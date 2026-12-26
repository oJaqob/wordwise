import type { Occurrence, Para, Replacement } from "../engine";
import type { DocumentHost } from "./types";

/** Stands in for Word when the page is opened in an ordinary browser, so the panel can be worked on there. */
export class DemoHost implements DocumentHost {
  constructor(private paras: Para[] = SAMPLE.map((p) => ({ ...p }))) {}
  async read() {
    return this.paras.map((p) => ({ ...p }));
  }
  async signature() {
    return this.paras.map((p) => p.text).join("\n");
  }
  async insertTable(rows: string[][]) {
    this.paras.push({ text: rows.map((r) => r.join("\t")).join("\n") });
  }
  async select(at: Occurrence) {
    console.info("Select", at);
  }
  async replace(changes: Replacement[]) {
    const last = [...changes].sort((a, b) => b.at.para - a.at.para || b.at.start - a.at.start);
    for (const { at, with: text } of last) {
      const p = this.paras[at.para];
      p.text = p.text.slice(0, at.start) + text + p.text.slice(at.end);
    }
  }
}

const SAMPLE: Para[] = [
  { text: "Library Opening Hours Review", heading: true },
  { text: "The Library Services Team (LST) reviewed opening hours in order to help the Council plan for next year. Residents could reply by e-mail or on the web site." },
  { text: "Most people replied by email. The council received 212 emails, and the website had 1,400 visits." },
  { text: "The LST suggests a follow-up survey. Any follow up should be short, and the Library Services Team should publish the results. The KPI for replies is 30%." },
  { text: "Each Branch Manager will be asked for comments, and every branch manager should reply by e-mail." },
  { text: "One resident said: “I can't e-mail anyone, so don't close on Saturdays.”" },
  { text: "Opening hours were last changed in 2019 after an e-mail survey.", part: { kind: "footnote", n: 1 } },
  { text: "Check the 30% figure with the LST before this goes out.", part: { kind: "comment", n: 1 } },
];
