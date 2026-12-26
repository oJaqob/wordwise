// Writes dist/manifest.xml for the address the add-in is hosted at.
// Usage: BASE_URL=https://wordwise.example.com npm run build
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const url = (process.env.BASE_URL || "https://localhost:3000").replace(/\/+$/, "");
if (!/^https:\/\/[^\s"<>&]+$/.test(url)) {
  console.error(`BASE_URL must be a plain https:// address. Got: ${url}`);
  process.exit(1);
}
mkdirSync("dist", { recursive: true });
writeFileSync("dist/manifest.xml", readFileSync("manifest.template.xml", "utf8").replaceAll("__URL__", url));
console.log(`dist/manifest.xml points at ${url}`);
if (!process.env.BASE_URL) console.warn("BASE_URL was not set, so this manifest won't work from your server.");
