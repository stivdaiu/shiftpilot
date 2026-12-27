"use client";

import { useActionState, useState } from "react";
import { Info, Plus, StickyNote, TriangleAlert, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { FormState } from "@/app/(auth)/actions";
import { buttonClasses } from "@/components/button";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { Modal } from "@/components/modal";
import { Select } from "@/components/select";
import { cn } from "@/lib/utils";
import {
  COLOR_CLASSES,
  emptyDay,
  formatDate,
  formatHours,
  formatShift,
  ISO_WEEKDAYS,
  shiftHours,
  toInputTime,
  weekdayName,
  weekdayOf,
  type ScheduleDay,
  type SchedulePerson,
  type ScheduleWarning,
  type ShiftInput,
  type ShiftTemplate,
} from "@/lib/schedule";
import { swapOn, type DayShift, type SwapMark } from "@/lib/swaps";
import { loadRegularWeek, saveDay, saveRegularWeek } from "./actions";
import { SwapLabel } from "./swaps/swap-label";
import { SwapTrigger, useSwapPanel } from "./swaps/swap-panel";

type Props = {
  days: string[];
  today: string;
  people: SchedulePerson[];
  templates: ShiftTemplate[]; // the ones in use (not archived)
  holidays: Record<string, string>;
  warnings: ScheduleWarning[];
  swaps: SwapMark[]; // shifts in an open or accepted swap
  editable: boolean;
  meId: string;
};

type DayTarget = { person: SchedulePerson; day: string };
type WeekTarget = {
  person: SchedulePerson;
  week: Record<number, ShiftInput[]> | null; // null while loading
  error?: string;
};

// The week: a grid on wide screens, one day at a time on phones.
// Planners click a cell to change that day, and a name to set the regular week.
// Everyone can ask to swap their own shifts, from today on.
export function ScheduleBoard(props: Props) {
  const { days, today, people, editable, templates } = props;
  const t = useTranslations("schedule.board");
  const locale = useLocale();
  const [dayTarget, setDayTarget] = useState<DayTarget | null>(null);
  const [weekTarget, setWeekTarget] = useState<WeekTarget | null>(null);
  const [phoneDay, setPhoneDay] = useState(
    days.includes(today) ? today : days[0],
  );

  const { openSwap, panel: swapPanel } = useSwapPanel();

  function openWeek(person: SchedulePerson) {
    setWeekTarget({ person, week: null });
    loadRegularWeek(person.id, today).then((r) =>
      setWeekTarget((cur) =>
        cur?.person.id === person.id
          ? { person, week: r.week ?? {}, error: r.error }
          : cur,
      ),
    );
  }

  const onDay = editable
    ? (person: SchedulePerson, day: string) => setDayTarget({ person, day })
    : undefined;
  const onName = editable ? openWeek : undefined;
  const warningsOn = (id: string, day: string | null) =>
    props.warnings.filter((w) => w.employeeId === id && w.day === day);
  const dayOf = (p: SchedulePerson, day: string) => p.days[day] ?? emptyDay();
  const onSwap = (p: SchedulePerson, day: string) =>
    p.id === props.meId && day >= today ? openSwap : undefined;
  const hasRegular = people.some((p) =>
    Object.values(p.days).some((d) => d.shifts.length > 0 && !d.changed),
  );

  return (
    <>
      <WarningSummary warnings={props.warnings} people={people} />
      {editable && !hasRegular && (
        <p className="mt-4 rounded-md border border-line bg-surface px-4 py-3 text-sm text-text">
          {t("clickName")}
        </p>
      )}

      {/* Wide screens: the whole week */}
      <div className="mt-4 hidden overflow-x-auto rounded-xl border border-line bg-surface md:block">
        <table className="w-full min-w-[60rem] table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-44" />
            {days.map((d) => (
              <col key={d} />
            ))}
            <col className="w-28" />
          </colgroup>
          <thead>
            <tr className="border-b border-line">
              <th
                scope="col"
                className="px-4 py-2 text-left font-semibold text-muted"
              >
                {t("person")}
              </th>
              {days.map((d) => (
                <DayHeader
                  key={d}
                  day={d}
                  today={today}
                  holiday={props.holidays[d]}
                />
              ))}
              <th
                scope="col"
                className="px-3 py-2 text-right font-semibold text-muted"
              >
                {t("hours")}
              </th>
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id} className="border-b border-line last:border-0">
                <th scope="row" className="px-4 py-2 text-left align-top">
                  <PersonName person={p} meId={props.meId} onOpen={onName} />
                </th>
                {days.map((d) => (
                  <td
                    key={d}
                    className={cn(
                      "border-l border-line p-1.5 align-top",
                      d === today && "bg-amber/[0.06]",
                      props.holidays[d] && "bg-amber/10",
                    )}
                  >
                    <DayCell
                      person={p}
                      day={d}
                      info={dayOf(p, d)}
                      warnings={warningsOn(p.id, d)}
                      swaps={props.swaps}
                      onOpen={onDay}
                      onSwap={onSwap(p, d)}
                    />
                  </td>
                ))}
                <td className="border-l border-line px-3 py-2 text-right align-top">
                  <HoursCell
                    person={p}
                    days={days}
                    warnings={warningsOn(p.id, null)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phones: one day at a time */}
      <div className="mt-4 md:hidden">
        <div
          role="group"
          aria-label={t("chooseDay")}
          className="grid grid-cols-7 gap-1"
        >
          {days.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setPhoneDay(d)}
              aria-pressed={d === phoneDay}
              className={cn(
                "flex flex-col items-center rounded-lg border py-1.5 text-xs transition",
                d === phoneDay
                  ? "border-ink bg-surface text-ink"
                  : "border-transparent text-muted hover:bg-surface",
                props.holidays[d] && "bg-amber/10",
              )}
            >
              {formatDate(d, { weekday: "short" }, locale)}
              <span
                className={cn(
                  "type-condensed mt-0.5 flex size-7 items-center justify-center rounded-full text-base font-bold",
                  d === today ? "bg-ink text-surface" : "text-ink",
                )}
              >
                {formatDate(d, { day: "numeric" }, locale)}
              </span>
            </button>
          ))}
        </div>
        {props.holidays[phoneDay] && (
          <p className="mt-3 rounded-md bg-amber/10 px-3 py-2 text-sm text-ink">
            {t("publicHoliday", { name: props.holidays[phoneDay] })}
          </p>
        )}
        <ul className="mt-3 flex flex-col gap-2">
          {people.map((p) => (
            <li
              key={p.id}
              className="rounded-xl border border-line bg-surface p-3"
            >
              <div className="flex items-start justify-between gap-3">
                <PersonName person={p} meId={props.meId} onOpen={onName} />
                <HoursCell
                  person={p}
                  days={days}
                  warnings={warningsOn(p.id, null)}
                />
              </div>
              <div className="mt-2">
                <DayCell
                  person={p}
                  day={phoneDay}
                  info={dayOf(p, phoneDay)}
                  warnings={warningsOn(p.id, phoneDay)}
                  swaps={props.swaps}
                  onOpen={onDay}
                  onSwap={onSwap(p, phoneDay)}
                />
              </div>
            </li>
          ))}
        </ul>
      </div>

      {swapPanel}
      {dayTarget && (
        <DayPanel
          key={`${dayTarget.person.id}|${dayTarget.day}`}
          person={dayTarget.person}
          day={dayTarget.day}
          info={dayOf(dayTarget.person, dayTarget.day)}
          templates={templates}
          onClose={() => setDayTarget(null)}
        />
      )}
      {weekTarget && (
        <Modal
          title={t("regularWeek")}
          subtitle={weekTarget.person.name}
          onClose={() => setWeekTarget(null)}
        >
          {weekTarget.week === null ? (
            <p className="text-sm text-muted">{t("loading")}</p>
          ) : weekTarget.error ? (
            <FormMessage error={weekTarget.error} />
          ) : (
            <RegularWeekForm
              person={weekTarget.person}
              initial={weekTarget.week}
              today={today}
              templates={templates}
              onClose={() => setWeekTarget(null)}
            />
          )}
        </Modal>
      )}
    </>
  );
}

