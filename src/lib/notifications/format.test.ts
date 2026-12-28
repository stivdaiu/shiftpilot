import { describe, expect, it } from "vitest";
import { createTranslator } from "next-intl";
import { messagesFor } from "@/i18n/messages";
import type { Locale } from "@/i18n/locales";
import {
  formatNotification,
  type NotificationTranslator,
  type StoredNotification,
} from "@/lib/notifications/format";

const write = (n: StoredNotification, locale: Locale) =>
  formatNotification(
    n,
    createTranslator({
      locale,
      messages: messagesFor(locale),
      namespace: "notifications.text",
    }) as unknown as NotificationTranslator,
    locale,
  );

const approved: StoredNotification = {
  kind: "request_approved",
  title: "Approved: Annual leave, 21–23 Dec",
  body: "By Marco. Enjoy!",
  params: {
    type: "Pushim vjetor",
    from: "2026-12-21",
    to: "2026-12-23",
    by: "Marco Rossi",
    decision_note: "Enjoy!",
  },
};

describe("formatNotification", () => {
  it("writes time off decisions in each language", () => {
    expect(write(approved, "en")).toEqual({
      title: "Approved: Pushim vjetor, 21–23 Dec",
      body: "By Marco Rossi. Enjoy!",
    });
    expect(write(approved, "sq")).toEqual({
      title: "Miratuar: Pushim vjetor, 21–23 Dhj",
      body: "Nga Marco Rossi. Enjoy!",
    });
    expect(write(approved, "it")).toEqual({
      title: "Approvata: Pushim vjetor, 21–23 dic",
      body: "Da Marco Rossi. Enjoy!",
    });
  });

  it("shows ShiftPilot AI the same in every language, and the review hint", () => {
    const n = {
      kind: "request_rejected",
      title: "Not approved",
      body: null,
      params: {
        type: "Sick leave",
        from: "2026-12-25",
        to: "2026-12-25",
        by_ai: true,
      },
    };
    expect(write(n, "en")).toEqual({
      title: "Not approved: Sick leave, Fri 25 Dec",
      body: "By ShiftPilot AI. You can ask a person to review it.",
    });
    expect(write(n, "sq").title).toBe("Nuk u miratua: Sick leave, Pre 25 Dhj");
    expect(write(n, "it").body).toBe(
      "Da ShiftPilot AI. Puoi chiedere che la riveda una persona.",
    );
  });

  it("counts days with plurals", () => {
    const n = (days: number) => ({
      kind: "needs_decision",
      title: "x",
      body: null,
      params: {
        who: "Ana",
        type: "Ferie",
        from: "2026-11-30",
        to: "2026-12-02",
        days,
      },
    });
    expect(write(n(1), "en")).toEqual({
      title: "Ana asked for 30 Nov – 2 Dec",
      body: "Ferie, 1 day",
    });
    expect(write(n(3), "it").body).toBe("Ferie, 3 giorni");
  });

  it("writes schedule changes and keeps the times and the note", () => {
    const n = {
      kind: "schedule_changed",
      title: "Your shift on Fri 25 Dec changed: 16:00–24:00",
      body: "Inventory",
      params: {
        event: "day_changed",
        day: "2026-12-25",
        times: "16:00–24:00",
        note: "Inventory",
      },
    };
    expect(write(n, "sq")).toEqual({
      title: "Turni juaj më Pre 25 Dhj ndryshoi: 16:00–24:00",
      body: "Inventory",
    });
    expect(
      write({ ...n, params: { event: "day_reset", day: "2026-12-25" } }, "en")
        .title,
    ).toBe("Your shift on Fri 25 Dec is back to normal: day off");
  });

  it("writes swaps with the names as they are", () => {
    const n = {
      kind: "swap_requested",
      title: "x",
      body: "Doctor visit",
      params: {
        kind: "give_away",
        requester: "Eve Cook",
        day: "2026-12-25",
        from: "16:00",
        to: "24:00",
        to_you: true,
        note: "Doctor visit",
      },
    };
    expect(write(n, "it")).toEqual({
      title: "Eve Cook ti chiede di prendere Ven 25 dic, 16:00–24:00",
      body: "Doctor visit",
    });
    expect(
      write({ ...n, params: { ...n.params, to_you: false } }, "en").title,
    ).toBe("Eve Cook asks the team to take Fri 25 Dec, 16:00–24:00");
  });

  it("keeps the stored text when there are no facts, or for an unknown kind", () => {
    const old = {
      kind: "request_approved",
      title: "Approved: X",
      body: "By Y",
      params: {},
    };
    expect(write(old, "sq")).toEqual({ title: "Approved: X", body: "By Y" });
    expect(write({ ...old, params: null }, "it").title).toBe("Approved: X");
    expect(
      write(
        { kind: "something_new", title: "T", body: null, params: { a: 1 } },
        "sq",
      ),
    ).toEqual({ title: "T", body: null });
    expect(
      write(
        {
          kind: "schedule_changed",
          title: "T",
          body: null,
          params: { event: "new" },
        },
        "it",
      ),
    ).toEqual({ title: "T", body: null });
  });
});
