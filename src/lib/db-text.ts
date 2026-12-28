import { formatRange } from "@/lib/leave";
import { formatDate, formatHours, weekdayName } from "@/lib/schedule";
import type { Locale } from "@/i18n/locales";

// The database writes some texts in English: its error messages, the notifications (and
// their emails) and the schedule warnings. They always follow the same patterns, so here
// they're recognised and written again in the user's language, with the dates in that
// language too. Names, notes and reasons that people typed stay exactly as typed.
// Anything that isn't recognised is shown as it is.

// A translator for the "db" messages (getTranslations("db") or createTranslator).
export type DbTranslator = (
  key: string,
  values?: Record<string, string | number>,
) => string;

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const WEEKDAYS =
  "Monday Tuesday Wednesday Thursday Friday Saturday Sunday".split(" ");
const MON = `(?:${MONTHS.join("|")})`;
const DY = "(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)";

// The database's date formats: "Mon 21 Dec", "12–16 Aug", "30 Nov – 2 Dec", "21 Dec".
const DAY = `${DY} \\d{1,2} ${MON}`;
const TIMES = "\\d{2}:\\d{2}–\\d{2}:\\d{2}";
const SHIFT = `${DAY}, ${TIMES}`;
const RANGE = `\\d{1,2}(?: ${MON})?(?: – |–)\\d{1,2} ${MON}|\\d{1,2} ${MON}`;
const LABEL = `${DAY}|${WEEKDAYS.join("|")}`; // a day, or a weekday of the regular week

type Kind =
  | "text" // as typed
  | "day"
  | "range"
  | "shift" // "Mon 21 Dec, 08:00–16:00", or two of them with " ↔ "
  | "label"
  | "hours" // "7.5h"
  | "status"
  | "why" // why someone can't take a shift
  | "days"; // a number for a plural

type Rule = {
  re: RegExp;
  key: string;
  kinds?: Record<string, Kind>;
  pattern: string;
};

// Patterns are written with {name} for a part; `kinds` says how to rewrite each part.
function rule(
  pattern: string,
  key: string,
  kinds: Record<string, Kind> = {},
): Rule {
  const parts: Record<string, string> = {
    day: DAY,
    range: RANGE,
    shift: `${SHIFT}(?: ↔ ${SHIFT})?`,
    label: LABEL,
    times: TIMES,
    time: "\\d{2}:\\d{2}",
    hours: "[\\d.]+h",
    days: "[\\d.]+",
  };
  const source = pattern
    .split(/(\{\w+\})/)
    .map((piece) => {
      const name = piece.match(/^\{(\w+)\}$/)?.[1];
      if (!name) return piece.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
      const kind = kinds[name] ?? "text";
      const inner = parts[kind] ?? parts[name] ?? ".+?";
      return `(?<${name}>${inner})`;
    })
    .join("");
  return { re: new RegExp(`^${source}$`, "s"), key, kinds, pattern };
}

const exact = (text: string, key: string) => rule(text, key);

