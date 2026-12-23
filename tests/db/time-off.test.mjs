// Time off: requests, who decides, and the "managers can approve" switch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb, seedCompany, dates, rejects } from "./setup.mjs";

async function ask(t, a, user, from, to) {
  return (await t.one(user, `select public.request_leave($1, $2, $3, null) id`, [a.annual, from, to])).id;
}

test("an employee asks, their manager approves, the employee is notified", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  await t.q(`update public.companies set ai_approvals_enabled = false where id = $1`, [a.company]).catch(() => null);
  const d = await dates(t);
  const id = await ask(t, a, a.u.eve, d.day(1), d.day(2));
  await t.one(a.u.manager, `select public.decide_leave($1, true)`, [id]);
  assert.equal((await t.q(`select status from public.leave_requests where id = $1`, [id])).rows[0].status, "approved");
  const n = await t.rows(a.u.eve, `select kind from public.notifications`);
  assert.ok(n.some((x) => x.kind === "request_approved"));
});

test("nobody decides their own request; another team's manager can't decide", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  const d = await dates(t);
  const mine = await ask(t, a, a.u.manager, d.day(1), d.day(1));
  await rejects(t.one(a.u.manager, `select public.decide_leave($1, true)`, [mine]));
  const bars = await ask(t, a, a.u.bar, d.day(1), d.day(1));
  await rejects(t.one(a.u.manager, `select public.decide_leave($1, true)`, [bars]));
});

test("with the switch off, only HR and the owner decide", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  const d = await dates(t);
  await t.q(`update public.companies set managers_can_approve = false where id = $1`, [a.company]);
  const id = await ask(t, a, a.u.eve, d.day(3), d.day(3));
  const msg = await rejects(t.one(a.u.manager, `select public.decide_leave($1, true)`, [id]));
  assert.match(msg, /only HR and the owner/);
  await t.one(a.u.hr, `select public.decide_leave($1, true)`, [id]);
});

test("an employee can't approve by editing the table", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  const d = await dates(t);
  const id = await ask(t, a, a.u.eve, d.day(1), d.day(1));
  await t.as(a.u.eve, () => t.q(`update public.leave_requests set status = 'approved' where id = $1`, [id])).catch(() => null);
  assert.equal((await t.q(`select status from public.leave_requests where id = $1`, [id])).rows[0].status, "pending");
});