// ---------- Pieces of the grid ----------

function DayHeader({
  day,
  today,
  holiday,
}: {
  day: string;
  today: string;
  holiday?: string;
}) {
  const locale = useLocale();
  return (
    <th
      scope="col"
      className={cn(
        "border-l border-line px-2 py-2 text-left font-normal",
        holiday && "bg-amber/15",
      )}
    >
      <span className="block text-xs text-muted">
        {formatDate(day, { weekday: "short" }, locale)}
      </span>
      <span
        className={cn(
          "type-condensed mt-0.5 inline-flex h-7 min-w-7 items-center justify-center rounded-full px-1.5 text-base font-bold",
          day === today ? "bg-ink text-surface" : "text-ink",
        )}
      >
        {formatDate(day, { day: "numeric", month: "short" }, locale)}
      </span>
      {holiday && (
        <span className="mt-0.5 block truncate text-[11px] font-medium text-ink">
          {holiday}
        </span>
      )}
    </th>
  );
}

function PersonName({
  person,
  meId,
  onOpen,
}: {
  person: SchedulePerson;
  meId: string;
  onOpen?: (p: SchedulePerson) => void;
}) {
  const t = useTranslations("schedule.board");
  const tc = useTranslations("common");
  const content = (
    <>
      <span
        className={cn(
          "block truncate font-medium text-ink",
          person.id === meId && "font-semibold",
        )}
      >
        {person.name}
        {person.id === meId && (
          <span className="font-normal text-muted"> {t("you")}</span>
        )}
      </span>
      {person.role === "manager" && (
        <span className="block text-xs text-muted">{tc("roles.manager")}</span>
      )}
    </>
  );
  return onOpen ? (
    <button
      type="button"
      onClick={() => onOpen(person)}
      title={t("regularWeek")}
      aria-label={t("regularWeekOf", { name: person.name })}
      className="block min-w-0 max-w-full rounded-md text-left underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-amber"
    >
      {content}
    </button>
  ) : (
    <span className="block min-w-0">{content}</span>
  );
}

