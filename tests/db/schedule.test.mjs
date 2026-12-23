// Schedule (0017–0020): regular week, one-day changes, time off and public holidays win.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb, seedCompany, dates, rejects } from "./setup.mjs";

const morning = (weekday) => ({ weekday, start_time: "08:00", end_time: "16:00" });
const week = JSON.stringify([1, 2, 3, 4, 5].map(morning));

async function setup() {
  const t = await createDb();
  const a = await seedCompany(t);
  const d = await dates(t);
  // no real public holidays in the test week (we add our own where we need one)
  await t.q(`delete from public.company_holidays where company_id = $1 and day between $2 and $3`, [a.company, d.monday, d.day(6)]);
  await t.one(a.u.manager, `select public.set_regular_week($1, current_date, $2)`, [a.e.eve, week]);
  const shifts = (user, from, to) =>
    t.rows(user, `select day::text, to_char(start_time, 'HH24:MI') s, source, hours from public.my_shifts($1, $2)`, [from, to]);
  return { t, a, d, shifts };
}

test("the regular week repeats every week", async () => {
  const { a, d, shifts } = await setup();
  const w1 = (await shifts(a.u.eve, d.monday, d.day(6))).filter((x) => x.s);
  const w2 = (await shifts(a.u.eve, d.day(7), d.day(13))).filter((x) => x.s);
  assert.equal(w1.length, 5);
  assert.equal(w2.length, 5);
});

test("changing one day only changes that day, and Back to regular undoes it", async () => {
  const { t, a, d, shifts } = await setup();
  await t.one(a.u.manager, `select public.change_day($1, $2, $3)`, [a.e.eve, d.day(4), JSON.stringify([{ start_time: "16:00", end_time: "24:00" }])]);
  const fri = (await shifts(a.u.eve, d.day(4), d.day(4)))[0];
  assert.equal(fri.s, "16:00");
  assert.equal(fri.source, "changed");
  const nextFri = (await shifts(a.u.eve, d.day(11), d.day(11)))[0];
  assert.equal(nextFri.source, "regular");
  await t.one(a.u.manager, `select public.reset_day($1, $2)`, [a.e.eve, d.day(4)]);
  assert.equal((await shifts(a.u.eve, d.day(4), d.day(4)))[0].source, "regular");
});

test("approved time off replaces the shift", async () => {
  const { t, a, d, shifts } = await setup();
  const id = (await t.one(a.u.eve, `select public.request_leave($1, $2, $2, null) id`, [a.annual, d.day(2)])).id;
  await t.q(`update public.leave_requests set status = 'approved' where id = $1`, [id]);
  const wed = await shifts(a.u.eve, d.day(2), d.day(2));
  assert.deepEqual(wed.map((x) => x.source), ["time_off"]);
});

test("a public holiday is a day off unless the manager plans that day", async () => {
  const { t, a, d, shifts } = await setup();
  await t.q(`insert into public.company_holidays (company_id, day, name) values ($1, $2, 'Test Day')`, [a.company, d.day(2)]);
  assert.equal((await shifts(a.u.eve, d.day(2), d.day(2)))[0].source, "holiday");
  await t.one(a.u.manager, `select public.change_day($1, $2, $3)`, [a.e.eve, d.day(2), JSON.stringify([{ start_time: "10:00", end_time: "14:00" }])]);
  assert.equal((await shifts(a.u.eve, d.day(2), d.day(2)))[0].source, "changed");
});

test("who may plan: manager only their team, employees never", async () => {
  const { t, a } = await setup();
  assert.match(await rejects(t.one(a.u.manager, `select public.set_regular_week($1, current_date, $2)`, [a.e.bar, week])), /own team/);
  assert.match(await rejects(t.one(a.u.eve, `select public.set_regular_week($1, current_date, $2)`, [a.e.sam, week])), /Only owners, HR and managers/);
  assert.match(await rejects(t.one(a.u.owner, `select public.set_regular_week($1, current_date, $2)`, [a.e.hr, week])), /aren't scheduled/);
});

test("overlapping shifts on one day are refused", async () => {
  const { t, a, d } = await setup();
  const two = JSON.stringify([{ start_time: "08:00", end_time: "16:00" }, { start_time: "12:00", end_time: "20:00" }]);
  assert.match(await rejects(t.one(a.u.manager, `select public.change_day($1, $2, $3)`, [a.e.eve, d.day(1), two])), /overlap/);
});

test("over contract hours is a note, not an error", async () => {
  const { t, a, d } = await setup();
  await t.q(`update public.employees set contract_hours_per_week = 30 where id = $1`, [a.e.eve]);
  const notes = await t.rows(a.u.manager, `select kind, message from public.schedule_warnings($1, $2)`, [a.kitchen, d.monday]);
  assert.ok(notes.some((x) => x.kind === "hours" && /Planned 40h, contract 30h/.test(x.message)));
});

test("a colleague in another team can't read this team's week", async () => {
  const { t, a, d } = await setup();
  await rejects(t.rows(a.u.bar, `select * from public.week_schedule($1, $2)`, [a.kitchen, d.monday]));
});
