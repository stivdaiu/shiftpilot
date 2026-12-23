// Companies never see each other's data, and people only see what their role allows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb, seedCompany, rejects } from "./setup.mjs";

test("two companies are fully separated", async () => {
  const t = await createDb();
  const a = await seedCompany(t, "Café A");
  const b = await seedCompany(t, "Hotel B");
  for (const table of ["employees", "teams", "leave_types", "leave_requests", "notifications"]) {
    const ids = await t.rows(a.u.owner, `select company_id from public.${table}`);
    assert.ok(ids.every((r) => r.company_id === a.company), `${table} leaks across companies`);
  }
  assert.equal((await t.rows(b.u.owner, `select 1 from public.employees where company_id = $1`, [a.company])).length, 0);
});

test("an employee can't make themselves owner or move company", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  await t.as(a.u.eve, () => t.q(`update public.employees set role = 'owner' where id = $1`, [a.e.eve])).catch(() => null);
  const role = (await t.q(`select role from public.employees where id = $1`, [a.e.eve])).rows[0].role;
  assert.equal(role, "employee");
  await rejects(t.as(a.u.eve, () => t.q(`update public.employees set company_id = gen_random_uuid() where id = $1`, [a.e.eve])));
});

test("an employee sees colleagues only through my_team_members (own team)", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  const names = (await t.rows(a.u.eve, `select full_name from public.my_team_members()`)).map((r) => r.full_name);
  assert.ok(names.includes("Sam Cook"));
  assert.ok(!names.includes("Bea Bar"), "sees another team");
});
