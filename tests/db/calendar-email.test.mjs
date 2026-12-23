// Calendar link (0022) and email outbox (0023).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb, seedCompany, dates } from "./setup.mjs";

test("calendar link: private, server-only, a new link turns the old one off", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  const tok = (await t.one(a.u.eve, `select public.make_calendar_feed() t`)).t;
  assert.match(tok, /^[0-9a-f]{64}$/);
  assert.equal((await t.rows(a.u.sam, `select token from public.calendar_feeds`)).length, 0);
  assert.ok((await t.serverRows(`select * from public.calendar_feed_events($1)`, [tok])).length > 0);
  const tok2 = (await t.one(a.u.eve, `select public.make_calendar_feed() t`)).t;
  assert.equal((await t.serverRows(`select * from public.calendar_feed_events($1)`, [tok])).length, 0);
  assert.ok((await t.serverRows(`select * from public.calendar_feed_events($1)`, [tok2])).length > 0);
});

test("a notification becomes an email, unless that kind is turned off", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  const d = await dates(t);
  const count = async () => (await t.q(`select count(*)::int n from public.email_outbox where employee_id = $1`, [a.e.eve])).rows[0].n;
  await t.one(a.u.manager, `select public.set_regular_week($1, current_date, '[]')`, [a.e.eve]);
  const before = await count();
  await t.one(a.u.manager, `select public.change_day($1, current_date + 2, $2)`, [a.e.eve, JSON.stringify([{ start_time: "09:00", end_time: "17:00" }])]);
  assert.equal(await count(), before + 1);
  await t.one(a.u.eve, `select public.set_email_prefs(true, true, true, true, false)`);
  await t.one(a.u.manager, `select public.change_day($1, current_date + 3, $2)`, [a.e.eve, JSON.stringify([{ start_time: "09:00", end_time: "17:00" }])]);
  assert.equal(await count(), before + 1);
  void d;
});

test("the server claims each email once and records the result", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  await t.q(`select private.notify($1, $2, 'schedule_changed', 'Hello', null, '/schedule', null)`, [a.company, a.e.eve]);
  const got = await t.serverRows(`select * from public.claim_emails(10)`);
  assert.equal(got.length, 1);
  assert.match(got[0].unsubscribe_token, /^[0-9a-f]{64}$/);
  assert.equal((await t.serverRows(`select * from public.claim_emails(10)`)).length, 0);
  await t.serverRows(`select public.finish_email($1, true)`, [got[0].id]);
  assert.equal((await t.q(`select status from public.email_outbox where id = $1`, [got[0].id])).rows[0].status, "sent");
  assert.equal((await t.serverRows(`select public.unsubscribe_email($1) ok`, [got[0].unsubscribe_token]))[0].ok, true);
});
