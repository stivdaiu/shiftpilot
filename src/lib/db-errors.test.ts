import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTranslator } from "next-intl";
import { messagesFor } from "@/i18n/messages";
import type { Locale } from "@/i18n/locales";
import { dbErrorText, errorPatterns, type DbTranslator } from "@/lib/db-text";

// Every message the database raises for people to read (P0001: plain `raise exception`,
// or errcode 'P0001') must have a pattern in src/lib/db-text.ts, so it's translated.
const DIR = join(process.cwd(), "supabase", "migrations");

function sqlMessages() {
  const found = new Set<string>();
  for (const file of readdirSync(DIR).filter((f) => f.endsWith(".sql"))) {
    const sql = readFileSync(join(DIR, file), "utf8").replace(/--[^\n]*/g, "");
    for (const [, stmt] of sql.matchAll(/raise exception\s+([\s\S]*?);/gi)) {
      const code = stmt.match(/errcode\s*=\s*'(\w+)'/i)?.[1];
      if (code && code !== "P0001") continue;
      const text = stmt.match(/^'((?:[^']|'')*)'/)?.[1];
      if (text) found.add(text.replace(/''/g, "'"));
    }
  }
  return [...found];
}

// "{name} can't take it: {why}." and "% can't take it: %." are the same message, and
// one part like {times} can stand for "%–%".
const shape = (s: string) =>
  s
    .replace(/\{\w+\}/g, "%")
    .replace(/%–%/g, "%")
    .trim();

describe("database messages", () => {
  it("finds the messages in the migrations", () => {
    expect(sqlMessages().length).toBeGreaterThan(50);
  });

  it("has a translation for every P0001 message", () => {
    const known = new Set(errorPatterns().map(shape));
    const missing = sqlMessages().filter((m) => !known.has(shape(m)));
    expect(missing).toEqual([]);
  });
});

const say = (message: string, locale: Locale) =>
  dbErrorText(
    message,
    createTranslator({
      locale,
      messages: messagesFor(locale),
      namespace: "db",
    }) as unknown as DbTranslator,
    locale,
    new Date("2026-12-20T12:00:00Z"),
  );

describe("database messages with parts", () => {
  it("keeps names, times and types exactly as they are", () => {
    expect(say("Eve Cook already works 16:00–24:00 that day.", "sq")).toBe(
      "Eve Cook punon tashmë 16:00–24:00 atë ditë.",
    );
    expect(say("Eve Cook already works 16:00–24:00 that day.", "it")).toBe(
      "Eve Cook lavora già 16:00–24:00 quel giorno.",
    );
    expect(say("Ana Hoxha is on time off that day (Annual leave).", "sq")).toBe(
      "Ana Hoxha është në pushim atë ditë (Annual leave).",
    );
    expect(say("Ana Hoxha is on time off that day (Annual leave).", "it")).toBe(
      "Ana Hoxha è in ferie quel giorno (Annual leave).",
    );
  });

  it("writes the day in the language", () => {
    expect(
      say(
        "Sam Cook doesn't have a shift starting at 08:00 on Fri 25 Dec.",
        "it",
      ),
    ).toBe("Sam Cook non ha un turno che inizia alle 08:00 il ven 25 dic.");
    expect(
      say(
        "Sam Cook doesn't have a shift starting at 08:00 on Fri 25 Dec.",
        "sq",
      ),
    ).toBe("Sam Cook nuk ka turn që fillon në 08:00 më pre, 25 dhj.");
  });

  it("translates the reason inside a message", () => {
    expect(
      say("Sam Cook can't take it: already working 16:00–24:00.", "it"),
    ).toBe("Sam Cook non può prenderlo: già al lavoro 16:00–24:00.");
    expect(say("Sam Cook can't take it: on time off that day.", "sq")).toBe(
      "Sam Cook nuk mund ta marrë: në pushim atë ditë.",
    );
  });

  it("falls back to the English text when nothing matches", () => {
    expect(say("Something new went wrong.", "sq")).toBe(
      "Something new went wrong.",
    );
  });
});
