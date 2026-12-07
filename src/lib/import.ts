// Turns the rows of an Excel/CSV file into employee records.
// Runs in the browser (for the preview) and its output is checked again on the server.

export const IMPORT_FIELDS = [
  "fullName",
  "email",
  "role",
  "teamName",
  "contractHours",
  "annualLeaveDays",
  "phone",
  "jobTitle",
  "startDate",
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number];
export type ImportRecord = Partial<Record<ImportField, string>>;

// Column titles we recognise (lowercase). People name columns in different ways.
const HEADER_ALIASES: Record<ImportField, string[]> = {
  fullName: [
    "full name",
    "name",
    "employee",
    "employee name",
    "emri",
    "emri i plotë",
  ],
  email: ["email", "e-mail", "email address"],
  role: ["role", "roli"],
  teamName: ["team", "department", "location", "ekipi"],
  contractHours: [
    "hours per week",
    "hours",
    "weekly hours",
    "contract hours",
    "orë në javë",
  ],
  annualLeaveDays: [
    "holiday days",
    "holiday days per year",
    "leave days",
    "annual leave",
    "pushime",
  ],
  phone: ["phone", "phone number", "mobile", "telefon"],
  jobTitle: ["job title", "position", "title", "pozicioni"],
  startDate: ["start date", "started", "data e fillimit"],
};

export const TEMPLATE_HEADERS = [
  "Full name",
  "Email",
  "Role",
  "Team",
  "Hours per week",
  "Holiday days",
  "Phone",
  "Job title",
  "Start date",
];

function fieldFor(header: unknown): ImportField | null {
  const h = String(header ?? "")
    .trim()
    .toLowerCase();
  for (const field of IMPORT_FIELDS) {
    if (HEADER_ALIASES[field].includes(h)) return field;
  }
  return null;
}

// Excel gives dates as Date objects and numbers as numbers. Everything becomes text.
function cellToText(cell: unknown): string {
  if (cell === null || cell === undefined) return "";
  if (cell instanceof Date) return cell.toISOString().slice(0, 10); // YYYY-MM-DD
  return String(cell).trim();
}

// Roles can be written as "Manager", "manager", "HR", etc.
function normaliseRole(value: string) {
  const v = value.toLowerCase();
  if (v === "" || v === "employee" || v === "staff") return "employee";
  if (v === "manager") return "manager";
  if (v === "hr" || v === "human resources") return "hr";
  return value; // unknown: the validation will report it
}

export function rowsToRecords(rows: unknown[][]): {
  records: ImportRecord[];
  missing: string[];
} {
  const [header = [], ...body] = rows;
  const fields = header.map(fieldFor);

  const missing: string[] = [];
  if (!fields.includes("fullName")) missing.push("Full name");
  if (!fields.includes("email")) missing.push("Email");

  const records = body
    .map((row) => {
      const record: ImportRecord = {};
      fields.forEach((field, i) => {
        if (field) record[field] = cellToText(row[i]);
      });
      record.role = normaliseRole(record.role ?? "");
      if (!record.contractHours) record.contractHours = "40";
      return record;
    })
    // Skip completely empty lines.
    .filter((r) => r.fullName || r.email);

  return { records, missing };
}