function HoursCell({
  person,
  days,
  warnings,
}: {
  person: SchedulePerson;
  days: string[];
  warnings: ScheduleWarning[];
}) {
  const t = useTranslations("schedule.board");
  const locale = useLocale();
  const planned = days.reduce(
    (sum, d) =>
      sum + (person.days[d]?.shifts.reduce((h, s) => h + s.hours, 0) ?? 0),
    0,
  );
  const over =
    person.contractHours !== null && planned > person.contractHours
      ? planned - person.contractHours
      : 0;
  // The hours note is shown as "2h over contract", so skip its own text.
  const others = warnings.filter((w) => w.kind !== "hours");
  return (
    <span className="block text-right">
      <span className="type-condensed block font-semibold text-ink">
        {formatHours(planned, locale)}
        {person.contractHours !== null && (
          <span className="font-normal text-muted">
            {" "}
            / {formatHours(person.contractHours, locale)}
          </span>
        )}
      </span>
      {over > 0 && (
        <span className="flex items-center justify-end gap-1 text-xs text-muted">
          <Info className="size-3 shrink-0 text-night" aria-hidden="true" />
          {t("overContract", { hours: formatHours(over, locale) })}
        </span>
      )}
      {others.map((w) => (
        <WarningText key={w.message} warning={w} />
      ))}
    </span>
  );
}