const ERRORS: Rule[] = [
  exact("You must be logged in to create a company", "loginToCreate"),
  exact("You already belong to a company", "alreadyInCompany"),
  exact("You can't invite this person", "cantInvite"),
  exact("This person has already joined", "alreadyJoined"),
  exact("Log in to accept this invite", "loginToAccept"),
  exact(
    "This invite link is invalid or has expired. Ask your manager for a new one.",
    "inviteInvalid",
  ),
  rule(
    "This invite is for {email}. Log in with that email to accept it.",
    "inviteFor",
  ),
  exact("Your account already belongs to a company", "accountInCompany"),
  exact("Not allowed", "notAllowed"),
  exact("Choose a type of leave", "leaveType"),
  exact("The end date must be on or after the start date", "endBeforeStart"),
  exact("Split requests that cross New Year into two", "splitNewYear"),
  exact("Holiday must start today or later", "startToday"),
  exact("A request can be at most 2 months long", "max2Months"),
  exact("These dates are all days off or public holidays", "allDaysOff"),
  exact("You already have time off on some of these days", "overlapSome"),
  rule(
    "Not enough holiday days: you need {need}, you have {left} left",
    "notEnough",
  ),
  exact("Request not found", "requestNotFound"),
  exact("This request can no longer be cancelled", "cantCancel"),
  exact("You can't approve your own request", "ownRequestApprove"),
  rule("This request was already {status}", "alreadyStatus", {
    status: "status",
  }),
  exact("Choose a range of up to 2 months", "range2Months"),
  exact("Unknown decision", "unknownDecision"),
  exact("You can't decide your own request", "ownRequestDecide"),
  exact(
    "Only AI decisions from the last 14 days can be changed here",
    "aiChange14",
  ),
  rule("It is already {status}", "itIsAlready", { status: "status" }),
  exact("They already have other time off on these days", "theyOverlap"),
  rule(
    "Not enough holiday days left ({need} needed, {left} left)",
    "notEnoughLeft",
  ),
  exact(
    "You can ask for a review of AI decisions from the last 14 days",
    "review14",
  ),
  exact("Only rejected requests can be reviewed", "onlyRejectedReview"),
  exact("You already have other time off on these days", "youOverlap"),
  rule(
    "Not enough holiday days left for a review ({need} needed, {left} left)",
    "notEnoughReview",
  ),
  exact("Enter your full name (2–100 characters)", "fullName"),
  exact("Enter a valid phone number, e.g. +355 69 123 4567", "phone"),
  exact("A company can have at most 20 leave types.", "leaveTypes20"),
  exact("Keep at least one leave type visible.", "keepOneType"),
  exact(
    "This type is built into ShiftPilot and can’t be changed.",
    "builtInType",
  ),
  exact(
    "As the owner, you don’t need to ask. Mark your days off on the Time off page.",
    "ownerNoAsk",
  ),
  exact(
    "Only the owner can mark days off. Ask for time off instead.",
    "onlyOwnerDaysOff",
  ),
  exact("Choose a first and a last day.", "firstLast"),
  exact("Pick today or a later day.", "pickToday"),
  exact(
    "Mark the days of each year separately (one up to 31 December, one from 1 January).",
    "yearsSeparately",
  ),
  exact("Mark at most 2 months at a time.", "mark2Months"),
  exact("There are no working days in these dates.", "noWorkingDays"),
  exact("You already have days off in these dates.", "alreadyDaysOff"),
  exact(
    "A manager needs a team. Choose the team they manage.",
    "managerNeedsTeam",
  ),
  rule(
    "{team} already has a manager ({name}). Change their role first.",
    "hasManager",
  ),
  exact(
    "This team still has people. Move them to another team first.",
    "teamHasPeople",
  ),
  exact("Enter a team name.", "teamName"),
  exact(
    "In this company, only HR and the owner decide time off.",
    "onlyHrDecides",
  ),
  exact("Only owners, HR and managers plan shifts.", "onlyPlanners"),
  exact("A week starts on a Monday. Choose a Monday.", "weekMonday"),
  exact("That team doesn't exist.", "noTeam"),
  exact("You can only plan your own team.", "ownTeamPlan"),
  exact("Give the shift a name of up to 40 characters.", "shiftName40"),
  rule('There is already a shift called "{name}".', "shiftExists"),
  exact("Start the shift before 24:00.", "before24"),
  exact("A shift must be between 30 minutes and 16 hours long.", "shiftLength"),
  exact(
    "A company can have at most 20 shift types. Archive one you no longer use.",
    "shiftTypes20",
  ),
  exact("Choose someone from your company.", "someoneInCompany"),
  rule("{name} is no longer active, so they can't be scheduled.", "inactive"),
  exact("Owner and HR aren't scheduled.", "ownerHrNotScheduled"),
  // checks while migration 0016 runs
  rule(
    "These teams have more than one manager: {teams}. Make all but one an employee, then run this again.",
    "teamsManyManagers",
  ),
  rule(
    "These managers have no team: {names}. Give each one a team (or make them an employee), then run this again.",
    "managersNoTeam",
  ),
  rule(
    "Some teams have the same name: {teams}. Move people into one of them and delete the other, then run this again.",
    "teamsSameName",
  ),
  exact("Keep the note under 200 characters.", "note200"),
  rule("{name} is on time off that day ({type}).", "onTimeOff"),
  rule("{name} already works {times} that day.", "worksThatDay", {
    times: "text",
  }),
  rule("{name} already works {times} on {day}.", "worksOn", { day: "day" }),
  exact("Choose a different week to copy to.", "otherWeek"),
  exact("Only owners, HR and managers manage shift types.", "onlyTypeManagers"),
  exact("You can only see your own team's schedule.", "ownTeamSee"),
  exact("Shifts must be a list.", "shiftsList"),
  rule("At most 4 shifts on {day}.", "max4", { day: "label" }),
  rule("Give every shift on {day} a start and end time.", "timesEvery", {
    day: "label",
  }),
  exact("That shift type doesn't exist.", "noShiftType"),
  rule("Two shifts on {day} overlap ({a} and {b}).", "overlap", {
    day: "label",
  }),
  exact("Choose today or a later day for the change to start.", "changeStart"),
  exact("The week must be a list of shifts.", "weekList"),
  exact(
    "Every shift needs a day of the week (Monday to Sunday).",
    "weekdayNeeded",
  ),
  exact("Choose a day.", "chooseDay"),
  exact("Only owners, HR and managers look for cover.", "onlyCover"),
  exact("Give a day and a start and end time.", "dayAndTimes"),
  exact("You need to be in a team to swap shifts.", "swapNeedsTeam"),
  exact('Choose "give away" or "swap".', "giveOrSwap"),
  exact("You can only swap shifts from today on.", "swapFromToday"),
  exact("Keep the note under 300 characters.", "note300"),
  rule("You don't have a shift starting at {time} on {day}.", "noShiftAt", {
    day: "day",
  }),
  exact("Choose an active colleague from your team.", "activeColleague"),
  exact("Choose the colleague you want to swap with.", "swapColleague"),
  exact("Choose one of their shifts from today on.", "theirShiftToday"),
  rule(
    "{name} doesn't have a shift starting at {time} on {day}.",
    "theyNoShiftAt",
    { day: "day" },
  ),
  rule("You can't take their shift: you're {why}.", "cantTakeTheirs", {
    why: "why",
  }),
  rule("{name} can't take it any more: {why}.", "cantAnyMore", { why: "why" }),
  rule(
    "{name} can't take the other shift any more: {why}.",
    "cantOtherAnyMore",
    {
      why: "why",
    },
  ),
  rule("You can't take it: you're {why}.", "youCantTake", { why: "why" }),
  rule("{name} can't take it: {why}.", "nameCantTake", { why: "why" }),
  exact(
    "You already asked to swap this shift. Cancel that request first.",
    "alreadyAsked",
  ),
  exact("Swap not found.", "swapNotFound"),
  exact("This swap was already answered.", "swapAnswered"),
  exact("That shift is in the past.", "shiftPast"),
  exact("This request isn't for you.", "notForYou"),
  exact(
    "Only HR, the owner or the team's manager can approve swaps.",
    "onlyApprovers",
  ),
  exact(
    "You can't approve a swap you're part of. Ask HR or the owner.",
    "partOfSwap",
  ),
  exact("Only accepted swaps can be decided.", "onlyAccepted"),
  exact("Keep the reason under 300 characters.", "reason300"),
  exact("That shift is in the past. Reject the swap.", "pastReject"),
  exact(
    "The shift changed since the request (it's no longer planned). Reject the swap.",
    "shiftChanged",
  ),
  exact(
    "The other shift changed since the request. Reject the swap.",
    "otherChanged",
  ),
  exact("This swap is already closed.", "swapClosed"),
  exact("Make your calendar link first.", "calendarFirst"),
  exact("Choose Shqip, English or Italiano.", "chooseLanguage"),
].map((r) => ({ ...r, key: `errors.${r.key}` }));

