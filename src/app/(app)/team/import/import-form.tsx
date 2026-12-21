"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import Papa from "papaparse";
import { readSheet } from "read-excel-file/browser";
import { Download, FileSpreadsheet } from "lucide-react";
import { rowsToRecords, type ImportRecord } from "@/lib/import";
import { importEmployeeSchema, ROLE_LABELS } from "@/lib/team";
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

// Checks every row with the same rules the server uses, to show problems before importing.
function check(records: ImportRecord[]): Checked[] {
  const seen = new Set<string>();
  return records.map((record) => {
    const parsed = importEmployeeSchema.safeParse(record);
    if (!parsed.success)
      return { record, error: parsed.error.issues[0].message };
    if (seen.has(parsed.data.email))
      return { record, error: "This email appears twice in the file" };
    seen.add(parsed.data.email);
    return { record };
  });
}

export function ImportForm({ companyLeaveDays }: { companyLeaveDays: number }) {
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
          `The file needs these columns: ${missing.join(", ")}. Use the template.`,
        );
      if (!records.length) return setFileError("The file has no people in it.");
      setRows(check(records));
    } catch {
      setFileError(
        "This file can't be read. Save it as .xlsx or .csv and try again.",
      );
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
          message={`${result.added} ${result.added === 1 ? "person was" : "people were"} added to your team.${result.added && result.notEmailed === 0 ? " Their invites were emailed." : ""}`}
        />
        {!!result.notEmailed && (
          <FormMessage
            notice={
              result.notEmailed === result.added
                ? "Couldn't email the invites. Copy the links instead."
                : `Couldn't email ${result.notEmailed} of the invites. Copy the links instead.`
            }
          />
        )}
        {!!result.skipped?.length && (
          <div className="rounded-md border border-line p-4 text-sm">
            <p className="font-semibold text-ink">
              Not added ({result.skipped.length})
            </p>
            <ul className="mt-2 flex flex-col gap-1 text-muted">
              {result.skipped.map((s) => (
                <li key={s.line}>
                  Line {s.line}, {s.who}: {s.reason}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-sm text-muted">
          {result.notEmailed === 0
            ? "To send an invite again or copy a link, open the person on the Team page."
            : "Open each person on the Team page to create their invite link."}
        </p>
        <Link
          href="/team"
          className={buttonClasses({ className: "self-start" })}
        >
          Go to Team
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
          {fileName ? "Choose another file" : "Choose Excel or CSV file"}
          <input
            type="file"
            accept=".xlsx,.csv"
            onChange={onFile}
            className="sr-only"
          />
        </label>
        <a
          href="/staff-template.csv"
          download
          className={buttonClasses({ variant: "ghost" })}
        >
          <Download className="size-4" aria-hidden="true" />
          Download template
        </a>
        {fileName && <span className="text-sm text-muted">{fileName}</span>}
      </div>

      <FormMessage error={fileError || result?.error} />

      {rows.length > 0 && (
        <>
          <p className="text-sm text-text">
            <strong className="text-ink">{ready.length}</strong> ready to import
            {rows.length > ready.length && (
              <>
                ,{" "}
                <strong className="text-danger">
                  {rows.length - ready.length}
                </strong>{" "}
                with problems (they&apos;ll be skipped)
              </>
            )}
            .
          </p>

          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-canvas text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Line
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Name
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Email
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Role
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Team
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2 text-right font-semibold"
                  >
                    Hours
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2 text-right font-semibold"
                  >
                    Holiday days
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Check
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
                      {ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] ??
                        r.role}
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
                ? "Importing…"
                : `Import ${ready.length} ${ready.length === 1 ? "person" : "people"}`}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
