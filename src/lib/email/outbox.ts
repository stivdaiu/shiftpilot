import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailIsConfigured, sendEmail } from "@/lib/email/send";
import { notificationEmail } from "@/lib/email/templates";

// The database puts an email in the outbox for each notification (migration 0023).
// This sends what's waiting. Two servers never take the same email.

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
    for (const [i, e] of waiting.entries()) {
      if (i > 0) await new Promise((done) => setTimeout(done, PAUSE_MS));
      const result = await sendEmail(
        notificationEmail({
          to: e.to_email,
          subject: e.subject,
          body: e.body,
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
