import "server-only";
import { createTranslator } from "next-intl";
import type { Email } from "@/lib/email/send";
import { messagesFor } from "@/i18n/messages";
import type { Locale } from "@/i18n/locales";

// The email's own texts (button, footer) in the language of the person who gets it.
const texts = (locale: Locale) =>
  createTranslator({
    locale,
    messages: messagesFor(locale),
    namespace: "email",
  });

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

// At the bottom of the invite, in all three languages: they haven't chosen one yet.
const LANGUAGES = [
  "Shqip: mund ta ndryshoni gjuhën pasi të bashkoheni.",
  "English: you can change the language after you join.",
  "Italiano: puoi cambiare la lingua dopo l’iscrizione.",
];

const FONT =
  "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

// A full address in this app. A link to any other site becomes the start page.
export function appLink(path: string) {
  const base = new URL(process.env.APP_URL ?? "http://localhost:3000");
  const url = URL.canParse(path, base) ? new URL(path, base) : base;
  return (url.origin === base.origin ? url : base).href;
}

function render({
  locale,
  heading,
  body,
  button,
  footer,
  lines = [],
}: {
  locale: Locale;
  heading: string;
  body: string | null;
  button: { label: string; url: string };
  footer: { label: string; url?: string }[];
  lines?: string[]; // small lines under the footer
}) {
  const html = `<!DOCTYPE html>
<html lang="${locale}">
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
${lines
  .map(
    (
      l,
    ) => `<p style="margin:8px 0 0;font-size:13px;line-height:1.6">${escapeHtml(l)}</p>
`,
  )
  .join("")}</div>
</body>
</html>`;

  const text = [
    "ShiftPilot",
    heading,
    ...(body ? [body] : []),
    `${button.label}: ${button.url}`,
    `--\n${footer.map((f) => (f.url ? `${f.label}: ${f.url}` : f.label)).join("\n")}`,
    ...(lines.length ? [lines.join("\n")] : []),
  ].join("\n\n");

  return { html, text };
}

// The same text as the notification in the bell (already in their language).
export function notificationEmail(e: {
  locale: Locale;
  to: string;
  subject: string;
  body: string | null;
  link: string;
  companyName: string;
  unsubscribeToken: string;
}): Email {
  const t = texts(e.locale);
  const unsubscribe = appLink(
    `/api/email/unsubscribe?t=${encodeURIComponent(e.unsubscribeToken)}`,
  );
  return {
    to: e.to,
    subject: e.subject,
    ...render({
      locale: e.locale,
      heading: e.subject,
      body: e.body,
      button: { label: t("open"), url: appLink(e.link) },
      footer: [
        { label: e.companyName },
        { label: t("settings"), url: appLink("/settings#email") },
        { label: t("unsubscribe"), url: unsubscribe },
      ],
    }),
    headers: {
      "List-Unsubscribe": `<${unsubscribe}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

// They have no account yet, so there are no email settings to link to.
// In the language of the person who invites (the invited person has no settings yet).
export function inviteEmail(e: {
  locale: Locale;
  to: string;
  token: string;
  companyName: string;
  invitedBy: string;
}): Email {
  const t = texts(e.locale);
  const company = e.companyName;
  const subject = t("invite.subject", { company });
  return {
    to: e.to,
    subject,
    ...render({
      locale: e.locale,
      heading: subject,
      body: t("invite.body", { company, inviter: e.invitedBy }),
      button: {
        label: t("invite.button"),
        url: appLink(`/invite/${encodeURIComponent(e.token)}`),
      },
      footer: [{ label: company }, { label: t("invite.ignore") }],
      lines: LANGUAGES,
    }),
  };
}
