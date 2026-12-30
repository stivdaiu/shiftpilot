import { getTranslations } from "next-intl/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { browserLocale } from "@/i18n/request";
import { isLocale, type Locale } from "@/i18n/locales";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

// /api/email/unsubscribe?t=<token>, the link at the bottom of every email. No login:
// the token says who it is. Never log the address or the token.
//   GET  -> only asks. Link scanners open links, so opening it must not change anything.
//   POST -> stops the emails: the button here, or "Unsubscribe" in the mail app.
// In the language of the person the token belongs to; else this browser's language.

const tokenIn = (request: Request) =>
  /^[0-9a-f]{64}$/.exec(new URL(request.url).searchParams.get("t") ?? "")?.[0];

async function languageOf(token: string | undefined) {
  const admin = token ? createAdminClient() : null;
  if (!admin || !token) return null;
  const { data: prefs } = await admin
    .from("email_prefs")
    .select("employee_id")
    .eq("unsubscribe_token", token)
    .maybeSingle();
  if (!prefs) return null;
  const { data: person } = await admin
    .from("employees")
    .select("language")
    .eq("id", prefs.employee_id)
    .maybeSingle();
  return isLocale(person?.language) ? person.language : null;
}

const texts = async (request: Request) => {
  const locale =
    (await languageOf(tokenIn(request))) ?? (await browserLocale());
  return {
    locale,
    t: await getTranslations({ locale, namespace: "email.stop" }),
  };
};

// `heading` and `body` are always fixed texts (from the messages).
function page(
  { locale, title }: { locale: Locale; title: string },
  heading: string,
  body = "",
  status = 200,
) {
  return new Response(
    `<!DOCTYPE html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${title}</title>
</head>
<body style="margin:0;font-family:system-ui,sans-serif">
<main style="max-width:26rem;margin:15vh auto 0;padding:0 1.25rem;line-height:1.5">
<p style="font-weight:700">ShiftPilot</p>
<h1 style="font-size:1.4rem;line-height:1.3">${heading}</h1>
${body}
</main>
</body>
</html>`,
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "X-Robots-Tag": "noindex",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      },
    },
  );
}

export async function GET(request: Request) {
  const limit = await rateLimit("unsubscribe");
  if (!limit.ok) return tooManyRequests(limit.retryAfter);
  const { locale, t } = await texts(request);
  const p = { locale, title: t("title") };
  const token = tokenIn(request);
  if (!token) return page(p, t("badLink"), "", 404);
  return page(
    p,
    t("ask"),
    `<p>${t("askText")}</p>
<form method="post" action="/api/email/unsubscribe?t=${token}">
<button type="submit" style="padding:.75rem 1.25rem;border:0;border-radius:6px;background:#f2a93b;color:#16223a;font:inherit;font-weight:600;cursor:pointer">${t("button")}</button>
</form>`,
  );
}

export async function POST(request: Request) {
  const limit = await rateLimit("unsubscribe");
  if (!limit.ok) return tooManyRequests(limit.retryAfter);
  const { locale, t } = await texts(request);
  const p = { locale, title: t("title") };
  const token = tokenIn(request);
  if (!token) return page(p, t("badLink"), "", 404);

  const failed = () => page(p, t("failed"), "", 503);
  const admin = createAdminClient();
  if (!admin) return failed();
  const { data: found, error } = await admin.rpc("unsubscribe_email", {
    token,
  });
  if (error) {
    console.error(`Email: unsubscribe_email failed (${error.code})`);
    return failed();
  }
  if (!found) return page(p, t("badLink"), "", 404);
  return page(p, t("done"), `<p>${t("doneText")}</p>`);
}