const NOTIFICATIONS: Rule[] = [
  // time off
  rule("{who} asked for {range}: needs your decision", "escalated", {
    range: "range",
  }),
  rule("{who} asked a person to review {range}", "reviewAsked", {
    range: "range",
  }),
  rule("{who} asked for {range}", "asked", { range: "range" }),
  rule("Approved: {type}, {range}", "approved", { range: "range" }),
  rule("Not approved: {type}, {range}", "notApproved", { range: "range" }),
  rule("{who} cancelled {range}", "cancelled", { range: "range" }),
  exact("ShiftPilot AI: a person should decide this one.", "aiPersonShould"),
  rule("ShiftPilot AI: {reason}", "aiSays"),
  exact("ShiftPilot AI said no. Please take a look.", "reviewDefault"),
  rule("{type} that was approved is cancelled.", "cancelledBody"),
  // schedule
  rule("Your regular schedule changes from {day}", "regularChanges", {
    day: "day",
  }),
  rule("Your regular schedule starts {day}", "regularStarts", { day: "day" }),
  exact("Open Schedule to see your shifts.", "openSchedule"),
  rule("You're off on {day}", "dayOff", { day: "day" }),
  rule("Your shift on {day} is back to normal: day off", "backNormalOff", {
    day: "day",
  }),
  rule("Your shift on {day} is back to normal: {times}", "backNormal", {
    day: "day",
  }),
  rule("Your shift on {day} changed: {times}", "shiftChanged", { day: "day" }),
  // swaps
  rule("{name} wants to swap: their {theirs} for your {yours}", "swapWants", {
    theirs: "shift",
    yours: "shift",
  }),
  rule("{name} asks the team to take {shift}", "swapAsksTeam", {
    shift: "shift",
  }),
  rule("{name} asks you to take {shift}", "swapAsksYou", { shift: "shift" }),
  rule("{name} can't take {shift}", "swapCantTake", { shift: "shift" }),
  rule("{name} accepted your swap ({shift})", "acceptedSwap", {
    shift: "shift",
  }),
  rule("{name} accepted your shift ({shift})", "acceptedShift", {
    shift: "shift",
  }),
  exact("Now it needs approval.", "needsApproval"),
  rule("{a} and {b} want to swap shifts", "bothWantSwap"),
  rule("{b} wants to take {a}'s shift", "wantsToTake"),
  rule("Swap not approved: {shift}", "swapNotApproved", { shift: "shift" }),
  rule("Swap approved: {shift}", "swapApproved", { shift: "shift" }),
  exact("Your schedule is updated.", "scheduleUpdated"),
  rule("{name} cancelled the swap ({shift})", "swapCancelled", {
    shift: "shift",
  }),
].map((r) => ({ ...r, key: `notifications.${r.key}` }));

