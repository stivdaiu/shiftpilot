import { redirect } from "next/navigation";
import { getCurrentEmployee, requireUser } from "@/lib/auth";
import { CompanyForm } from "./company-form";

export default async function OnboardingPage() {
  const user = await requireUser();
  // Already in a company? Go straight to the dashboard.
  if (await getCurrentEmployee()) redirect("/dashboard");

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-bold">Set up your company</h1>
        <p className="text-sm text-gray-600">
          You&apos;ll be the owner. You can add your team next.
        </p>
      </div>
      <CompanyForm defaultName={user.fullName} />
    </main>
  );
}
