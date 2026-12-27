import { describe, expect, it } from "vitest";
import {
  addDays,
  formatHours,
  formatShift,
  formatTime,
  MAX_WEEKLY_HOURS,
  mondayOf,
  relativeDay,
  shiftHours,
  toInputTime,
  weekLabel,
  weeklyHours,
} from "@/lib/schedule";

describe("shiftHours", () => {
  it("counts a day shift", () => {
    expect(shiftHours("08:00", "16:00")).toBe(8);
  });

  it("counts an overnight shift into the next day", () => {
    expect(shiftHours("22:00", "06:00")).toBe(8);
  });

  it("treats 24:00 as midnight at the end of the day", () => {
    expect(shiftHours("16:00", "24:00")).toBe(8);
  });

  it("counts minutes", () => {
    expect(shiftHours("09:30", "14:15")).toBe(4.75);
  });

  it("reads the same start and end as 24 hours", () => {
    expect(shiftHours("08:00", "08:00")).toBe(24);
  });
});

describe("addDays", () => {
  it("moves forward and back", () => {
    expect(addDays("2026-12-21", 1)).toBe("2026-12-22");
    expect(addDays("2026-12-21", -1)).toBe("2026-12-20");
  });

  it("crosses months, years and leap days", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("isn't moved by daylight saving time", () => {
    expect(addDays("2026-03-28", 1)).toBe("2026-03-29");
    expect(addDays("2026-10-24", 2)).toBe("2026-10-26");
  });
});

describe("mondayOf", () => {
  it("keeps a Monday", () => {
    expect(mondayOf("2026-12-21")).toBe("2026-12-21");
  });

  it("goes back to the Monday from any day, Sunday included", () => {
    expect(mondayOf("2026-12-23")).toBe("2026-12-21");
    expect(mondayOf("2026-12-27")).toBe("2026-12-21");
  });

  it("goes back across a year", () => {
    expect(mondayOf("2027-01-01")).toBe("2026-12-28");
  });
});

describe("weekLabel", () => {
  it("shows one month as a range of days", () => {
    expect(weekLabel("2026-12-21", "en")).toBe("21–27 Dec 2026");
  });

  it("names both months when the week crosses one", () => {
    expect(weekLabel("2026-11-30", "en")).toBe("30 Nov – 6 Dec 2026");
  });

  it("names both years when the week crosses one", () => {
    expect(weekLabel("2026-12-28", "en")).toBe("28 Dec 2026 – 3 Jan 2027");
  });

  it("uses the month names of the language", () => {
    expect(weekLabel("2026-12-21", "it")).toBe("21–27 dic 2026");
    expect(weekLabel("2026-12-21", "sq")).toMatch(/^21–27 dhj 2026$/);
  });
});

describe("time formatting", () => {
  it("cuts the seconds from the database's times", () => {
    expect(formatTime("08:00:00")).toBe("08:00");
    expect(formatTime("24:00:00")).toBe("24:00");
  });

  it("writes a shift with an en dash", () => {
    expect(formatShift({ start: "16:00", end: "24:00" })).toBe("16:00–24:00");
  });

  it("writes hours with at most one decimal", () => {
    expect(formatHours(8, "en")).toBe("8h");
    expect(formatHours(7.5, "en")).toBe("7.5h");
    expect(formatHours(4.75, "en")).toBe("4.8h");
  });

  it("writes the decimal comma in Albanian and Italian", () => {
    expect(formatHours(7.5, "sq")).toBe("7,5h");
    expect(formatHours(7.5, "it")).toBe("7,5h");
  });

  it("shows midnight as 00:00 in a time input", () => {
    expect(toInputTime("24:00")).toBe("00:00");
    expect(toInputTime("16:00")).toBe("16:00");
  });

  it("says today and tomorrow, then the date", () => {
    expect(relativeDay("2026-12-21", "2026-12-21", "en")).toBe("Today");
    expect(relativeDay("2026-12-22", "2026-12-21", "en")).toBe("Tomorrow");
    expect(relativeDay("2026-12-23", "2026-12-21", "en")).toMatch(
      /^Wed,? 23 Dec$/,
    );
  });

  it("says today and tomorrow in the language", () => {
    expect(relativeDay("2026-12-21", "2026-12-21", "it")).toBe("Oggi");
    expect(relativeDay("2026-12-22", "2026-12-21", "it")).toBe("Domani");
    expect(relativeDay("2026-12-21", "2026-12-21", "sq")).toBe("Sot");
  });
});

// The person form: hours per week come from the shift and the work days.
describe("weeklyHours", () => {
  const morning = { start: "08:00", end: "16:00" };

  it("multiplies the shift's hours by the work days", () => {
    expect(weeklyHours(morning, 5)).toBe(40);
    expect(weeklyHours({ start: "22:00", end: "06:00" }, 4)).toBe(32);
    expect(weeklyHours({ start: "16:00", end: "24:00" }, 6)).toBe(48);
  });

  it("is 0 without work days", () => {
    expect(weeklyHours(morning, 0)).toBe(0);
  });

  it("rounds to the nearest half hour, like contract hours", () => {
    // 7h45 × 3 = 23.25h
    expect(weeklyHours({ start: "08:00", end: "15:45" }, 3)).toBe(23.5);
    // 6h20 × 5 = 31.67h
    expect(weeklyHours({ start: "09:00", end: "15:20" }, 5)).toBe(31.5);
  });

  it("can go over the 80-hour limit, which the form refuses", () => {
    expect(MAX_WEEKLY_HOURS).toBe(80);
    expect(weeklyHours({ start: "08:00", end: "20:00" }, 7)).toBe(84);
    expect(weeklyHours({ start: "08:00", end: "20:00" }, 7)).toBeGreaterThan(
      MAX_WEEKLY_HOURS,
    );
    expect(weeklyHours({ start: "06:00", end: "22:00" }, 5)).toBe(
      MAX_WEEKLY_HOURS,
    );
  });
});
