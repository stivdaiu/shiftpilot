"use client";

import { useActionState, useState } from "react";
import { Check, Copy, Mail, MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { createInviteLink, type InviteState } from "../actions";
import { buttonClasses } from "@/components/button";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";

// Creates an invite link and makes it easy to share (copy, WhatsApp or email).
export function InvitePanel({
  employeeId,
  firstName,
  companyName,
  expiresAt,
  canEmail,
}: {
  employeeId: string;
  firstName: string;
  companyName: string;
  expiresAt: string | null;
  canEmail: boolean; // emails are set up on this server
}) {
  const t = useTranslations("team.invite");
  const [state, formAction, pending] = useActionState<InviteState, FormData>(
    createInviteLink,
    {},
  );
  const [copied, setCopied] = useState(false);

  const message = state.link
    ? t("whatsapp", {
        name: firstName,
        company: companyName,
        link: state.link,
      })
    : "";

  async function copy() {
    if (!state.link) return;
    await navigator.clipboard.writeText(state.link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section
      className="rounded-xl border border-amber/50 bg-amber/10 p-5 sm:p-6"
      aria-labelledby="invite-heading"
    >
      <h2 id="invite-heading" className="font-semibold text-ink">
        {t("title", { name: firstName })}
      </h2>

      {!state.link && (
        <>
          <p className="mt-1 text-sm text-text">
            {expiresAt && new Date(expiresAt) > new Date()
              ? t("existing")
              : t("intro")}
          </p>
          <form action={formAction} className="mt-4 sm:max-w-56">
            <input type="hidden" name="employeeId" value={employeeId} />
            <SubmitButton pendingText={t("creating")}>
              {t("create")}
            </SubmitButton>
          </form>
        </>
      )}

      {state.link && (
        <div className="mt-3 flex flex-col gap-3">
          <p className="text-sm text-text">
            {t("sendThis", { name: firstName })}
          </p>
          <input
            readOnly
            value={state.link}
            onFocus={(e) => e.currentTarget.select()}
            aria-label={t("link")}
            className="type-condensed h-11 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink"
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copy} className={buttonClasses()}>
              {copied ? (
                <Check className="size-4" aria-hidden="true" />
              ) : (
                <Copy className="size-4" aria-hidden="true" />
              )}
              {copied ? t("copied") : t("copy")}
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(message)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses({ variant: "secondary" })}
            >
              <MessageCircle className="size-4" aria-hidden="true" />
              {t("sendWhatsapp")}
            </a>
          </div>
        </div>
      )}

      {canEmail && (
        <form action={formAction} className="mt-3">
          <input type="hidden" name="employeeId" value={employeeId} />
          <input type="hidden" name="intent" value="email" />
          <button
            type="submit"
            disabled={pending}
            className={buttonClasses({ variant: "secondary" })}
          >
            <Mail className="size-4" aria-hidden="true" />
            {expiresAt ? t("emailAgain") : t("email")}
          </button>
        </form>
      )}

      {(state.error || state.message) && (
        <div className="mt-3">
          <FormMessage error={state.error} message={state.message} />
        </div>
      )}
    </section>
  );
}
