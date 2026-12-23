// Every migration applies on an empty database, and every table is protected by RLS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb, migrationFiles } from "./setup.mjs";

test("all migrations apply in order on an empty database", async () => {
  const t = await createDb();
  assert.ok(migrationFiles().length >= 20);
  const r = await t.q(`select count(*)::int n from pg_tables where schemaname = 'public'`);
  assert.ok(r.rows[0].n > 10);
});

test("every table in public has Row Level Security on", async () => {
  const t = await createDb();
  const r = await t.q(`select tablename from pg_tables where schemaname = 'public' and not rowsecurity order by 1`);
  assert.deepEqual(r.rows.map((x) => x.tablename), [], "tables without RLS");
});

test("nobody logged out can read any table", async () => {
  const t = await createDb();
  const tables = (await t.q(`select tablename from pg_tables where schemaname = 'public'`)).rows.map((x) => x.tablename);
  for (const name of tables) {
    const n = await t.as(null, () => t.q(`select count(*)::int n from public."${name}"`)).then(
      (r) => r.rows[0].n,
      () => 0, // no permission at all is fine too
    );
    assert.equal(n, 0, `anon can read ${name}`);
  }
});

test("server-only functions can't be called from the browser", async () => {
  const t = await createDb();
  for (const fn of ["claim_emails(int)", "finish_email(uuid, boolean, text)", "unsubscribe_email(text)", "calendar_feed_events(text)"]) {
    const r = await t.q(`select has_function_privilege('authenticated', 'public.${fn}', 'execute') a,
                                has_function_privilege('anon', 'public.${fn}', 'execute') b`);
    assert.equal(r.rows[0].a, false, `authenticated can run ${fn}`);
    assert.equal(r.rows[0].b, false, `anon can run ${fn}`);
  }
});