const WARNINGS: Rule[] = [
  rule("Planned {planned}, contract {contract}", "hours", {
    planned: "hours",
    contract: "hours",
  }),
  rule("Overlaps the shift ending {time}", "overlaps"),
  rule(
    "Only {hours} rest after the shift ending {time} (11h recommended)",
    "rest",
    { hours: "hours" },
  ),
  rule("Public holiday: {name}", "holiday"),
  rule(
    "Asked for time off that day ({type}, waiting for a decision)",
    "conflict",
  ),
].map((r) => ({ ...r, key: `warnings.${r.key}` }));

const WHY: Rule[] = [
  exact("on time off that day", "why.off"),
  rule("already working {times} on {day}", "why.workingOn", { day: "day" }),
  rule("already working {times}", "why.working"),
];

type Context = { t: DbTranslator; locale: Locale; today: Date };

// "21 Dec" without a year: the year that puts it closest to `today`.
function dayFrom(d: string, mon: string, today: Date) {
  const month = MONTHS.indexOf(mon);
  const year = today.getUTCFullYear();
  const options = [year - 1, year, year + 1].map(
    (y) => new Date(Date.UTC(y, month, Number(d))),
  );
  const best = options.reduce((a, b) =>
    Math.abs(b.getTime() - today.getTime()) <
    Math.abs(a.getTime() - today.getTime())
      ? b
      : a,
  );
  return best.toISOString().slice(0, 10);
}

function day(text: string, c: Context) {
  const m = text.match(/(\d{1,2}) (\w{3})$/);
  if (!m) return text;
  return formatDate(
    dayFrom(m[1], m[2], c.today),
    { weekday: "short", day: "numeric", month: "short" },
    c.locale,
  );
}

function range(text: string, c: Context) {
  const m = text.match(
    /^(\d{1,2})(?: (\w{3}))?(?: – |–)?(?:(\d{1,2}) (\w{3}))?$/,
  );
  if (!m) return text;
  const [, d1, mon1, d2, mon2] = m;
  if (!d2) {
    const only = dayFrom(d1, mon1, c.today);
    return formatRange(only, only, false, c.locale);
  }
  const end = dayFrom(d2, mon2, c.today);
  const start = dayFrom(d1, mon1 ?? mon2, new Date(end + "T00:00:00Z"));
  return formatRange(start, end, false, c.locale);
}

