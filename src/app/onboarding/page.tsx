import { redirect } from "next/navigation";
import { getCurrentEmployee, requireUser } from "@/lib/auth";
import { Logo } from "@/components/logo";
import { CompanyForm } from "./company-form";

export default async function OnboardingPage() {
  const user = await requireUser();
  // Already in a company? Continue where they left off.
  const employee = await getCurrentEmployee();
  if (employee)
    redirect(
      employee.company.onboarded ? "/dashboard" : "/onboarding/settings",
    );

  return (
    <div className="flex flex-1 flex-col items-center bg-surface px-6 py-6">
      <div className="w-full">
        <Logo />
      </div>
      <main className="flex w-full max-w-sm flex-1 flex-col justify-center py-12">
        <p className="type-condensed text-lg font-semibold text-muted">
          Step 1 of 2
        </p>
        <h1 className="type-display mt-1 text-3xl">Add your company</h1>
        <p className="mt-2 text-muted">
          You&apos;ll be its owner. Next, you can invite your team.
        </p>
        <CompanyForm defaultName={user.fullName} />
      </main>
    </div>
  );
}
