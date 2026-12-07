import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { logout } from "@/app/(auth)/actions";
import { Logo } from "@/components/logo";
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

  return (
    <div className="flex flex-1 flex-col items-center bg-surface px-6 py-6">
      <div className="w-full">
        <Logo />
      </div>
      <main className="flex w-full max-w-sm flex-1 flex-col justify-center py-12">
        {!invite ? (
          <>
            <h1 className="type-display text-3xl">
              This link doesn&apos;t work
            </h1>
            <p className="mt-2 text-muted">
              It may have expired, been used already, or been replaced by a
              newer link. Ask your manager to send a new one.
            </p>
            <Link
              href="/"
              className={buttonClasses({
                variant: "secondary",
                className: "mt-8 self-start",
              })}
            >
              Go to ShiftPilot
            </Link>
          </>
        ) : (
          <>
            <p className="type-condensed text-lg font-semibold text-muted">
              You&apos;re invited
            </p>
            <h1 className="type-display mt-1 text-3xl">
              Join {invite.company_name}
            </h1>
            <p className="mt-2 text-muted">
              Hi {invite.full_name.split(" ")[0]}, see your shifts and ask for
              holidays from your phone.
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
                  You&apos;re logged in as <strong>{loggedInEmail}</strong>, but
                  this invite is for <strong>{invite.email}</strong>. Log out,
                  then open the link again.
                </p>
                <form action={logout}>
                  <Button type="submit" variant="secondary">
                    Log out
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
