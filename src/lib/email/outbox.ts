import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailIsConfigured, sendEmail } from "@/lib/email/send";
import { notificationEmail } from "@/lib/email/templates";
import { createTranslator } from "next-intl";
import { notificationText, type DbTranslator } from "@/lib/db-text";
import { messagesFor } from "@/i18n/messages";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/i18n/locales";

// The database puts an email in the outbox for each notification (migration 0023).
// This sends what's waiting. Two servers never take the same email. Each email is in the
// language of the person who gets it (employees.language).

export const BATCH = 20;
const PAUSE_MS = 500; // Resend only allows a few calls per second

type Waiting = {
  id: string;
  to_email: string;
  company_name: string;
  subject: string;
  body: string | null;
  link: string;
  unsubscribe_token: string;
};

// Returns how many emails it picked up. Never throws: it runs after the response, and a
// problem with email must not break anything else. Without a key, emails stay waiting.
export async function flushOutbox(): Promise<number> {
  try {
    if (!emailIsConfigured()) return 0;
    const admin = createAdminClient();
    if (!admin) return 0;

    const { data, error } = await admin.rpc("claim_emails", {
      how_many: BATCH,
    });
    if (error) {
      console.error(`Email: claim_emails failed (${error.code})`);
      return 0;
    }

    const waiting = data as Waiting[];
    const languages = await languagesOf(
      admin,
      waiting.map((e) => e.id),
    );
    for (const [i, e] of waiting.entries()) {
      if (i > 0) await new Promise((done) => setTimeout(done, PAUSE_MS));
      const locale = languages.get(e.id) ?? DEFAULT_LOCALE;
      const t = createTranslator({
        locale,
        messages: messagesFor(locale),
        namespace: "db",
      }) as unknown as DbTranslator;
      const text = notificationText(e.subject, e.body, t, locale);
      const result = await sendEmail(
        notificationEmail({
          locale,
          to: e.to_email,
          subject: text.title,
          body: text.body,
          link: e.link,
          companyName: e.company_name,
          unsubscribeToken: e.unsubscribe_token,
        }),
        e.id, // if it's picked up twice, it's still sent once
      );
      if (!result.ok) console.error(`Email: not sent (${result.error})`);
      const { error: notSaved } = await admin.rpc("finish_email", {
        email: e.id,
        ok: result.ok,
        error_text: result.error ?? null,
      });
      if (notSaved)
        console.error(`Email: finish_email failed (${notSaved.code})`);
    }
    return waiting.length;
  } catch {
    console.error("Email: sending what's waiting failed");
    return 0;
  }
}

// email id -> the language of the person who gets it. If it can't be read, English.
async function languagesOf(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  ids: string[],
): Promise<Map<string, Locale>> {
  const found = new Map<string, Locale>();
  if (ids.length === 0) return found;
  const { data: emails } = await admin
    .from("email_outbox")
    .select("id, employee_id")
    .in("id", ids);
  const people = [...new Set((emails ?? []).map((e) => e.employee_id))];
  const { data: employees } = people.length
    ? await admin.from("employees").select("id, language").in("id", people)
    : { data: [] };
  const language = new Map(
    (employees ?? []).map((p) => [p.id, p.language] as const),
  );
  for (const e of emails ?? []) {
    const lang = language.get(e.employee_id);
    if (isLocale(lang)) found.set(e.id, lang);
  }
  return found;
}
