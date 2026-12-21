import { createHash, timingSafeEqual } from "node:crypto";
import { BATCH, flushOutbox } from "@/lib/email/outbox";

// GET /api/email/flush
// The daily backup (vercel.json): sends emails that are still waiting, for example after a
// failed try. Vercel adds "Authorization: Bearer CRON_SECRET" to its cron calls by itself.

const MAX_ROUNDS = 5;

const hash = (s: string) => createHash("sha256").update(s).digest();

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(hash(given), hash(`Bearer ${secret}`)))
    return new Response("Not allowed", { status: 401 });

  let handled = 0;
  for (let i = 0; i < MAX_ROUNDS; i++) {
    const n = await flushOutbox();
    handled += n;
    if (n < BATCH) break;
  }
  return Response.json({ handled });
}
