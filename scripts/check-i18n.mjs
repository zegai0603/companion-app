// Fails when a string passed to t() has no Simplified Chinese entry, or when
// an entry is no longer used. Keys are the English source strings.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

const sources = walk("src").filter(
  (path) => /\.(tsx?|jsx?)$/.test(path) && !path.startsWith(join("src", "locales"))
);
const localeFiles = walk(join("src", "locales", "zh-CN")).filter((path) => !path.endsWith("index.ts"));

const unescape = (value) => JSON.parse(`"${value}"`);
const callPattern = /\bt\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/g;
const entryPattern = /^\s*"((?:[^"\\]|\\.)*)":\s*"((?:[^"\\]|\\.)*)",?\s*$/gm;
// Keys built at runtime (category names, weekday names) are listed with i18nKey("...").
const markerPattern = /\bi18nKey\(\s*"((?:[^"\\]|\\.)*)"/g;

const used = new Set();
for (const file of sources) {
  const text = readFileSync(file, "utf8");
  for (const match of text.matchAll(callPattern)) {
    used.add(match[1] !== undefined ? unescape(match[1]) : match[2].replace(/\\'/g, "'"));
  }
  for (const match of text.matchAll(markerPattern)) used.add(unescape(match[1]));
}

const defined = new Map();
const conflicts = [];
for (const file of localeFiles) {
  const text = readFileSync(file, "utf8");
  for (const match of text.matchAll(entryPattern)) {
    const key = unescape(match[1]);
    const value = unescape(match[2]);
    if (defined.has(key) && defined.get(key) !== value) conflicts.push(key);
    defined.set(key, value);
  }
}

const missing = [...used].filter((key) => !defined.has(key)).sort();
const unused = [...defined.keys()].filter((key) => !used.has(key)).sort();

if (missing.length) console.error(`Missing zh-CN translations (${missing.length}):\n  ${missing.join("\n  ")}`);
if (unused.length) console.error(`Unused zh-CN entries (${unused.length}):\n  ${unused.join("\n  ")}`);
if (conflicts.length) console.error(`Keys translated differently in two files:\n  ${conflicts.join("\n  ")}`);

if (missing.length || unused.length || conflicts.length) process.exit(1);
console.log(`i18n: ${used.size} keys translated.`);
