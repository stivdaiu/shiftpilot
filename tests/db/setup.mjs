// Test database for ShiftPilot: a real Postgres (PGlite, in memory) with the pieces of Supabase our
// migrations need (auth.uid(), the anon/authenticated/service_role roles, the realtime publication).
// Every test file gets its own fresh database with ALL migrations applied in order, so the tests
// check the real SQL — no Supabase project, no keys, no network.
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS = process.env.MIGRATIONS_DIR ?? join(process.cwd(), "supabase", "migrations");

export function migrationFiles() {
  return readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
}

// A fresh database with every migration applied.
export async function createDb() {
  const db = new PGlite({ extensions: { vector } });
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid
    $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    create schema if not exists extensions;
    create publication supabase_realtime;
    grant usage on schema public to anon, authenticated, service_role;
    -- like Supabase: tables and functions in public are granted to these roles by default,
    -- and RLS policies (plus our explicit revokes) decide what each person may really do
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  `);
  for (const file of migrationFiles()) {
    try {
      await db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
    } catch (e) {
      throw new Error(`Migration ${file} failed: ${e.message}`);
    }
  }
  await db.exec(`grant all on all tables in schema public to service_role;`);
  return wrap(db);
}

// Helpers to run SQL as a logged-in user (RLS applies), as nobody, or as the server.
function wrap(db) {
  const q = (sql, params) => db.query(sql, params);
  async function as(userId, fn) {
    await db.exec(`reset role`);
    await db.exec(`set request.jwt.claims = '${JSON.stringify({ sub: userId ?? "" })}'`);
    await db.exec(`set role ${userId ? "authenticated" : "anon"}`);
    try {
      return await fn();
    } finally {
      await db.exec(`reset role`);
    }
  }
  async function asServer(fn) {
    await db.exec(`reset role`);
    await db.exec(`set role service_role`);
    try {
      return await fn();
    } finally {
      await db.exec(`reset role`);
    }
  }
  const rows = (userId, sql, params) => as(userId, () => q(sql, params)).then((r) => r.rows);
  const one = (userId, sql, params) => rows(userId, sql, params).then((r) => r[0]);
  const serverRows = (sql, params) => asServer(() => q(sql, params)).then((r) => r.rows);
  return { db, q, as, asServer, rows, one, serverRows };
}

let counter = 0;
const uuid = () => crypto.randomUUID();

// A company with an owner, HR, two teams (Kitchen with a manager and two employees, Bar with one).
// Returns user ids (u.*), employee ids (e.*), team ids and the company id.
export async function seedCompany(t, name = "Café Test") {
  const tag = ++counter;
  const u = {};
  for (const k of ["owner", "hr", "manager", "eve", "sam", "bar"]) {
    u[k] = uuid();
    await t.q(`insert into auth.users values ($1, $2)`, [u[k], `${k}${tag}@test.com`]);
  }
  const company = (await t.one(u.owner, `select public.create_company($1, 'Owner Person') id`, [name])).id;
  const kitchen = (await t.q(`insert into public.teams (company_id, name) values ($1, 'Kitchen') returning id`, [company])).rows[0].id;
  const bar = (await t.q(`insert into public.teams (company_id, name) values ($1, 'Bar') returning id`, [company])).rows[0].id;

  const e = { owner: (await t.q(`select id from public.employees where user_id = $1`, [u.owner])).rows[0].id };
  const people = [
    ["hr", "HR Person", "hr", null],
    ["manager", "Kitchen Manager", "manager", kitchen],
    ["eve", "Eve Cook", "employee", kitchen],
    ["sam", "Sam Cook", "employee", kitchen],
    ["bar", "Bea Bar", "employee", bar],
  ];
  for (const [k, full, role, team] of people) {
    e[k] = (
      await t.q(
        `insert into public.employees (company_id, user_id, full_name, email, role, status, team_id)
         values ($1, $2, $3, $4, $5, 'active', $6) returning id`,
        [company, u[k], full, `${k}${tag}@test.com`, role, team],
      )
    ).rows[0].id;
  }
  const annual = (await t.q(`select id from public.leave_types where company_id = $1 and name = 'Annual leave'`, [company])).rows[0].id;
  return { company, kitchen, bar, u, e, annual };
}

// Dates relative to today, so the tests keep working in any year.
export async function dates(t) {
  const r = (await t.q(`
    select current_date::text as today,
           (current_date + (8 - extract(isodow from current_date)::int))::text as next_monday
  `)).rows[0];
  const add = (iso, days) => {
    const d = new Date(iso + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  // two weeks ahead, so "today" is never inside the test week
  const monday = add(r.next_monday, 14);
  return { today: r.today, monday, day: (n) => add(monday, n), add };
}

// Expect a promise to fail; returns the error message.
export async function rejects(promise) {
  try {
    await promise;
  } catch (e) {
    return e.message;
  }
  throw new Error("Expected an error, but it worked");
}
