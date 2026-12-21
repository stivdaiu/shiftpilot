import "server-only";
import type { Email } from "@/lib/email/send";

// One layout for every email: wordmark, heading, text, one button, footer.
// Inline CSS only. No text or background colours outside the button, so mail apps
// can show it in light or dark mode by themselves.

const escapeHtml = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const FONT =
  "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

// A full address in this app. A link to any other site becomes the start page.
export function appLink(path: string) {
  const base = new URL(process.env.APP_URL ?? "http://localhost:3000");
  const url = URL.canParse(path, base) ? new URL(path, base) : base;
  return (url.origin === base.origin ? url : base).href;
}

function render({
  heading,
  body,
  button,
  footer,
}: {
  heading: string;
  body: string | null;
  button: { label: string; url: string };
  footer: { label: string; url?: string }[];
}) {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;${FONT}">
<div style="max-width:520px;margin:0 auto;padding:32px 20px">
<p style="margin:0 0 28px;font-size:17px;font-weight:700">ShiftPilot</p>
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;font-weight:700">${escapeHtml(heading)}</h1>
${
  body
    ? `<p style="margin:0;font-size:16px;line-height:1.5">${escapeHtml(body).replace(/\r?\n/g, "<br>")}</p>\n`
    : ""
}<p style="margin:28px 0 36px"><a href="${escapeHtml(button.url)}" style="display:inline-block;padding:13px 22px;border-radius:6px;background-color:#f2a93b;color:#16223a;font-size:16px;font-weight:600;text-decoration:none">${escapeHtml(button.label)}</a></p>
<p style="margin:0;padding-top:16px;border-top:1px solid #8a8f9a;font-size:13px;line-height:1.6">${footer
    .map((f) =>
      f.url
        ? `<a href="${escapeHtml(f.url)}" style="color:inherit;text-decoration:underline">${escapeHtml(f.label)}</a>`
        : escapeHtml(f.label),
    )
    .join(" · ")}</p>
</div>
</body>
</html>`;

  const text = [
    "ShiftPilot",
    heading,
    ...(body ? [body] : []),
    `${button.label}: ${button.url}`,
    `--\n${footer.map((f) => (f.url ? `${f.label}: ${f.url}` : f.label)).join("\n")}`,
  ].join("\n\n");

  return { html, text };
}

// The same text as the notification in the bell.
export function notificationEmail(e: {
  to: string;
  subject: string;
  body: string | null;
  link: string;
  companyName: string;
  unsubscribeToken: string;
}): Email {
  const unsubscribe = appLink(
    `/api/email/unsubscribe?t=${encodeURIComponent(e.unsubscribeToken)}`,
  );
  return {
    to: e.to,
    subject: e.subject,
    ...render({
      heading: e.subject,
      body: e.body,
      button: { label: "Open ShiftPilot", url: appLink(e.link) },
      footer: [
        { label: e.companyName },
        { label: "Email settings", url: appLink("/settings#email") },
        { label: "Unsubscribe", url: unsubscribe },
      ],
    }),
    headers: {
      "List-Unsubscribe": `<${unsubscribe}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

// They have no account yet, so there are no email settings to link to.
export function inviteEmail(e: {
  to: string;
  token: string;
  companyName: string;
  invitedBy: string;
}): Email {
  const subject = `Join ${e.companyName} on ShiftPilot`;
  return {
    to: e.to,
    subject,
    ...render({
      heading: subject,
      body: `${e.invitedBy} invited you to ${e.companyName} on ShiftPilot, where you see your shifts and ask for time off.\nSet your password to start. The link works once and expires in 7 days.`,
      button: {
        label: `Join ${e.companyName}`,
        url: appLink(`/invite/${encodeURIComponent(e.token)}`),
      },
      footer: [
        { label: e.companyName },
        { label: "Not expecting this? You can ignore this email." },
      ],
    }),
  };
}