function DayCell({
  person,
  day,
  info,
  warnings,
  swaps,
  onOpen,
  onSwap,
}: {
  person: SchedulePerson;
  day: string;
  info: ScheduleDay;
  warnings: ScheduleWarning[];
  swaps: SwapMark[];
  onOpen?: (person: SchedulePerson, day: string) => void;
  onSwap?: (shift: DayShift) => void; // only on my own shifts, from today on
}) {
  const t = useTranslations("schedule.board");
  const locale = useLocale();
  const dayName = formatDate(
    day,
    { weekday: "short", day: "numeric", month: "short" },
    locale,
  );

  // Approved time off wins: the shift is gone by itself, nothing to plan.
  if (info.timeOff) {
    return (
      <span className="block rounded-[4px] bg-canvas px-2 py-1.5 text-xs font-medium text-muted ring-1 ring-inset ring-line">
        {info.timeOff}
      </span>
    );
  }

  const swapFor = (start: string) => swapOn(swaps, person.id, day, start);
  const summary =
    info.shifts.length > 0
      ? info.shifts
          .map(
            (s) =>
              formatShift(s) +
              (swapFor(s.start).active ? ` ${t("swapRequested")}` : ""),
          )
          .join(", ")
      : info.dayOff
        ? t("dayOffLower")
        : info.holiday
          ? t("holidayLower", { name: info.holiday })
          : t("nothing");
  const content = (
    <span className="flex flex-col gap-1">
      {info.holiday && (
        <span className="block rounded-[4px] bg-canvas px-2 py-1.5 text-left text-xs font-medium text-muted ring-1 ring-inset ring-line">
          {info.holiday}
          <span className="block text-[11px] font-normal">
            {t("publicHolidayLower")}
          </span>
        </span>
      )}
      {info.dayOff && (
        <span className="block rounded-[4px] border border-dashed border-line px-2 py-1 text-xs font-medium text-muted">
          {t("dayOff")}
        </span>
      )}
      {info.shifts.map((s, i) => (
        <span
          key={i}
          className={cn(
            "block rounded-[4px] border-l-[3px] px-2 py-1 text-left",
            COLOR_CLASSES[s.color],
          )}
        >
          <span className="type-condensed block text-[13px] font-semibold text-ink">
            {formatShift(s)}
          </span>
          {s.templateName && (
            <span className="block truncate text-[11px] text-muted">
              {s.templateName}
            </span>
          )}
          {swapFor(s.start).active && <SwapLabel />}
        </span>
      ))}
      {info.changed && (
        <span className="flex items-center gap-1 text-[11px] font-medium text-muted">
          <span className="size-1.5 rounded-full bg-amber" aria-hidden="true" />
          {t("changed")}
          {info.note && (
            <StickyNote
              className="size-3"
              aria-label={t("noteLabel", { note: info.note })}
            />
          )}
        </span>
      )}
      {onOpen && info.shifts.length === 0 && !info.dayOff && (
        <span className="flex h-9 items-center justify-center rounded-[4px] border border-dashed border-line text-muted">
          <Plus className="size-3.5" aria-hidden="true" />
        </span>
      )}
    </span>
  );

  return (
    <div className="flex flex-col gap-1">
      {onOpen ? (
        <button
          type="button"
          onClick={() => onOpen(person, day)}
          aria-label={t(info.changed ? "cellLabelChanged" : "cellLabel", {
            name: person.name,
            day: dayName,
            summary,
          })}
          title={info.note ?? undefined}
          className="block w-full rounded-[5px] text-left transition hover:brightness-95 focus-visible:outline-2 focus-visible:outline-amber"
        >
          {content}
        </button>
      ) : (
        <span title={info.note ?? undefined}>{content}</span>
      )}
      {/* Outside the cell's own button: a button can't be inside a button */}
      {onSwap &&
        info.shifts
          .filter((s) => !swapFor(s.start).asked)
          .map((s) => (
            <SwapTrigger
              key={s.start}
              shift={{ day, start: s.start, end: s.end }}
              several={info.shifts.length > 1}
              onClick={() => onSwap({ day, start: s.start, end: s.end })}
            />
          ))}
      {warnings.map((w) => (
        <WarningText key={w.kind + w.message} warning={w} />
      ))}
    </div>
  );
}

