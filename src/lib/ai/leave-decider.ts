import "server-only";
import { getTranslations } from "next-intl/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { aiIsConfigured, chatModel } from "@/lib/ai/model";
import { askAiForDecision, type DecisionFacts } from "@/lib/ai/leave-decision";

// ShiftPilot AI deciding a time-off request, right after it is sent. It runs while the
// employee sends it, so the reason is in the employee's language.
//
//   1. The DATABASE works out the facts and checks the company rules.
//   2. Outside what the AI may decide (AI off, too many days, sick leave, the owner)
//      -> no AI call at all: it goes to a person.
//   3. Otherwise the AI reads the facts + HR's guidelines and answers:
//      approve / reject / escalate, with a short reason (see leave-decision.ts).
//   4. The DATABASE records it and checks again: an "approve" that breaks a rule
//      becomes "escalate". Nothing the employee writes can get around step 4.

export type AiOutcome = {
  status: "approved" | "rejected" | "pending";
  reason: string | null;
  byAi: boolean;
};

export async function decideWithAi(
  requestId: string,
): Promise<AiOutcome | null> {
  const admin = createAdminClient();
  if (!admin) return null; // no secret key: AI approvals are not set up on this server

  const { data, error } = await admin.rpc("ai_leave_facts", {
    request: requestId,
  });
  if (error || !data) return null;
  const facts = data as DecisionFacts;
  if (!facts.company_rules.ai_enabled) return null; // HR hasn't turned it on
  const t = await getTranslations("ai");

  const record = async (
    decision: "approve" | "reject" | "escalate",
    reason: string,
    model: string,
  ): Promise<AiOutcome> => {
    const { data: status, error: e } = await admin.rpc("apply_ai_decision", {
      request: requestId,
      decision,
      reason,
      model,
    });
    if (e) return { status: "pending", reason: null, byAi: false };
    const final = status as AiOutcome["status"];
    return {
      status: final,
      reason: final === "pending" ? null : reason,
      byAi: final !== "pending",
    };
  };

  // Step 2: outside the AI's scope -> straight to a person, no AI call.
  if (!facts.checks.in_ai_scope) {
    const why = !facts.company_rules.ai_may_decide_this_type
      ? t("decide.typeByPerson", { type: facts.request.leave_type })
      : facts.request.working_days > facts.company_rules.max_days_ai_can_decide
        ? t("decide.tooLong", {
            max: facts.company_rules.max_days_ai_can_decide,
          })
        : t("decide.byPerson");
    return record("escalate", why, "rules");
  }

  if (!aiIsConfigured())
    return record("escalate", t("decide.unavailable"), "rules");

  // Step 3: ask the AI. If it fails or is slow, a person decides.
  try {
    const decision = await askAiForDecision(
      chatModel(),
      facts,
      t("languageName"),
    );
    return record(
      decision.decision,
      decision.reason,
      process.env.AI_MODEL ?? "default",
    );
  } catch {
    return record("escalate", t("decide.failed"), "rules");
  }
}

// The sentence the employee sees after sending a request.
// In the user's language (the AI's own reason is added as it wrote it).
export async function outcomeMessage(outcome: AiOutcome | null) {
  const t = await getTranslations("timeOff.outcome");
  const reason = outcome?.reason ?? "";
  if (outcome?.status === "approved") return t("approved", { reason }).trim();
  if (outcome?.status === "rejected") return t("rejected", { reason }).trim();
  return t("sent");
}
