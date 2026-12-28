// 0025: every notification saves its facts, so the app can write it in any language.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb, seedCompany, dates } from "./setup.mjs";

const last = async (t, emp, kind) =>
  (await t.q(`select title, params from public.notifications where employee_id = $1 and kind = $2 order by created_at desc limit 1`, [emp, kind])).rows[0];

test("time off decisions carry the request's facts", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  const d = await dates(t);
  const id = (await t.one(a.u.eve, `select public.request_leave($1, $2, $3, 'Family trip') id`, [a.annual, d.day(1), d.day(2)])).id;
  await t.one(a.u.manager, `select public.decide_leave($1, true, 'Enjoy!')`, [id]);
  const n = await last(t, a.e.eve, "request_approved");
  assert.equal(n.params.type, "Annual leave");
  assert.equal(n.params.from, d.day(1));
  assert.equal(n.params.to, d.day(2));
  assert.equal(n.params.by, "Kitchen Manager");
  assert.equal(n.params.decision_note, "Enjoy!");
  assert.match(n.title, /^Approved/);   // the English fallback is still there
});

test("schedule changes carry the day, times and kind of change", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  await t.one(a.u.manager, `select public.set_regular_week($1, current_date, '[]')`, [a.e.eve]);
  assert.equal((await last(t, a.e.eve, "schedule_changed")).params.event, "regular_starts");
  await t.one(a.u.manager, `select public.change_day($1, current_date + 2, $2, 'Inventory')`, [a.e.eve, JSON.stringify([{ start_time: "16:00", end_time: "24:00" }])]);
  let p = (await last(t, a.e.eve, "schedule_changed")).params;
  assert.equal(p.event, "day_changed");
  assert.equal(p.times, "16:00–24:00");
  assert.equal(p.note, "Inventory");
  await t.one(a.u.manager, `select public.change_day($1, current_date + 3, '[]')`, [a.e.eve]);
  assert.equal((await last(t, a.e.eve, "schedule_changed")).params.event, "day_off");
  await t.one(a.u.manager, `select public.reset_day($1, current_date + 2)`, [a.e.eve]);
  assert.equal((await last(t, a.e.eve, "schedule_changed")).params.event, "day_reset");
});

test("swap notifications carry names and shifts; emails keep kind, facts and language", async () => {
  const t = await createDb();
  const a = await seedCompany(t);
  const d = await dates(t);
  await t.q(`delete from public.company_holidays where company_id = $1 and day between $2 and $3`, [a.company, d.monday, d.day(6)]);
  const wk = (s, e) => JSON.stringify([1, 2, 3, 4, 5].map((weekday) => ({ weekday, start_time: s, end_time: e })));
  await t.one(a.u.manager, `select public.set_regular_week($1, current_date, $2)`, [a.e.eve, wk("16:00", "24:00")]);
  await t.one(a.u.manager, `select public.set_regular_week($1, current_date, $2)`, [a.e.sam, wk("08:00", "16:00")]);
  await t.one(a.u.sam, `select public.set_my_language('it')`);
  const id = (await t.one(a.u.eve, `select public.request_swap($1, '16:00', 'give_away', $2) id`, [d.day(1), a.e.sam])).id;
  const asked = (await last(t, a.e.sam, "swap_requested")).params;
  assert.equal(asked.requester, "Eve Cook");
  assert.equal(asked.from, "16:00");
  assert.equal(asked.to_you, true);
  await t.one(a.u.sam, `select public.answer_swap($1, true)`, [id]);
  const accepted = (await last(t, a.e.eve, "swap_accepted")).params;
  assert.equal(accepted.by, "Sam Cook");
  assert.equal(accepted.taker, "Sam Cook");
  await t.one(a.u.manager, `select public.decide_swap($1, true)`, [id]);
  assert.equal((await last(t, a.e.sam, "swap_approved")).params.by, "Kitchen Manager");
  const mail = (await t.q(`select kind, params, language from public.email_outbox where employee_id = $1 order by created_at desc limit 1`, [a.e.sam])).rows[0];
  assert.equal(mail.kind, "swap_approved");
  assert.equal(mail.language, "it");
  assert.equal(mail.params.requester, "Eve Cook");
  const claimed = await t.serverRows(`select kind, language from public.claim_emails(50)`);
  assert.ok(claimed.some((m) => m.language === "it" && m.kind === "swap_approved"));
});
