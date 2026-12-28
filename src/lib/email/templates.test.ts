import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appLink, inviteEmail, notificationEmail } from "@/lib/email/templates";

const TOKEN = "ab".repeat(32);

const mail = (
  overrides: Partial<Parameters<typeof notificationEmail>[0]> = {},
) =>
  notificationEmail({
    locale: "en",
    to: "ana@example.com",
    subject: "Approved: Annual leave, 28–31 Dec",
    body: "By Marco",
    link: "/time-off",
    companyName: "Café Tirana",
    unsubscribeToken: TOKEN,
    ...overrides,
  });

beforeEach(() => vi.stubEnv("APP_URL", "https://app.example.com"));
afterEach(() => vi.unstubAllEnvs());

describe("notificationEmail", () => {
  it("keeps HTML in names and text as text", () => {
    const { html } = mail({
      subject: "<script>alert(1)</script> asked for 2 days",
      body: `Note: "<b>sick</b>" & tired`,
      companyName: "<i>Café</i>",
    });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>");
    expect(html).not.toContain("<i>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; asked");
    expect(html).toContain("&quot;&lt;b&gt;sick&lt;/b&gt;&quot; &amp; tired");
    expect(html).toContain("&lt;i&gt;Café&lt;/i&gt;");
  });

  it("uses the subject as the heading", () => {
    const e = mail();
    expect(e.subject).toBe("Approved: Annual leave, 28–31 Dec");
    expect(e.html).toContain(">Approved: Annual leave, 28–31 Dec</h1>");
  });

  it("links the button to APP_URL + the notification's link", () => {
    const { html, text } = mail({ link: "/schedule?week=2026-12-21&team=a" });
    expect(html).toContain(
      'href="https://app.example.com/schedule?week=2026-12-21&amp;team=a"',
    );
    expect(html).toContain(">Open ShiftPilot</a>");
    expect(text).toContain(
      "Open ShiftPilot: https://app.example.com/schedule?week=2026-12-21&team=a",
    );
  });

  it("has an unsubscribe link and the mail app's one-click headers", () => {
    const e = mail();
    const unsubscribe = `https://app.example.com/api/email/unsubscribe?t=${TOKEN}`;
    expect(e.html).toContain(`href="${unsubscribe}"`);
    expect(e.text).toContain(`Unsubscribe: ${unsubscribe}`);
    expect(e.headers).toEqual({
      "List-Unsubscribe": `<${unsubscribe}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
  });

  it("links to the email settings and names the company in the footer", () => {
    const e = mail();
    expect(e.html).toContain('href="https://app.example.com/settings#email"');
    expect(e.html).toContain("Café Tirana");
  });

  it("turns line breaks in the body into <br>", () => {
    expect(mail({ body: "Line 1\nLine 2" }).html).toContain("Line 1<br>Line 2");
  });

  it("writes its own texts in the language of the person who gets it", () => {
    const e = mail({ locale: "sq" });
    expect(e.html).toContain('<html lang="sq">');
    expect(e.html).toContain(">Hapni ShiftPilot</a>");
    expect(e.text).toContain("Çregjistrohuni: https://app.example.com/");
  });
});

describe("appLink", () => {
  it("keeps links inside the app", () => {
    expect(appLink("/time-off")).toBe("https://app.example.com/time-off");
  });

  it("sends links to other sites to the start page", () => {
    for (const link of [
      "https://evil.example/x",
      "//evil.example",
      "javascript:alert(1)",
    ])
      expect(appLink(link)).toBe("https://app.example.com/");
  });
});

describe("inviteEmail", () => {
  it("links the button to the invite and says who invited them", () => {
    const e = inviteEmail({
      locale: "en",
      to: "ana@example.com",
      token: "t0k3n",
      companyName: "Café Tirana",
      invitedBy: "<Stiv>",
    });
    expect(e.subject).toBe("Join Café Tirana on ShiftPilot");
    expect(e.html).toContain('href="https://app.example.com/invite/t0k3n"');
    expect(e.html).toContain("&lt;Stiv&gt; invited you");
    expect(e.html).not.toContain("<Stiv>");
    expect(e.html).toContain(">Accept the invite</a>");
    expect(e.headers).toBeUndefined(); // no account yet, so nothing to unsubscribe from
  });

  it("is in the language of the person who invites", () => {
    const e = inviteEmail({
      locale: "it",
      to: "ana@example.com",
      token: "t0k3n",
      companyName: "Café Tirana",
      invitedBy: "Marco",
    });
    expect(e.subject).toBe("Unisciti a Café Tirana su ShiftPilot");
    expect(e.text).toContain("Marco ti ha invitato in Café Tirana");
    expect(e.html).toContain(">Accetta l’invito</a>");
  });

  it("says in all three languages that the language can be changed", () => {
    const e = inviteEmail({
      locale: "sq",
      to: "ana@example.com",
      token: "t0k3n",
      companyName: "Café Tirana",
      invitedBy: "Marco",
    });
    for (const line of [
      "Shqip: mund ta ndryshoni gjuhën",
      "English: you can change the language after you join.",
      "Italiano: puoi cambiare la lingua",
    ]) {
      expect(e.html).toContain(line);
      expect(e.text).toContain(line);
    }
  });
});
