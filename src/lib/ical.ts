// Writes an iCalendar (.ics) file by hand, following RFC 5545.
// No database and no "server-only" here, so a script can test it directly.

export type IcalEvent = {
  uid: string;
  title: string;
  details: string | null;
  free: boolean; // doesn't block the time in the calendar (holidays, time off)
} & (
  | { allDay: true; day: string } // "2026-12-25"
  | { allDay: false; start: string; end: string } // ISO date-times
);

// Backslash, semicolon, comma and line breaks have a meaning in the file, so they're
// escaped. Other control characters aren't allowed at all.
const escapeText = (s: string) =>
  s
    .replace(/[\\;,]/g, "\\$&")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");

// "20261225T070000Z"
const utc = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");

// "20261225", `plus` days later
function dateOnly(day: string, plus = 0) {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + plus);
  return d.toISOString().slice(0, 10).replaceAll("-", "");
}

const bytes = new TextEncoder();

// At most 75 bytes per line; the rest continues on the next line after a space.
// Goes character by character, so a letter like "ë" (2 bytes) is never cut in half.
function fold(line: string) {
  const lines: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const n = bytes.encode(char).length;
    if (size + n > 75) {
      lines.push(current);
      current = " ";
      size = 1;
    }
    current += char;
    size += n;
  }
  lines.push(current);
  return lines.join("\r\n");
}

export function buildCalendar({
  name,
  events,
  now,
}: {
  name: string;
  events: IcalEvent[];
  now: Date;
}) {
  const stamp = utc(now);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ShiftPilot//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(name)}`,
    "X-PUBLISHED-TTL:PT1H",
    ...events.flatMap((e) => [
      "BEGIN:VEVENT",
      `UID:${escapeText(e.uid)}`,
      `DTSTAMP:${stamp}`,
      ...(e.allDay
        ? [
            `DTSTART;VALUE=DATE:${dateOnly(e.day)}`,
            `DTEND;VALUE=DATE:${dateOnly(e.day, 1)}`, // the end day isn't included
          ]
        : [
            `DTSTART:${utc(new Date(e.start))}`,
            `DTEND:${utc(new Date(e.end))}`,
          ]),
      `SUMMARY:${escapeText(e.title)}`,
      ...(e.details ? [`DESCRIPTION:${escapeText(e.details)}`] : []),
      ...(e.free ? ["TRANSP:TRANSPARENT"] : []),
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
