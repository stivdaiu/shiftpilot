import { describe, expect, it } from "vitest";
import { createTranslator } from "next-intl";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import it_ from "../../messages/it.json";
import {
  dbErrorText,
  notificationText,
  warningText,
  type DbTranslator,
} from "@/lib/db-text";

const MESSAGES = { en, sq, it: it_ };
const tr = (locale: "en" | "sq" | "it") =>
  createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace: "db",
  }) as unknown as DbTranslator;

const DEC = new Date("2026-12-20T10:00:00Z");

describe("dbErrorText", () => {
  it("translates a fixed message", () => {
    expect(dbErrorText("Swap not found.", tr("it"), "it")).toBe(
      "Scambio non trovato.",
    );
    expect(dbErrorText("Choose a day.", tr("sq"), "sq")).toBe(
      "Zgjidhni një ditë.",
    );
  });

  it("keeps names and rewrites the dates of a message", () => {
    expect(
      dbErrorText(
        "Ardit already works 08:00–16:00 on Tue 22 Dec.",
        tr("it"),
        "it",
        DEC,
      ),
    ).toBe("Ardit lavora già 08:00–16:00 il mar 22 dic.");
  });

  it("translates why someone can't take a shift", () => {
    expect(
      dbErrorText(
        "You can't take it: you're on time off that day.",
        tr("sq"),
        "sq",
      ),
    ).toBe("Nuk mund ta merrni: jeni në pushim atë ditë.");
  });

  it("translates the status word and a weekday of the regular week", () => {
    expect(
      dbErrorText("This request was already approved", tr("it"), "it"),
    ).toBe("Questa richiesta è già approvata");
    expect(dbErrorText("At most 4 shifts on Monday.", tr("it"), "it")).toBe(
      "Al massimo 4 turni il lunedì.",
    );
  });

  it("shows a message it doesn't know as it is", () => {
    expect(dbErrorText("Something new", tr("sq"), "sq")).toBe("Something new");
  });
});

describe("notificationText", () => {
  it("translates a time off request with its dates and days", () => {
    expect(
      notificationText(
        "Ana Hoxha asked for 12–16 Aug",
        "Annual leave, 5 days. Note: Sister's wedding",
        tr("it"),
        "it",
        new Date("2026-07-01T00:00:00Z"),
      ),
    ).toEqual({
      title: "Ana Hoxha ha chiesto 12–16 ago",
      body: "Annual leave, 5 giorni. Nota: Sister's wedding",
    });
  });

  it("puts a decision back together, the note as typed", () => {
    expect(
      notificationText(
        "Not approved: Annual leave, 24 Dec",
        "By ShiftPilot AI. Too many people off. You can ask a person to review it.",
        tr("sq"),
        "sq",
        DEC,
      ).body,
    ).toBe(
      "Nga ShiftPilot AI. Too many people off. Mund të kërkoni që ta rishikojë një person.",
    );
  });

  it("translates swaps with both shifts", () => {
    expect(
      notificationText(
        "Swap approved: Mon 21 Dec, 08:00–16:00 ↔ Tue 22 Dec, 16:00–24:00",
        "Your schedule is updated.",
        tr("en"),
        "en",
        DEC,
      ),
    ).toEqual({
      title: "Swap approved: Mon 21 Dec, 08:00–16:00 ↔ Tue 22 Dec, 16:00–24:00",
      body: "Your schedule is updated.",
    });
    expect(
      notificationText(
        "Elira asks the team to take Sat 26 Dec, 08:00–16:00",
        null,
        tr("it"),
        "it",
        DEC,
      ).title,
    ).toBe("Elira chiede al team di prendere sab 26 dic, 08:00–16:00");
  });

  it("finds the right year around New Year", () => {
    expect(
      notificationText(
        "Your shift on Fri 1 Jan changed: 08:00–16:00",
        null,
        tr("en"),
        "en",
        DEC,
      ).title,
    ).toBe("Your shift on Fri 1 Jan changed: 08:00–16:00");
  });
});

describe("warningText", () => {
  it("translates warnings and their hours", () => {
    expect(warningText("Planned 42.5h, contract 40h", tr("it"), "it")).toBe(
      "Pianificate 42,5h, contratto 40h",
    );
    expect(warningText("Public holiday: Christmas", tr("sq"), "sq")).toBe(
      "Festë zyrtare: Christmas",
    );
  });
});
