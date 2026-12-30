import { describe, expect, it } from "vitest";
import type { ErrorEvent } from "@sentry/nextjs";
import { scrubEvent, scrubText } from "@/lib/sentry/scrub";

const TOKEN = "ab12".repeat(16); // 64 hex characters, like a calendar token

describe("scrubText", () => {
  it("removes email addresses", () => {
    expect(scrubText("Sent to ana.hoxha@example.com.")).toBe(
      "Sent to [email].",
    );
  });

  it("hides the token in calendar and invite addresses", () => {
    expect(scrubText(`GET /api/calendar/${TOKEN}.ics`)).toBe(
      "GET /api/calendar/[token]",
    );
    expect(scrubText("https://app.example.com/invite/xyz123")).toBe(
      "https://app.example.com/invite/[token]",
    );
  });

  it("drops query strings and long tokens", () => {
    expect(scrubText(`/api/email/unsubscribe?t=${TOKEN}`)).toBe(
      "/api/email/unsubscribe",
    );
    expect(scrubText(`key ${TOKEN} failed`)).toBe("key [token] failed");
  });

  it("keeps ordinary text", () => {
    expect(scrubText("schedule failed (23505)")).toBe(
      "schedule failed (23505)",
    );
  });
});

describe("scrubEvent", () => {
  it("removes cookies, headers, query, body and user, and scrubs every text", () => {
    const event = scrubEvent({
      type: undefined,
      message: "Login failed for ana@example.com",
      user: { email: "ana@example.com", ip_address: "203.0.113.42" },
      server_name: "my-laptop",
      request: {
        url: `https://app.example.com/api/calendar/${TOKEN}.ics?x=1`,
        cookies: { "sb-access-token": "secret" },
        headers: { authorization: "Bearer secret" },
        query_string: "t=secret",
        data: { password: "secret" },
      },
      breadcrumbs: [
        {
          message: "fetch",
          data: { url: `/api/email/unsubscribe?t=${TOKEN}` },
        },
      ],
      exception: {
        values: [{ type: "Error", value: "No invite for bob@example.com" }],
      },
    } as ErrorEvent);

    expect(event.user).toBeUndefined();
    expect(event.server_name).toBeUndefined();
    expect(event.request).toEqual({
      url: "https://app.example.com/api/calendar/[token]",
    });
    expect(event.message).toBe("Login failed for [email]");
    expect(event.breadcrumbs?.[0].data?.url).toBe("/api/email/unsubscribe");
    expect(event.exception?.values?.[0].value).toBe("No invite for [email]");
    expect(JSON.stringify(event)).not.toMatch(
      /secret|example\.com\/api\/calendar\/ab/,
    );
  });
});
