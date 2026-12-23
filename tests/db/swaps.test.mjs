// Shift swaps (0021): ask -> a colleague accepts -> an approver approves -> the schedule changes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb, seedCompany, dates, rejects } from "./setup.mjs";

async function setup() {
  const t = await createDb();
  const a = await seedCompany(t);
  const d = await dates(t);
  await t.q(`delete from public.company_holidays where company_id = $1 and day between $2 and $3`, [a.company, d.monday, d.day(6)]);
  const days = (s, e) => JSON.stringify([1, 2, 3, 4, 5].map((weekday) => ({ weekday, start_time: s, end_time: e })));
  await t.one(a.u.manager, `select public.set_regular_week($1, current_date, $2)`, [a.e.eve, days("16:00", "24:00")]);
  await t.one(a.u.manager, `select public.set_regular_week($1, current_date, $2)`, [a.e.sam, days("08:00", "16:00")]);
  const on = (user, day) =>
    t.rows(user, `select to_char(start_time, 'HH24:MI') s from public.my_shifts($1, $1) where start_time is not null order by 1`, [day]).then((r) => r.map((x) => x.s).join(","));
  return { t, a, d, on };
}

test("give away: Sam takes Eve's shift after the manager approves", async () => {
  const { t, a, d, on } = await setup();
  const id = (await t.one(a.u.eve, `select public.request_swap($1, '16:00') id`, [d.day(1)])).id;
  await t.one(a.u.sam, `select public.answer_swap($1, true)`, [id]);
  await t.one(a.u.manager, `select public.decide_swap($1, true)`, [id]);
  assert.equal(await on(a.u.eve, d.day(1)), "");
  assert.equal(await on(a.u.sam, d.day(1)), "08:00,16:00");
});

test("swap: two people exchange shifts on different days", async () => {
  const { t, a, d, on } = await setup();
  const id = (await t.one(a.u.sam, `select public.request_swap($1, '08:00', 'swap', $2, $3, '16:00') id`, [d.day(2), a.e.eve, d.day(3)])).id;
  await t.one(a.u.eve, `select public.answer_swap($1, true)`, [id]);
  await t.one(a.u.hr, `select public.decide_swap($1, true)`, [id]);
  assert.equal(await on(a.u.eve, d.day(2)), "08:00,16:00");
  assert.equal(await on(a.u.eve, d.day(3)), "");
  assert.equal(await on(a.u.sam, d.day(3)), "08:00,16:00");
});

test("approving re-checks: a taker who became busy is refused", async () => {
  const { t, a, d } = await setup();
  const id = (await t.one(a.u.eve, `select public.request_swap($1, '16:00', 'give_away', $2) id`, [d.day(4), a.e.sam])).id;
  await t.one(a.u.sam, `select public.answer_swap($1, true)`, [id]);
  await t.one(a.u.manager, `select public.change_day($1, $2, $3)`, [a.e.sam, d.day(4), JSON.stringify([{ start_time: "15:00", end_time: "20:00" }])]);
  assert.match(await rejects(t.one(a.u.hr, `select public.decide_swap($1, true)`, [id])), /can't take it any more/);
});

test("people in the swap can't approve it; employees can't approve", async () => {
  const { t, a, d } = await setup();
  const id = (await t.one(a.u.eve, `select public.request_swap($1, '16:00') id`, [d.day(1)])).id;
  await t.one(a.u.manager, `select public.answer_swap($1, true)`, [id]);   // the manager takes it
  assert.match(await rejects(t.one(a.u.manager, `select public.decide_swap($1, true)`, [id])), /part of/);
  assert.match(await rejects(t.one(a.u.sam, `select public.decide_swap($1, true)`, [id])), /Only HR/);
});
