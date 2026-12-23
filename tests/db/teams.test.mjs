// Teams and roles (0016): owner/HR company-wide, one manager per team, empty teams only can be deleted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb, seedCompany, rejects } from "./setup.mjs";

test("HR is never in a team", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  await t.q(`update public.employees set team_id = $2 where id = $1`, [a.e.hr, a.kitchen]);
  assert.equal((await t.q(`select team_id from public.employees where id = $1`, [a.e.hr])).rows[0].team_id, null);
});

test("a team can have only one manager", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  const msg = await rejects(t.q(`update public.employees set role = 'manager' where id = $1`, [a.e.eve]));
  assert.match(msg, /already has a manager/);
});

test("a manager needs a team", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  const msg = await rejects(t.q(`update public.employees set role = 'manager', team_id = null where id = $1`, [a.e.bar]));
  assert.match(msg, /needs a team/);
});

test("a team with people can't be deleted", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  const msg = await rejects(t.as(a.u.owner, () => t.q(`delete from public.teams where id = $1`, [a.kitchen])));
  assert.match(msg, /still has people/);
});

test("team names are unique ignoring case", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  await rejects(t.as(a.u.owner, () => t.q(`insert into public.teams (company_id, name) values ($1, ' kitchen ')`, [a.company])));
});
