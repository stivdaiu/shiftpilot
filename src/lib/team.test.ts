import { describe, expect, it } from "vitest";
import { employeeSchema, teamOrRole } from "@/lib/team";

const TEAM = "6f1c2a4e-8b3d-4f5a-9c7e-1d2b3a4c5e6f";

const person = (fields: Record<string, unknown> = {}) => ({
  fullName: "Ana Hoxha",
  email: "ana@example.com",
  role: "employee",
  teamId: TEAM,
  ...fields,
});

const errorOf = (fields: Record<string, unknown>) => {
  const result = employeeSchema.safeParse(person(fields));
  return result.success ? null : result.error.issues[0];
};

describe("employeeSchema", () => {
  it("accepts an employee in a team", () => {
    expect(employeeSchema.parse(person())).toMatchObject({
      fullName: "Ana Hoxha",
      role: "employee",
      teamId: TEAM,
    });
  });

  it("needs a team for employees and managers", () => {
    for (const role of ["employee", "manager"]) {
      const issue = errorOf({ role, teamId: undefined });
      expect(issue?.message).toBe("chooseTeam");
      expect(issue?.path).toEqual(["teamId"]);
    }
  });

  it("reads an empty team field as no team", () => {
    expect(errorOf({ teamId: "" })?.message).toBe("chooseTeam");
  });

  it("doesn't need a team for HR", () => {
    expect(errorOf({ role: "hr", teamId: undefined })).toBeNull();
  });

  it("lower-cases the email", () => {
    expect(
      employeeSchema.parse(person({ email: "Ana.Hoxha@Example.COM" })).email,
    ).toBe("ana.hoxha@example.com");
  });

  it("refuses a wrong email, a short name and the owner role", () => {
    // The messages are keys of "errors" in messages/*.json.
    expect(errorOf({ email: "ana@" })?.message).toBe("email");
    expect(errorOf({ fullName: " A " })?.message).toBe("fullName");
    expect(errorOf({ role: "owner" })?.message).toBe("role");
  });

  it("refuses a team that isn't an id from the list", () => {
    expect(errorOf({ teamId: "Kitchen" })?.message).toBe("teamFromList");
  });

  it("makes empty optional fields undefined", () => {
    const parsed = employeeSchema.parse(person({ phone: " ", jobTitle: "" }));
    expect(parsed.phone).toBeUndefined();
    expect(parsed.jobTitle).toBeUndefined();
  });

  it("doesn't take hours or holiday days from the form", () => {
    const parsed = employeeSchema.parse(
      person({ contractHours: 99, annualLeaveDays: 50 }),
    );
    expect(parsed).not.toHaveProperty("contractHours");
    expect(parsed).not.toHaveProperty("annualLeaveDays");
  });
});

describe("teamOrRole", () => {
  const roleName = (role: "owner" | "hr") =>
    role === "owner" ? "Owner" : "HR";

  it("shows the team when there is one", () => {
    expect(teamOrRole("Kitchen", "employee", roleName)).toBe("Kitchen");
    expect(teamOrRole("Kitchen", "hr", roleName)).toBe("Kitchen");
  });

  it("shows the role for owner and HR without a team", () => {
    expect(teamOrRole(null, "owner", roleName)).toBe("Owner");
    expect(teamOrRole(undefined, "hr", roleName)).toBe("HR");
  });

  it("shows nothing for others without a team", () => {
    expect(teamOrRole(null, "employee", roleName)).toBeNull();
    expect(teamOrRole("", "manager", roleName)).toBeNull();
    expect(teamOrRole(null, null, roleName)).toBeNull();
  });
});
