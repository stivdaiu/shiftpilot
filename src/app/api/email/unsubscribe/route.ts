import { createAdminClient } from "@/lib/supabase/admin";

// /api/email/unsubscribe?t=<token>, the link at the bottom of every email. No login:
// the token says who it is. Never log the address or the token.
//   GET  -> only asks. Link scanners open links, so opening it must not change anything.
//   POST -> stops the emails: the button here, or "Unsubscribe" in the mail app.

const BAD_LINK = "This link doesn't work any more.";

const tokenIn = (request: Request) =>
  /^[0-9a-f]{64}$/.exec(new URL(request.url).searchParams.get("t") ?? "")?.[0];

// `heading` and `body` are always fixed texts from this file.
function page(heading: string, body = "", status = 200) {
  return new Response(
    `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>ShiftPilot emails</title>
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
  const token = tokenIn(request);
  if (!token) return page(BAD_LINK, "", 404);
  return page(
    "Stop ShiftPilot emails?",
    `<p>You still see everything in the bell in ShiftPilot.</p>
<form method="post" action="/api/email/unsubscribe?t=${token}">
<button type="submit" style="padding:.75rem 1.25rem;border:0;border-radius:6px;background:#f2a93b;color:#16223a;font:inherit;font-weight:600;cursor:pointer">Stop emails</button>
</form>`,
  );
}

export async function POST(request: Request) {
  const token = tokenIn(request);
  if (!token) return page(BAD_LINK, "", 404);

  const failed = () =>
    page("Something went wrong. Please try again later.", "", 503);
  const admin = createAdminClient();
  if (!admin) return failed();
  const { data: found, error } = await admin.rpc("unsubscribe_email", {
    token,
  });
  if (error) {
    console.error(`Email: unsubscribe_email failed (${error.code})`);
    return failed();
  }
  if (!found) return page(BAD_LINK, "", 404);
  return page(
    "You won't get ShiftPilot emails any more.",
    "<p>You can turn them on again in Settings.</p>",
  );
}
