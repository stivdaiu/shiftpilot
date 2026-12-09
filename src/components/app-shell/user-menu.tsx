import { redirect } from "next/navigation";
import { LogOut } from "lucide-react";
import { getCurrentEmployee } from "@/lib/auth";
import { logout } from "@/app/(auth)/actions";

const ROLE_LABELS = {
  owner: "Owner",
  hr: "HR",
  manager: "Manager",
  employee: "Employee",
} as const;

function initials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

// Who is logged in, their company and role, and the log out button.
// `compact` is the phone version for the top bar.
export async function UserMenu({ compact = false }: { compact?: boolean }) {
  const employee = await getCurrentEmployee();
  if (!employee) redirect("/onboarding");

  return (
    <div className="flex items-center gap-3 collapsed:flex-col">
      <span
        title={employee.fullName}
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber text-sm font-bold text-[#16223a]"
        aria-hidden="true"
      >
        {initials(employee.fullName)}
      </span>
      {!compact && (
        <div className="min-w-0 flex-1 collapsed:hidden">
          <p className="truncate text-sm font-semibold text-ink">
            {employee.fullName}
          </p>
          <p className="truncate text-xs text-muted">
            {ROLE_LABELS[employee.role]} at {employee.company.name}
          </p>
        </div>
      )}
      <form action={logout}>
        <button
          type="submit"
          className="flex size-9 items-center justify-center rounded-md text-muted transition hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:outline-amber"
        >
          <LogOut className="size-[18px]" aria-hidden="true" />
          <span className="sr-only">Log out</span>
        </button>
      </form>
    </div>
  );
}

export function UserMenuSkeleton() {
  return (
    <div className="flex items-center gap-3" aria-hidden="true">
      <span className="size-9 animate-pulse rounded-full bg-canvas" />
      <span className="h-4 flex-1 animate-pulse rounded bg-canvas collapsed:hidden" />
    </div>
  );
}
