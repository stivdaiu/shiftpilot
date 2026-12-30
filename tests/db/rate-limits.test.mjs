// 0026: rate limits for public pages (server only).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb, rejects } from "./setup.mjs";

test("allows up to the limit, then refuses; buckets are separate", async () => {
  const t = await createDb();
  const hit = (b) => t.serverRows(`select public.hit_rate_limit($1, 3, 600) ok`, [b]).then((r) => r[0].ok);
  assert.deepEqual([await hit("login:a"), await hit("login:a"), await hit("login:a")], [true, true, true]);
  assert.equal(await hit("login:a"), false);
  assert.equal(await hit("login:b"), true);
  assert.equal(await hit("signup:a"), true);
});

test("only the server can use it", async () => {
  const t = await createDb();
  await rejects(t.as(null, () => t.q(`select public.hit_rate_limit('x:1', 5, 60)`)));
  await rejects(t.as(crypto.randomUUID(), () => t.q(`select public.hit_rate_limit('x:1', 5, 60)`)));
  await rejects(t.as(null, () => t.q(`select * from public.rate_limits`)));
});
