import { describe, expect, it } from "vitest";
import { IntlMessageFormat } from "intl-messageformat";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import it_ from "../../messages/it.json";

// "team.form.save" -> "Save", for every text in a file.
function flatten(messages: object, prefix = ""): [string, unknown][] {
  return Object.entries(messages).flatMap(([key, value]) =>
    typeof value === "object" && value !== null
      ? flatten(value, `${prefix}${key}.`)
      : [[`${prefix}${key}`, value] as [string, unknown]],
  );
}

const FILES = { en, sq, it: it_ };
const keys = (messages: object) =>
  flatten(messages)
    .map(([k]) => k)
    .sort();

describe("messages", () => {
  it("has the same keys in English, Albanian and Italian", () => {
    expect(keys(sq)).toEqual(keys(en));
    expect(keys(it_)).toEqual(keys(en));
  });

  it("has no empty texts", () => {
    for (const messages of Object.values(FILES))
      for (const [key, value] of flatten(messages))
        expect(typeof value === "string" && value.trim(), key).toBeTruthy();
  });

  // A broken {placeholder} or plural would only show up on the screen that uses it.
  it("has texts that are valid ICU messages", () => {
    for (const [locale, messages] of Object.entries(FILES))
      for (const [key, value] of flatten(messages))
        expect(
          () => new IntlMessageFormat(value as string, locale),
          `${locale}: ${key}`,
        ).not.toThrow();
  });
});
