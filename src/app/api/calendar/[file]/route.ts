import { readCalendarFeed } from "@/lib/calendar-feed";
import { buildCalendar } from "@/lib/ical";
import { reportError } from "@/lib/sentry/report";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

// GET /api/calendar/<token>.ics
// Google, Apple and Outlook read this without logging in: the token in the address is
// the key. Never log the address or the token.

const text = (body: string, status: number) =>
  new Response(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const { file } = await params;
  const token = /^([0-9a-f]{64})\.ics$/.exec(file)?.[1];
  if (!token) return text("Calendar not found", 404);
  const limit = await rateLimit("calendar");
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  let feed;
  try {
    feed = await readCalendarFeed(token);
  } catch (e) {
    console.error("Calendar feed:", e instanceof Error ? e.message : "failed");
    reportError("calendar", e);
    // Not a 404: calendar apps keep what they have and try again later.
    return text("The calendar can't be read right now", 503);
  }
  if (!feed) return text("Calendar not found", 404);

  return new Response(
    buildCalendar({
      name: `ShiftPilot – ${feed.personName}`,
      events: feed.events,
      now: new Date(),
    }),
    {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="shiftpilot.ics"',
        "Cache-Control": "private, max-age=900",
        "X-Robots-Tag": "noindex",
      },
    },
  );
}
