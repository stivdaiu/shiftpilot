import { intlLocale, type Locale } from "@/i18n/locales";

// Writes a notification in the reader's language from its facts (notifications.params,
// migration 0025). Used by the bell and by the emails. Without facts, or for a kind or
// event we don't know, the stored (English) title and body are returned unchanged.
// Names and texts people typed (notes, reasons, comments) are shown as they are.

// A translator for the "notifications.text" messages.
export type NotificationTranslator = (
  key: string,
  values?: Record<string, string | number>,
) => string;

export type StoredNotification = {
  kind: string;
  params?: Record<string, unknown> | null;
  title: string;
  body: string | null;
};

// The same in every language.
const AI = "ShiftPilot AI";

const LEAVE_KINDS = new Set([
  "request_approved",
  "request_rejected",
  "decision_changed",
  "needs_decision",
  "review_requested",
  "request_cancelled",
]);

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// "Fri 25 Dec" / "Pre 25 Dhj" / "Ven 25 dic"
function dayParts(day: string, locale: Locale) {
  const parts = new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).formatToParts(new Date(day + "T00:00:00Z"));
  const part = (type: string) =>
    parts.find((p) => p.type === type)?.value.replace(/\.$/, "") ?? "";
  const month = part("month");
  return {
    weekday: cap(part("weekday")),
    day: part("day"),
    month: locale === "sq" ? cap(month) : month,
  };
}

export function shortDay(day: string, locale: Locale) {
  if (!ISO_DAY.test(day)) return day;
  const d = dayParts(day, locale);
  return `${d.weekday} ${d.day} ${d.month}`;
}

// "21–23 Dec", "30 Nov – 2 Dec"; one day is "Fri 25 Dec".
export function shortRange(from: string, to: string, locale: Locale) {
  if (!ISO_DAY.test(from) || !ISO_DAY.test(to)) return `${from}–${to}`;
  if (from === to) return shortDay(from, locale);
  const a = dayParts(from, locale);
  const b = dayParts(to, locale);
  return from.slice(0, 7) === to.slice(0, 7)
    ? `${a.day}–${b.day} ${b.month}`
    : `${a.day} ${a.month} – ${b.day} ${b.month}`;
}

export function formatNotification(
  n: StoredNotification,
  t: NotificationTranslator,
  locale: Locale,
): { title: string; body: string | null } {
  const stored = { title: n.title, body: n.body };
  const p = n.params ?? {};
  if (Object.keys(p).length === 0) return stored;
  const written = write(n.kind, p, t, locale);
  return written ?? stored;
}

function write(
  kind: string,
  p: Record<string, unknown>,
  t: NotificationTranslator,
  locale: Locale,
): { title: string; body: string | null } | null {
  const text = (key: string) => {
    const v = p[key];
    return typeof v === "string" && v.trim() !== "" ? v : undefined;
  };
  const sentences = (...parts: (string | undefined)[]) =>
    parts.filter(Boolean).join(" ") || null;

  // time off (filled in by the database from the request)
  if (LEAVE_KINDS.has(kind)) {
    const from = text("from");
    const to = text("to");
    if (!from || !to) return null;
    const dates = shortRange(from, to, locale);
    const who = text("who") ?? t("someone");
    const typeName = text("type");
    const type =
      typeName === "Owner’s day off" ? t("ownerDayOff") : (typeName ?? "");
    const by = p.by_ai === true ? AI : (text("by") ?? t("yourManager"));
    const decided = sentences(t("by", { by }), text("decision_note"));
    switch (kind) {
      case "request_approved":
        return { title: t("approved", { type, dates }), body: decided };
      case "request_rejected":
        return {
          title: t("rejected", { type, dates }),
          body: sentences(
            decided ?? undefined,
            p.by_ai === true ? t("reviewHint") : undefined,
          ),
        };
      case "decision_changed":
        return { title: t("changed", { type, dates }), body: decided };
      case "needs_decision":
        if (p.escalated === true)
          return {
            title: t("escalated", { who, dates }),
            body: t("aiSays", { reason: text("ai_reason") ?? t("aiNoReason") }),
          };
        return {
          title: t("asked", { who, dates }),
          body: sentences(
            typeof p.days === "number"
              ? t("askedBody", { type, days: p.days })
              : type,
            text("request_note") &&
              t("note", { note: text("request_note") ?? "" }),
          ),
        };
      case "review_requested": {
        const comment = text("review_comment");
        return {
          title: t("review", { who, dates }),
          body: comment ? `“${comment}”` : t("reviewBody"),
        };
      }
      case "request_cancelled":
        return {
          title: t("cancelled", { who, dates }),
          body: t("cancelledBody", { type }),
        };
    }
    return null;
  }

  if (kind === "schedule_changed") {
    const day = text("day");
    switch (p.event) {
      case "regular_starts":
      case "regular_changes": {
        const from = text("from");
        if (!from) return null;
        return {
          title: t(
            p.event === "regular_starts" ? "regularStarts" : "regularChanges",
            { from: shortDay(from, locale) },
          ),
          body: t("regularBody"),
        };
      }
      case "day_changed":
      case "day_off":
      case "day_reset": {
        if (!day) return null;
        const values = {
          day: shortDay(day, locale),
          times: text("times") ?? "",
        };
        const key =
          p.event === "day_changed"
            ? "dayChanged"
            : p.event === "day_off"
              ? "dayOff"
              : values.times
                ? "dayReset"
                : "dayResetOff";
        return {
          title: t(key, values),
          body: p.event === "day_reset" ? null : (text("note") ?? null),
        };
      }
    }
    return null;
  }

  if (kind.startsWith("swap_")) {
    const day = text("day");
    const from = text("from");
    const to = text("to");
    if (!day || !from || !to) return null;
    const isSwap = p.kind === "swap";
    const shift = {
      day: shortDay(day, locale),
      from,
      to,
      requester: text("requester") ?? t("someone"),
      taker: text("taker") ?? t("someone"),
      by: text("by") ?? t("someone"),
    };
    const theirDay = text("their_day");
    const their =
      isSwap && theirDay
        ? {
            their_day: shortDay(theirDay, locale),
            their_from: text("their_from") ?? "",
            their_to: text("their_to") ?? "",
          }
        : null;
    const both = (label: string) =>
      their
        ? `${label} ↔ ${their.their_day}, ${their.their_from}–${their.their_to}`
        : label;
    switch (kind) {
      case "swap_requested":
        return {
          title: their
            ? t("swap", { ...shift, ...their })
            : t(p.to_you === true ? "giveToYou" : "giveToTeam", shift),
          body: text("note") ?? null,
        };
      case "swap_accepted":
        if (p.for === "approver")
          return {
            title: t(isSwap ? "approverSwap" : "approverTake", shift),
            body: both(`${shift.day}, ${from}–${to}`),
          };
        return {
          title: t(isSwap ? "acceptedSwap" : "accepted", shift),
          body: t("acceptedBody"),
        };
      case "swap_declined":
        return { title: t("declined", shift), body: null };
      case "swap_approved":
        return {
          title: both(t("swapApproved", shift)),
          body: t("swapApprovedBody"),
        };
      case "swap_rejected":
        return {
          title: t("swapRejected", shift),
          body: text("reason") ?? null,
        };
      case "swap_cancelled":
        return { title: t("swapCancelled", shift), body: null };
    }
    return null;
  }

  return null;
}
