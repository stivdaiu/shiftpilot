import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb, seedCompany, rejects } from "./setup.mjs";

test("each person sets only their own language", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  assert.equal(
    (
      await t.q(`select language from public.employees where id = $1`, [
        a.e.eve,
      ])
    ).rows[0].language,
    "en",
  );
  await t.one(a.u.eve, `select public.set_my_language('sq')`);
  assert.equal(
    (
      await t.q(`select language from public.employees where id = $1`, [
        a.e.eve,
      ])
    ).rows[0].language,
    "sq",
  );
  assert.equal(
    (
      await t.q(`select language from public.employees where id = $1`, [
        a.e.sam,
      ])
    ).rows[0].language,
    "en",
  );
  assert.match(
    await rejects(t.one(a.u.eve, `select public.set_my_language('de')`)),
    /Shqip, English or Italiano/,
  );
  await t
    .as(a.u.eve, () =>
      t.q(`update public.employees set language = 'it' where id = $1`, [
        a.e.sam,
      ]),
    )
    .catch(() => null);
  assert.equal(
    (
      await t.q(`select language from public.employees where id = $1`, [
        a.e.sam,
      ])
    ).rows[0].language,
    "en",
  );
});
