"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import Papa from "papaparse";
import { readSheet } from "read-excel-file/browser";
import { Download, FileSpreadsheet } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { rowsToRecords, type ImportRecord } from "@/lib/import";
import { importEmployeeSchema, type Role } from "@/lib/team";
import { importEmployees, type ImportResult } from "./actions";
import { Badge } from "@/components/badge";
import { Button, buttonClasses } from "@/components/button";
import { FormMessage } from "@/components/form-message";

type Checked = { record: ImportRecord; error?: string };

// Reads the file in the browser. Nothing is uploaded until you press "Import".
async function readRows(file: File): Promise<unknown[][]> {
  if (file.name.toLowerCase().endsWith(".csv")) {
    const text = await file.text();
    return Papa.parse<string[]>(text, { skipEmptyLines: true }).data;
  }
  return readSheet(file);
}

const ROLES: string[] = ["owner", "hr", "manager", "employee"] satisfies Role[];

// Checks every row with the same rules the server uses, to show problems before importing.
// `text` turns a message key ("errors.email") into a sentence in the user's language.
function check(
  records: ImportRecord[],
  text: (key: string) => string,
): Checked[] {
  const seen = new Set<string>();
  return records.map((record) => {
    const parsed = importEmployeeSchema.safeParse(record);
    if (!parsed.success)
      return { record, error: text(parsed.error.issues[0].message) };
    if (seen.has(parsed.data.email))
      return { record, error: text("emailTwice") };
    seen.add(parsed.data.email);
    return { record };
  });
}

export function ImportForm({ companyLeaveDays }: { companyLeaveDays: number }) {
  const t = useTranslations("team.import");
  const tc = useTranslations("common");
  const te = useTranslations("errors");
  const locale = useLocale();
  const hasError = te.has as (key: string) => boolean;
  const errorText = (key: string) =>
    key === "emailTwice"
      ? t("emailTwice")
      : hasError(key)
        ? te(key as "invalid")
        : te("invalid");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<Checked[]>([]);
  const [fileError, setFileError] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, startTransition] = useTransition();

  const ready = rows.filter((r) => !r.error);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setRows([]);
    setFileError("");
    setResult(null);
    if (!file) return;
    setFileName(file.name);
    try {
      const { records, missing } = rowsToRecords(await readRows(file));
      if (missing.length)
        return setFileError(
          t("missingColumns", {
            columns: missing.map((c) => t(`columns.${c}`)).join(", "),
          }),
        );
      if (!records.length) return setFileError(t("noPeople"));
      setRows(check(records, errorText));
    } catch {
      setFileError(t("unreadable"));
    }
  }

  function onImport() {
    startTransition(async () => {
      setResult(await importEmployees(ready.map((r) => r.record)));
    });
  }

  if (result && !result.error) {
    return (
      <div className="flex flex-col gap-4">
        <FormMessage
          message={
            result.added && result.notEmailed === 0
              ? t("addedEmailed", { count: result.added ?? 0 })
              : t("added", { count: result.added ?? 0 })
          }
        />
        {!!result.notEmailed && (
          <FormMessage
            notice={
              result.notEmailed === result.added
                ? t("emailFailedAll")
                : t("emailFailedSome", { count: result.notEmailed })
            }
          />
        )}
        {!!result.skipped?.length && (
          <div className="rounded-md border border-line p-4 text-sm">
            <p className="font-semibold text-ink">
              {t("notAdded", { count: result.skipped.length })}
            </p>
            <ul className="mt-2 flex flex-col gap-1 text-muted">
              {result.skipped.map((s) => (
                <li key={s.line}>
                  {t("skippedLine", {
                    line: s.line,
                    who: s.who,
                    reason: s.reason,
                  })}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-sm text-muted">
          {result.notEmailed === 0 ? t("afterEmailed") : t("afterLinks")}
        </p>
        <Link
          href="/team"
          className={buttonClasses({ className: "self-start" })}
        >
          {t("goToTeam")}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <label
          className={buttonClasses({
            className:
              "cursor-pointer focus-within:outline-2 focus-within:outline-amber",
          })}
        >
          <FileSpreadsheet className="size-4" aria-hidden="true" />
          {fileName ? t("chooseAnother") : t("choose")}
          <input
            type="file"
            accept=".xlsx,.csv"
            onChange={onFile}
            className="sr-only"
          />
        </label>
        <a
          // the column names in the user's language (all languages are read back)
          href={
            locale === "en"
              ? "/staff-template.csv"
              : `/staff-template.${locale}.csv`
          }
          download
          className={buttonClasses({ variant: "ghost" })}
        >
          <Download className="size-4" aria-hidden="true" />
          {t("template")}
        </a>
        {fileName && <span className="text-sm text-muted">{fileName}</span>}
      </div>

      <FormMessage error={fileError || result?.error} />

      {rows.length > 0 && (
        <>
          <p className="text-sm text-text">
            {t.rich(rows.length > ready.length ? "readyProblems" : "ready", {
              ready: ready.length,
              bad: rows.length - ready.length,
              ok: (chunks) => <strong className="text-ink">{chunks}</strong>,
              problem: (chunks) => (
                <strong className="text-danger">{chunks}</strong>
              ),
            })}
          </p>

          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-canvas text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    {t("line")}
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    {t("name")}
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    {t("email")}
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    {t("role")}
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    {t("team")}
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2 text-right font-semibold"
                  >
                    {t("hours")}
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2 text-right font-semibold"
                  >
                    {t("holidayDays")}
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    {t("check")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map(({ record: r, error }, i) => (
                  <tr key={i} className={error ? "bg-danger/5" : undefined}>
                    <td className="type-condensed px-3 py-2 text-muted">
                      {i + 2}
                    </td>
                    <td className="px-3 py-2 font-medium text-ink">
                      {r.fullName}
                    </td>
                    <td className="px-3 py-2 text-text">{r.email}</td>
                    <td className="px-3 py-2 text-text">
                      {r.role && ROLES.includes(r.role)
                        ? tc(`roles.${r.role as Role}`)
                        : r.role}
                    </td>
                    <td className="px-3 py-2 text-text">{r.teamName}</td>
                    <td className="type-condensed px-3 py-2 text-right">
                      {r.contractHours}
                    </td>
                    <td className="type-condensed px-3 py-2 text-right">
                      {r.annualLeaveDays || (
                        <span className="text-muted">{companyLeaveDays}</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {error ? (
                        <span className="text-danger">{error}</span>
                      ) : (
                        <Badge tone="leaf">OK</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <Button
              onClick={onImport}
              disabled={pending || ready.length === 0}
              size="lg"
            >
              {pending
                ? t("importing")
                : t("importCount", { count: ready.length })}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
