import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { logout } from "@/app/(auth)/actions";
import { Logo } from "@/components/logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Button, buttonClasses } from "@/components/button";
import { JoinForm } from "./join-form";
import { JoinLoggedIn } from "./join-logged-in";

type Invite = { company_name: string; full_name: string; email: string };

// The page an invited person opens from their link.
export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = await createClient();

  const [{ data }, { data: auth }] = await Promise.all([
    supabase.rpc("get_invite", { token }),
    supabase.auth.getClaims(),
  ]);
  const invite = (data as Invite[] | null)?.[0];
  const loggedInEmail = (
    auth?.claims?.email as string | undefined
  )?.toLowerCase();
  const t = await getTranslations("invite");
  const tc = await getTranslations("common");

  return (
    <div className="flex flex-1 flex-col items-center bg-surface px-6 py-6">
      <div className="flex w-full items-center justify-between gap-4">
        <Logo />
        <LanguageSwitcher />
      </div>
      <main className="flex w-full max-w-sm flex-1 flex-col justify-center py-12">
        {!invite ? (
          <>
            <h1 className="type-display text-3xl">{t("broken.title")}</h1>
            <p className="mt-2 text-muted">{t("broken.text")}</p>
            <Link
              href="/"
              className={buttonClasses({
                variant: "secondary",
                className: "mt-8 self-start",
              })}
            >
              {t("broken.home")}
            </Link>
          </>
        ) : (
          <>
            <p className="type-condensed text-lg font-semibold text-muted">
              {t("invited")}
            </p>
            <h1 className="type-display mt-1 text-3xl">
              {t("join", { company: invite.company_name })}
            </h1>
            <p className="mt-2 text-muted">
              {t("hi", { name: invite.full_name.split(" ")[0] })}
            </p>

            {!loggedInEmail && (
              <JoinForm
                token={token}
                email={invite.email}
                fullName={invite.full_name}
              />
            )}

            {loggedInEmail === invite.email && (
              <JoinLoggedIn token={token} companyName={invite.company_name} />
            )}

            {loggedInEmail && loggedInEmail !== invite.email && (
              <div className="mt-8 flex flex-col gap-4">
                <p className="rounded-md border border-line bg-canvas p-3 text-sm text-text">
                  {t.rich("otherAccount", {
                    loggedIn: loggedInEmail,
                    invited: invite.email,
                    b: (chunks) => <strong>{chunks}</strong>,
                  })}
                </p>
                <form action={logout}>
                  <Button type="submit" variant="secondary">
                    {tc("logOut")}
                  </Button>
                </form>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
