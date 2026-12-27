import "server-only";
import { getLocale } from "next-intl/server";
import { dbText } from "@/i18n/server";
import { createClient } from "@/lib/supabase/server";
import type { CurrentEmployee } from "@/lib/auth";
import { MAX_BATCH, sendBatch, sendEmail, type Email } from "@/lib/email/send";
import { inviteEmail } from "@/lib/email/templates";
import type { Locale } from "@/i18n/locales";

// Invite links and the emails with them. These are sent right away, not through the
// outbox: the person has no account yet, and the sender wants to know if it worked.

type Inviter = Pick<CurrentEmployee, "fullName" | "company">;
type Person = { id: string; email: string };

// A new link (valid 7 days). Any older link of this person stops working.
export async function createInvite(
  employeeId: string,
): Promise<{ token: string; error?: undefined } | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_invite", {
    target_employee: employeeId,
  });
  return error
    ? { error: await dbText(error.message) }
    : { token: data as string };
}

const invite = (
  me: Inviter,
  to: string,
  token: string,
  locale: Locale,
): Email =>
  inviteEmail({
    locale,
    to,
    token,
    companyName: me.company.name,
    invitedBy: me.fullName,
  });

export async function emailInvite(
  me: Inviter,
  to: string,
  token: string,
): Promise<boolean> {
  const result = await sendEmail(invite(me, to, token, await getLocale()));
  if (!result.ok) console.error(`Email: invite not sent (${result.error})`);
  return result.ok;
}

const AT_ONCE = 10; // links made at the same time

// Invites many people (an import). Returns how many did NOT get their email.
export async function emailInvites(
  me: Inviter,
  people: Person[],
): Promise<number> {
  const locale = await getLocale();
  const emails: Email[] = [];
  for (let i = 0; i < people.length; i += AT_ONCE) {
    const made = await Promise.all(
      people.slice(i, i + AT_ONCE).map(async (p) => {
        const result = await createInvite(p.id);
        return result.error === undefined
          ? [invite(me, p.email, result.token, locale)]
          : [];
      }),
    );
    emails.push(...made.flat());
  }

  let sent = 0;
  for (let i = 0; i < emails.length; i += MAX_BATCH) {
    const batch = emails.slice(i, i + MAX_BATCH);
    const result = await sendBatch(batch);
    if (result.ok) sent += batch.length;
    else console.error(`Email: invites not sent (${result.error})`);
  }
  return people.length - sent;
}