// Notes are info only and never block saving. Only a time-off conflict
// is amber, because the manager should look at it.
function WarningText({ warning }: { warning: ScheduleWarning }) {
  if (warning.kind === "conflict") {
    return (
      <span className="flex items-start gap-1 text-left text-[11px] leading-tight text-amber">
        <TriangleAlert className="mt-px size-3 shrink-0" aria-hidden="true" />
        <span>{warning.message}</span>
      </span>
    );
  }
  // The holiday is already in the column header, so just the icon here.
  if (warning.kind === "holiday") {
    return (
      <span className="flex text-muted" title={warning.message}>
        <Info className="size-3 shrink-0" aria-hidden="true" />
        <span className="sr-only">{warning.message}</span>
      </span>
    );
  }
  return (
    <span className="flex items-start gap-1 text-left text-[11px] leading-tight text-muted">
      <Info className="mt-px size-3 shrink-0" aria-hidden="true" />
      <span>{warning.message}</span>
    </span>
  );
}

// "3 notes" at the top, opening to the full list. Conflicts come first.
function WarningSummary({
  warnings,
  people,
}: {
  warnings: ScheduleWarning[];
  people: SchedulePerson[];
}) {
  const t = useTranslations("schedule.board");
  const locale = useLocale();
  if (warnings.length === 0) return null;
  const name = (id: string) =>
    people.find((p) => p.id === id)?.name ?? t("someone");
  const conflicts = warnings.filter((w) => w.kind === "conflict");
  const others = warnings.filter((w) => w.kind !== "conflict");
  const row = (w: ScheduleWarning, i: number) => (
    <li key={i} className="flex flex-wrap gap-x-2">
      <span className="font-semibold text-ink">{name(w.employeeId)}</span>
      <span className="text-muted">
        {w.day
          ? formatDate(w.day, { weekday: "short", day: "numeric" }, locale)
          : t("week")}
      </span>
      <span>{w.message}</span>
    </li>
  );
  return (
    <details className="group mt-4 rounded-xl border border-line bg-surface">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-night focus-visible:outline-2 focus-visible:outline-amber">
        <Info className="size-4" aria-hidden="true" />
        {t("notes", { count: warnings.length })}
        <span className="ml-auto text-xs font-normal text-muted group-open:hidden">
          {t("show")}
        </span>
        <span className="ml-auto hidden text-xs font-normal text-muted group-open:inline">
          {t("hide")}
        </span>
      </summary>
      <div className="flex flex-col gap-3 border-t border-line px-4 py-3 text-sm text-text">
        {conflicts.length > 0 && (
          <div>
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-amber">
              <TriangleAlert className="size-3.5" aria-hidden="true" />
              {t("needsLook")}
            </p>
            <ul className="flex flex-col gap-1.5">{conflicts.map(row)}</ul>
          </div>
        )}
        {others.length > 0 && (
          <ul className="flex flex-col gap-1.5">{others.map(row)}</ul>
        )}
      </div>
    </details>
  );
}

// ---------- Panels ----------

