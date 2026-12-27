// Fails when messages/sq.json or messages/it.json don't have exactly the keys of
// messages/en.json (the source), or when a text is empty. Part of "npm run lint".
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SOURCE = "en";
const OTHERS = ["sq", "it"];
const dir = fileURLToPath(new URL("../messages/", import.meta.url));

const read = (locale) =>
  JSON.parse(readFileSync(`${dir}${locale}.json`, "utf8"));

// "team.form.save" -> "Save", for every text in the file.
export function flatten(messages, prefix = "") {
  return Object.entries(messages).flatMap(([key, value]) =>
    typeof value === "object" && value !== null
      ? flatten(value, `${prefix}${key}.`)
      : [[`${prefix}${key}`, value]],
  );
}

export function compare(source, other) {
  const a = new Map(flatten(source));
  const b = new Map(flatten(other));
  return {
    missing: [...a.keys()].filter((k) => !b.has(k)),
    extra: [...b.keys()].filter((k) => !a.has(k)),
    empty: [...b]
      .filter(([, v]) => typeof v !== "string" || !v.trim())
      .map(([k]) => k),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const source = read(SOURCE);
  let failed = false;
  const emptyInSource = compare(source, source).empty;
  if (emptyInSource.length) {
    failed = true;
    console.error(`${SOURCE}.json: empty texts: ${emptyInSource.join(", ")}`);
  }
  for (const locale of OTHERS) {
    const { missing, extra, empty } = compare(source, read(locale));
    for (const [what, keys] of [
      ["missing", missing],
      ["not in en.json", extra],
      ["empty", empty],
    ]) {
      if (!keys.length) continue;
      failed = true;
      console.error(`${locale}.json, ${what} (${keys.length}):`);
      for (const k of keys) console.error(`  ${k}`);
    }
  }
  if (failed) process.exit(1);
  console.log(`Messages OK: ${OTHERS.join(", ")} match ${SOURCE}.json`);
}
