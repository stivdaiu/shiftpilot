import { redirect } from "next/navigation";
import { getCurrentEmployee } from "@/lib/auth";
import { logout } from "@/app/(auth)/actions";

const ROLE_LABELS = {
  owner: "Owner",
  hr: "HR",
  manager: "Manager",
  employee: "Employee",
} as const;

export default async function DashboardPage() {
  const employee = await getCurrentEmployee();
  // Logged in but no company yet? Finish onboarding first.
  if (!employee) redirect("/onboarding");

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-6">
      <header className="flex items-center justify-between border-b pb-4">
        <div>
          <p className="text-sm text-gray-500">{employee.company.name}</p>
          <h1 className="text-2xl font-bold">
            Welcome, {employee.fullName.split(" ")[0]}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <span className="rounded-full bg-gray-100 px-3 py-1 text-sm font-medium">
            {ROLE_LABELS[employee.role]}
          </span>
          <form action={logout}>
            <button className="text-sm text-gray-600 underline hover:text-black">
              Log out
            </button>
          </form>
        </div>
      </header>

      <section className="rounded-xl border border-dashed p-8 text-center text-gray-500">
        Your dashboard is ready. Next step: add your team.
      </section>
    </main>
  );
}
