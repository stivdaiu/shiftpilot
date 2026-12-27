"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { removeInvitedEmployee, setEmployeeActive } from "../actions";
import type { FormState } from "@/app/(auth)/actions";
import type { Employee } from "@/lib/team";
import { Button } from "@/components/button";
import { FormMessage } from "@/components/form-message";

// Deactivate / reactivate, or remove someone who never joined.
export function StatusPanel({ employee }: { employee: Employee }) {
  const t = useTranslations("team.access");
  const [state, toggleAction, togglePending] = useActionState<
    FormState,
    FormData
  >(setEmployeeActive, {});
  const [removeState, removeAction, removePending] = useActionState<
    FormState,
    FormData
  >(removeInvitedEmployee, {});
  const isInactive = employee.status === "inactive";

  return (
    <section
      className="rounded-xl border border-line bg-surface p-5 sm:p-6"
      aria-labelledby="access-heading"
    >
      <h2 id="access-heading" className="font-semibold text-ink">
        {t("title")}
      </h2>
      <p className="mt-1 text-sm text-muted">
        {isInactive ? t("inactive") : t("active")}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <form action={toggleAction}>
          <input type="hidden" name="employeeId" value={employee.id} />
          <input
            type="hidden"
            name="active"
            value={isInactive ? "true" : "false"}
          />
          <Button type="submit" variant="secondary" disabled={togglePending}>
            {isInactive ? t("reactivate") : t("deactivate")}
          </Button>
        </form>
        {!employee.hasLogin && (
          <form action={removeAction}>
            <input type="hidden" name="employeeId" value={employee.id} />
            <Button
              type="submit"
              variant="ghost"
              disabled={removePending}
              className="text-danger hover:text-danger"
            >
              {t("remove")}
            </Button>
          </form>
        )}
      </div>
      <div className="mt-3">
        <FormMessage
          error={state.error ?? removeState.error}
          message={state.message}
        />
      </div>
    </section>
  );
}
