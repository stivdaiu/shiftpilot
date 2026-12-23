import { describe, expect, it } from "vitest";
import { buildCalendar, type IcalEvent } from "@/lib/ical";

const NOW = new Date("2026-12-21T10:05:06.789Z");

const shift: IcalEvent = {
  uid: "shift-1@shiftpilot",
  title: "Morning 08:00–16:00",
  details: "Café Tirana",
  free: false,
  allDay: false,
  start: "2026-12-22T08:00:00+01:00",
  end: "2026-12-22T16:00:00+01:00",
};

const holiday: IcalEvent = {
  uid: "holiday-1@shiftpilot",
  title: "Christmas Day (public holiday)",
  details: null,
  free: true,
  allDay: true,
  day: "2026-12-25",
};

const build = (events: IcalEvent[], name = "ShiftPilot – Elira") =>
  buildCalendar({ name, events, now: NOW });

// The file with folded lines joined again, to read whole properties.
const unfold = (ics: string) => ics.replaceAll("\r\n ", "");
const lines = (ics: string) => unfold(ics).split("\r\n");
const property = (ics: string, name: string) =>
  lines(ics)
    .filter((l) => l.startsWith(`${name}:`) || l.startsWith(`${name};`))
    .map((l) => l.slice(l.indexOf(":") + 1));

describe("buildCalendar", () => {
  it("starts and ends with the calendar and its settings", () => {
    const ics = build([]);
    expect(lines(ics).slice(0, 7)).toEqual([
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//ShiftPilot//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "X-WR-CALNAME:ShiftPilot – Elira",
      "X-PUBLISHED-TTL:PT1H",
    ]);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("uses CRLF for every line break", () => {
    const ics = build([shift, holiday]);
    expect(ics).toContain("\r\n");
    expect(ics.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
  });

  it("writes one VEVENT per row", () => {
    const ics = build([shift, holiday, { ...shift, uid: "shift-2" }]);
    expect(ics.match(/^BEGIN:VEVENT\r$/gm)).toHaveLength(3);
    expect(ics.match(/^END:VEVENT\r$/gm)).toHaveLength(3);
    expect(property(ics, "UID")).toEqual([
      "shift-1@shiftpilot",
      "holiday-1@shiftpilot",
      "shift-2",
    ]);
  });

  it("stamps each event with now, in UTC", () => {
    expect(property(build([shift]), "DTSTAMP")).toEqual(["20261221T100506Z"]);
  });

  it("writes timed events in UTC with a Z", () => {
    const ics = build([shift]);
    expect(lines(ics)).toContain("DTSTART:20261222T070000Z");
    expect(lines(ics)).toContain("DTEND:20261222T150000Z");
    expect(ics).not.toContain("TRANSP:");
  });

  it("writes all-day events as dates, ending the next day", () => {
    const ics = build([holiday]);
    expect(lines(ics)).toContain("DTSTART;VALUE=DATE:20261225");
    expect(lines(ics)).toContain("DTEND;VALUE=DATE:20261226");
    expect(lines(ics)).toContain("TRANSP:TRANSPARENT");
  });

  it("ends an all-day event on the last day of the year in the next year", () => {
    const ics = build([{ ...holiday, day: "2026-12-31" }]);
    expect(lines(ics)).toContain("DTEND;VALUE=DATE:20270101");
  });

  it("leaves out the description when there are no details", () => {
    expect(property(build([holiday]), "DESCRIPTION")).toEqual([]);
    expect(property(build([shift]), "DESCRIPTION")).toEqual(["Café Tirana"]);
  });

  it("escapes backslash, semicolon, comma and line breaks", () => {
    const ics = build([
      {
        ...shift,
        title: "Bar; kitchen, floor",
        details: "C:\\shifts\nline 2\r\nline 3\rline 4",
      },
    ]);
    expect(property(ics, "SUMMARY")).toEqual(["Bar\\; kitchen\\, floor"]);
    expect(property(ics, "DESCRIPTION")).toEqual([
      "C:\\\\shifts\\nline 2\\nline 3\\nline 4",
    ]);
  });

  it("escapes the calendar's name too", () => {
    expect(
      property(build([], "ShiftPilot – Doe, Jane"), "X-WR-CALNAME"),
    ).toEqual(["ShiftPilot – Doe\\, Jane"]);
  });

  it("folds lines longer than 75 bytes, and unfolds back to the same text", () => {
    const details = "Shënim për turnin e mbrëmjes 👩‍🍳 ".repeat(8).trim();
    const ics = build([{ ...shift, details }]);
    const raw = ics.split("\r\n");
    for (const line of raw)
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(raw.some((l) => l.startsWith(" "))).toBe(true);
    expect(property(ics, "DESCRIPTION")).toEqual([details]);
    expect(ics).not.toContain("\uFFFD"); // no letter cut in half
  });
});