// The shifts of one day (or one weekday): shift type or custom times, add, remove.
function ShiftList({
  value,
  onChange,
  templates,
  compact,
}: {
  value: ShiftInput[];
  onChange: (next: ShiftInput[]) => void;
  templates: ShiftTemplate[];
  compact?: boolean;
}) {
  const t = useTranslations("schedule.board");
  const set = (i: number, patch: Partial<ShiftInput>) =>
    onChange(value.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  return (
    <ul className="flex flex-col gap-3">
      {value.map((s, i) => (
        <li
          key={i}
          className={cn(
            "grid items-end gap-2",
            compact
              ? "grid-cols-[1fr_6.5rem_6.5rem_auto]"
              : "grid-cols-2 sm:grid-cols-[1fr_7rem_7rem_auto]",
          )}
        >
          <div className={cn(!compact && "col-span-2 sm:col-span-1")}>
            <Select
              label={t("shiftType")}
              value={s.templateId ?? ""}
              onChange={(e) => {
                const type = templates.find((x) => x.id === e.target.value);
                set(
                  i,
                  type
                    ? {
                        templateId: type.id,
                        start: type.start,
                        end: toInputTime(type.end),
                      }
                    : { templateId: null },
                );
              }}
              className="h-10"
            >
              {templates.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name} ({formatShift(type)})
                </option>
              ))}
              <option value="">{t("customTimes")}</option>
            </Select>
          </div>
          <Field
            label={t("start")}
            type="time"
            required
            value={s.start}
            onChange={(e) =>
              set(i, { start: e.target.value, templateId: null })
            }
            className="type-condensed h-10"
          />
          <Field
            label={t("end")}
            type="time"
            required
            value={s.end}
            onChange={(e) => set(i, { end: e.target.value, templateId: null })}
            className="type-condensed h-10"
          />
          <button
            type="button"
            onClick={() => onChange(value.filter((_, j) => j !== i))}
            aria-label={t("removeShift", { n: i + 1 })}
            className="mb-1 flex size-8 items-center justify-center rounded-md text-muted hover:bg-danger/10 hover:text-danger focus-visible:outline-2 focus-visible:outline-amber"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

// A new shift starts as the first shift type, or 08:00–16:00.
const newShift = (templates: ShiftTemplate[]): ShiftInput =>
  templates[0]
    ? {
        templateId: templates[0].id,
        start: templates[0].start,
        end: toInputTime(templates[0].end),
      }
    : { templateId: null, start: "08:00", end: "16:00" };

const totalHours = (list: ShiftInput[]) =>
  list.reduce(
    (h, s) => h + (s.start && s.end ? shiftHours(s.start, s.end) : 0),
    0,
  );

// Change ONE day: other times, a second shift, or a day off. Or back to the regular week.
function DayPanel({
  person,
  day,
  info,
  templates,
  onClose,
}: {
  person: SchedulePerson;
  day: string;
  info: ScheduleDay;
  templates: ShiftTemplate[];
  onClose: () => void;
}) {
  const t = useTranslations("schedule.board");
  const tc = useTranslations("common");
  const locale = useLocale();
  const [shifts, setShifts] = useState<ShiftInput[]>(
    info.shifts.map((s) => ({
      start: s.start,
      end: toInputTime(s.end),
      templateId: s.templateId,
    })),
  );
  const [state, action, pending] = useActionState<FormState, FormData>(
    async (prev, formData) => {
      const result = await saveDay(prev, formData);
      if (!result.error) onClose();
      return result;
    },
    {},
  );

  return (
    <Modal
      title={t("changeDay")}
      subtitle={`${person.name}, ${formatDate(day, { weekday: "long", day: "numeric", month: "long" }, locale)}`}
      onClose={onClose}
    >
      <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="employeeId" value={person.id} />
        <input type="hidden" name="day" value={day} />
        <input type="hidden" name="shifts" value={JSON.stringify(shifts)} />

        {shifts.length === 0 ? (
          <p className="rounded-md border border-dashed border-line px-3 py-3 text-sm text-muted">
            {info.holiday
              ? t("holidayEmpty", { name: info.holiday })
              : t("dayOffEmpty")}
          </p>
        ) : (
          <ShiftList
            value={shifts}
            onChange={setShifts}
            templates={templates}
          />
        )}

        <div className="flex flex-wrap gap-2">
          {shifts.length < 4 && (
            <button
              type="button"
              onClick={() => setShifts([...shifts, newShift(templates)])}
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              <Plus className="size-4" aria-hidden="true" />
              {shifts.length === 0 ? t("addShift") : t("addSecond")}
            </button>
          )}
          {shifts.length > 0 && (
            <button
              type="button"
              onClick={() => setShifts([])}
              className={buttonClasses({ variant: "ghost", size: "sm" })}
            >
              {t("dayOff")}
            </button>
          )}
          {shifts.length > 0 && (
            <span className="self-center text-sm text-muted">
              {formatHours(totalHours(shifts), locale)}
            </span>
          )}
        </div>

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold text-ink">
            {t("note")}{" "}
            <span className="font-normal text-muted">{tc("optional")}</span>
          </span>
          <textarea
            name="note"
            defaultValue={info.note ?? ""}
            maxLength={200}
            rows={2}
            placeholder={t("notePlaceholder")}
            className="rounded-md border border-line bg-surface px-3 py-2 text-ink placeholder:text-muted/70 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
          />
        </label>

        <p className="text-sm text-muted">{t("onlyThisDay")}</p>

        <FormMessage error={state.error} />

        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={pending} className={buttonClasses()}>
            {pending ? tc("saving") : tc("save")}
          </button>
          <button
            type="button"
            onClick={onClose}
            className={buttonClasses({ variant: "ghost" })}
          >
            {tc("cancel")}
          </button>
          {info.changed && (
            <button
              type="submit"
              name="intent"
              value="reset"
              disabled={pending}
              className={buttonClasses({
                variant: "secondary",
                className: "ml-auto",
              })}
            >
              {t("backToRegular")}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}

// The regular week: Monday to Sunday, repeating, from a start date.
function RegularWeekForm({
  person,
  initial,
  today,
  templates,
  onClose,
}: {
  person: SchedulePerson;
  initial: Record<number, ShiftInput[]>;
  today: string;
  templates: ShiftTemplate[];
  onClose: () => void;
}) {
  const t = useTranslations("schedule.board");
  const tc = useTranslations("common");
  const locale = useLocale();
  const [week, setWeek] = useState<ShiftInput[][]>(
    ISO_WEEKDAYS.map((d) =>
      (initial[d] ?? []).map((s) => ({ ...s, end: toInputTime(s.end) })),
    ),
  );
  const [state, action, pending] = useActionState<FormState, FormData>(
    async (prev, formData) => {
      const result = await saveRegularWeek(prev, formData);
      if (!result.error) onClose();
      return result;
    },
    {},
  );
  const setDay = (i: number, list: ShiftInput[]) =>
    setWeek(week.map((d, j) => (j === i ? list : d)));
  const flat = week.flatMap((list, i) =>
    list.map((s) => ({ weekday: i + 1, ...s })),
  );

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="employeeId" value={person.id} />
      <input type="hidden" name="week" value={JSON.stringify(flat)} />

      <ol className="flex flex-col divide-y divide-line rounded-lg border border-line">
        {ISO_WEEKDAYS.map((d, i) => (
          <li
            key={d}
            className={cn(
              "flex flex-col gap-2 px-3 py-2.5",
              weekdayOf(today) === i + 1 && "bg-amber/[0.06]",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-ink">
                {weekdayName(d, locale)}
              </span>
              <span className="flex items-center gap-1">
                {week[i].length === 0 && (
                  <span className="mr-1 text-sm text-muted">{t("off")}</span>
                )}
                {week[i].length < 4 && (
                  <button
                    type="button"
                    onClick={() => setDay(i, [...week[i], newShift(templates)])}
                    aria-label={t("addShiftOn", {
                      day: weekdayName(d, locale),
                    })}
                    className={buttonClasses({ variant: "ghost", size: "sm" })}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    {week[i].length === 0 ? t("shift") : ""}
                  </button>
                )}
                {week[i].length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDay(i, [])}
                    className={buttonClasses({ variant: "ghost", size: "sm" })}
                  >
                    {t("off")}
                  </button>
                )}
              </span>
            </div>
            {week[i].length > 0 && (
              <ShiftList
                value={week[i]}
                onChange={(list) => setDay(i, list)}
                templates={templates}
                compact
              />
            )}
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-44">
          <Field
            label={t("startsOn")}
            name="from"
            type="date"
            required
            min={today}
            defaultValue={today}
          />
        </div>
        <span className="pb-3 text-sm text-muted">
          {person.contractHours !== null
            ? t("weekContract", {
                hours: formatHours(totalHours(flat), locale),
                contract: formatHours(person.contractHours, locale),
              })
            : t("weekHours", { hours: formatHours(totalHours(flat), locale) })}
        </span>
      </div>
      <p className="text-sm text-muted">{t("repeats")}</p>

      <FormMessage error={state.error} />

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={buttonClasses()}>
          {pending ? tc("saving") : tc("save")}
        </button>
        <button
          type="button"
          onClick={onClose}
          className={buttonClasses({ variant: "ghost" })}
        >
          {tc("cancel")}
        </button>
      </div>
    </form>
  );
}
