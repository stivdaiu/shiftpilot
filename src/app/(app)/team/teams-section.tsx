"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { FormState } from "@/app/(auth)/actions";
import type { TeamInfo } from "@/lib/team";
import { FormMessage } from "@/components/form-message";
import { addTeam, deleteTeam, renameTeam } from "./teams-actions";

const INPUT =
  "h-10 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 text-ink focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50";
const SMALL_BUTTON =
  "inline-flex h-10 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-sm font-semibold text-ink hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber/50 disabled:opacity-50";

// Teams (owner/HR): add, rename, delete. Owner and HR aren't in a team: they see every team.
export function TeamsSection({ teams }: { teams: TeamInfo[] }) {
  const t = useTranslations("team.teams");
  return (
    <section
      id="teams"
      aria-labelledby="teams-heading"
      className="scroll-mt-8 rounded-xl border border-line bg-surface"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
        <h2 id="teams-heading" className="font-semibold text-ink">
          {t("title")}
        </h2>
        <p className="text-sm text-muted">{t("intro")}</p>
      </div>
      {teams.length === 0 ? (
        <p className="px-5 py-4 text-sm text-muted sm:px-6">{t("empty")}</p>
      ) : (
        <ul className="divide-y divide-line">
          {teams.map((team) => (
            <TeamRow key={team.id} team={team} />
          ))}
        </ul>
      )}
      <div className="border-t border-line px-5 py-4 sm:px-6">
        <AddTeamForm />
      </div>
    </section>
  );
}

type State = FormState & { sent?: number };

function AddTeamForm() {
  const t = useTranslations("team.teams");
  // `sent` changes after each added team, which empties the field.
  const [state, action, pending] = useActionState<State, FormData>(
    async (prev, formData) => {
      const result = await addTeam(prev, formData);
      return { ...result, sent: (prev.sent ?? 0) + (result.message ? 1 : 0) };
    },
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-2">
      <div className="flex gap-2">
        <label htmlFor="new-team" className="sr-only">
          {t("newName")}
        </label>
        <input
          key={state.sent ?? 0}
          id="new-team"
          name="name"
          required
          maxLength={60}
          placeholder={t("placeholder")}
          className={INPUT}
        />
        <button type="submit" disabled={pending} className={SMALL_BUTTON}>
          <Plus className="size-4" aria-hidden="true" />
          {t("add")}
        </button>
      </div>
      <FormMessage error={state.error} message={state.message} />
    </form>
  );
}

function TeamRow({ team }: { team: TeamInfo }) {
  const t = useTranslations("team.teams");
  const tc = useTranslations("common");
  const [editing, setEditing] = useState(false);
  const [renameState, rename, renaming] = useActionState<FormState, FormData>(
    async (prev, formData) => {
      const result = await renameTeam(prev, formData);
      if (result.message) setEditing(false);
      return result;
    },
    {},
  );
  const [deleteState, remove, deleting] = useActionState<FormState, FormData>(
    deleteTeam,
    {},
  );
  const error = renameState.error ?? deleteState.error;

  return (
    <li className="px-5 py-3 sm:px-6">
      {editing ? (
        <form action={rename} className="flex gap-2">
          <input type="hidden" name="teamId" value={team.id} />
          <label htmlFor={`team-${team.id}`} className="sr-only">
            {t("name")}
          </label>
          <input
            id={`team-${team.id}`}
            name="name"
            defaultValue={team.name}
            required
            maxLength={60}
            autoFocus
            className={INPUT}
          />
          <button type="submit" disabled={renaming} className={SMALL_BUTTON}>
            {tc("save")}
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="h-10 px-2 text-sm font-semibold text-muted hover:text-ink"
          >
            {tc("cancel")}
          </button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <Link
              href={`/team?team=${team.id}`}
              className="font-semibold text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-amber"
            >
              {team.name}
            </Link>{" "}
            <p className="text-sm text-muted">
              {team.managerName
                ? t("manager", { name: team.managerName })
                : t("noManager")}
              , {t("members", { count: team.members })}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label={t("renameLabel", { name: team.name })}
              title={t("rename")}
              className="rounded-md p-2 text-muted hover:bg-canvas hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
            >
              <Pencil className="size-4" aria-hidden="true" />
            </button>
            <form action={remove}>
              <input type="hidden" name="teamId" value={team.id} />
              <button
                type="submit"
                disabled={deleting || team.members > 0}
                aria-label={t("deleteLabel", { name: team.name })}
                title={team.members > 0 ? t("moveFirst") : t("delete")}
                className="rounded-md p-2 text-muted hover:bg-danger/10 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber/50 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </li>
  );
}
