import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailIsConfigured, sendEmail } from "@/lib/email/send";
import { reportError } from "@/lib/sentry/report";
import { notificationEmail } from "@/lib/email/templates";
import { createTranslator } from "next-intl";
import { notificationText, type DbTranslator } from "@/lib/db-text";
import {
  formatNotification,
  type NotificationTranslator,
} from "@/lib/notifications/format";
import { messagesFor } from "@/i18n/messages";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/locales";

// The database puts an email in the outbox for each notification (migration 0023).
// This sends what's waiting. Two servers never take the same email. Each email is in the
// language of the person who gets it (0025: the outbox keeps it, with the facts).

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
  kind: string | null;
  params: Record<string, unknown> | null;
  language: string | null;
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
      reportError("email", error);
      return 0;
    }

    const waiting = data as Waiting[];
    for (const [i, e] of waiting.entries()) {
      if (i > 0) await new Promise((done) => setTimeout(done, PAUSE_MS));
      const text = emailText(e);
      const locale = text.locale;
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
      if (!result.ok) {
        console.error(`Email: not sent (${result.error})`);
        reportError("email", { code: result.error });
      }
      const { error: notSaved } = await admin.rpc("finish_email", {
        email: e.id,
        ok: result.ok,
        error_text: result.error ?? null,
      });
      if (notSaved)
        console.error(`Email: finish_email failed (${notSaved.code})`);
    }
    return waiting.length;
  } catch (e) {
    console.error("Email: sending what's waiting failed");
    reportError("email", e);
    return 0;
  }
}

// The subject and text in the person's language: written from the facts, or (older
// emails without facts) the English text, translated where it's recognised.
function emailText(e: Waiting) {
  const locale = isLocale(e.language) ? e.language : DEFAULT_LOCALE;
  const messages = messagesFor(locale);
  if (e.kind && e.params && Object.keys(e.params).length > 0) {
    const t = createTranslator({
      locale,
      messages,
      namespace: "notifications.text",
    }) as unknown as NotificationTranslator;
    return {
      locale,
      ...formatNotification(
        { kind: e.kind, params: e.params, title: e.subject, body: e.body },
        t,
        locale,
      ),
    };
  }
  const t = createTranslator({
    locale,
    messages,
    namespace: "db",
  }) as unknown as DbTranslator;
  return { locale, ...notificationText(e.subject, e.body, t, locale) };
}