function shift(text: string, c: Context) {
  return text
    .split(" ↔ ")
    .map((s) => {
      const [d, times] = s.split(", ");
      return `${day(d, c)}, ${times}`;
    })
    .join(" ↔ ");
}

function convert(kind: Kind, value: string, c: Context): string | number {
  switch (kind) {
    case "day":
      return day(value, c);
    case "range":
      return range(value, c);
    case "shift":
      return shift(value, c);
    case "label": {
      const weekday = WEEKDAYS.indexOf(value);
      return weekday >= 0 ? weekdayName(weekday + 1, c.locale) : day(value, c);
    }
    case "hours":
      return formatHours(Number(value.slice(0, -1)), c.locale);
    case "status":
      return ["pending", "approved", "rejected", "cancelled"].includes(value)
        ? c.t(`status.${value}`)
        : value;
    case "why":
      return apply(WHY, value, c) ?? value;
    case "days":
      return Number(value);
    default:
      return value;
  }
}

function apply(rules: Rule[], text: string, c: Context): string | null {
  for (const r of rules) {
    const m = text.match(r.re);
    if (!m) continue;
    const values: Record<string, string | number> = {};
    for (const [name, value] of Object.entries(m.groups ?? {}))
      values[name] = convert(r.kinds?.[name] ?? "text", value, c);
    return c.t(r.key, values);
  }
  return null;
}

// The English error patterns ("{name} can't take it: {why}."), for the test that every
// message in the migrations has a translation.
export const errorPatterns = () => ERRORS.map((r) => r.pattern);

// A database error message (P0001), in the user's language.
export function dbErrorText(
  message: string,
  t: DbTranslator,
  locale: Locale,
  today = new Date(),
) {
  return apply(ERRORS, message.trim(), { t, locale, today }) ?? message;
}

// A schedule warning, in the user's language.
export function warningText(
  message: string,
  t: DbTranslator,
  locale: Locale,
  today = new Date(),
) {
  return apply(WARNINGS, message, { t, locale, today }) ?? message;
}

// A notification's title and text, in the user's language. `createdAt` gives the year of
// the dates in it. The decision text ("By Ana. Note") is put back together in parts.
export function notificationText(
  title: string,
  body: string | null,
  t: DbTranslator,
  locale: Locale,
  createdAt = new Date(),
): { title: string; body: string | null } {
  const c = { t, locale, today: createdAt };
  return {
    title: apply(NOTIFICATIONS, title, c) ?? title,
    body: body === null ? null : notificationBody(body, c),
  };
}

function notificationBody(body: string, c: Context) {
  // "Annual leave, 3 days. Note: …"
  const asked = body.match(
    new RegExp(
      "^(?<type>.+), (?<days>[\\d.]+) days?(?:\\. Note: (?<note>.*))?$",
      "s",
    ),
  );
  if (asked?.groups) {
    const first = c.t("notifications.askedBody", {
      type: asked.groups.type,
      days: Number(asked.groups.days),
    });
    return asked.groups.note === undefined
      ? first
      : `${first}. ${c.t("notifications.note", { note: asked.groups.note })}`;
  }
  // "By Ana. Their note. You can ask a person to review it."
  const decided = body.match(
    new RegExp(
      "^(?<changed>Decision changed by|By) (?<by>.+?)(?:\\. (?<note>.*?))?(?<hint>\\. You can ask a person to review it\\.)?$",
      "s",
    ),
  );
  if (decided?.groups) {
    const g = decided.groups;
    const by = g.by === "your manager" ? c.t("yourManager") : g.by; // "ShiftPilot AI" stays
    return [
      c.t(g.changed === "By" ? "notifications.by" : "notifications.changedBy", {
        by,
      }),
      ...(g.note ? [g.note] : []),
      ...(g.hint ? [c.t("notifications.reviewHint")] : []),
    ].join(". ");
  }
  // the approvers' swap text is just the shifts
  if (new RegExp(`^${SHIFT}(?: ↔ ${SHIFT})?$`).test(body))
    return shift(body, c);
  return apply(NOTIFICATIONS, body, c) ?? body;
}
