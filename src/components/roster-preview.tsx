import { cn } from "@/lib/utils";

type Shift = "morning" | "evening" | "night" | "holiday" | null;

const SHIFT_STYLE: Record<
  Exclude<Shift, null>,
  { label: string; className: string }
> = {
  morning: { label: "07–15", className: "border-amber bg-amber/15 text-ink" },
  evening: { label: "15–23", className: "border-dusk bg-dusk/15 text-ink" },
  night: { label: "23–07", className: "border-night bg-night/15 text-ink" },
  holiday: { label: "Holiday", className: "border-leaf bg-leaf/15 text-leaf" },
};

const DAYS = [
  "Mon 8",
  "Tue 9",
  "Wed 10",
  "Thu 11",
  "Fri 12",
  "Sat 13",
  "Sun 14",
];

// A sample week. Friday (index 4) is where the animation happens.
const ROWS: { name: string; team: string; week: Shift[] }[] = [
  {
    name: "Elira",
    team: "Kitchen",
    week: ["morning", "morning", null, "morning", "morning", "evening", null],
  },
  {
    name: "Ardit",
    team: "Bar",
    week: ["evening", null, "evening", "evening", null, "night", "night"],
  },
  {
    name: "Ana",
    team: "Floor",
    week: ["morning", "evening", "evening", null, "evening", "morning", null],
  },
  {
    name: "Marco",
    team: "Floor",
    week: [null, "morning", "morning", "morning", "morning", null, "evening"],
  },
];

function Block({ shift }: { shift: Shift }) {
  if (!shift)
    return (
      <span
        className="block h-9 rounded-[4px] border border-dashed border-line"
        aria-label="Off"
      />
    );
  const s = SHIFT_STYLE[shift];
  return (
    <span
      className={cn(
        "type-condensed flex h-9 items-center rounded-[4px] border-l-[3px] px-2 text-[13px] font-semibold",
        s.className,
      )}
    >
      {s.label}
    </span>
  );
}

// The landing page's main visual: a weekly rota where Ana's holiday request
// is approved and Ardit picks up her Friday evening shift.
export function RosterPreview() {
  return (
    <figure className="overflow-hidden rounded-xl border border-line bg-surface shadow-[0_1px_0_var(--line),0_24px_48px_-24px_rgb(22_34_58/0.35)]">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <span className="font-semibold text-ink">Café Tirana</span>
        <span className="type-condensed text-sm font-semibold text-muted">
          Week 50, 8–14 December
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-separate border-spacing-1 px-2 py-2 text-left">
          <thead>
            <tr>
              <th className="w-20" />
              {DAYS.map((d, i) => (
                <th
                  key={d}
                  scope="col"
                  className={cn(
                    "type-condensed pb-1 text-xs font-semibold text-muted",
                    i === 4 && "text-ink",
                  )}
                >
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.name}>
                <th scope="row" className="pr-2 font-normal">
                  <span className="block text-sm font-semibold text-ink">
                    {row.name}
                  </span>
                  <span className="block text-xs text-muted">{row.team}</span>
                </th>
                {row.week.map((shift, i) => {
                  const isAna = row.name === "Ana" && i === 4;
                  const isArdit = row.name === "Ardit" && i === 4;
                  if (isAna || isArdit) {
                    return (
                      <td key={i} className="relative">
                        <span className="sp-before block">
                          <Block shift={shift} />
                        </span>
                        <span className="sp-after absolute inset-0">
                          <span
                            className={cn(
                              "block rounded-[5px]",
                              isArdit &&
                                "ring-2 ring-amber ring-offset-1 ring-offset-surface",
                            )}
                          >
                            <Block shift={isAna ? "holiday" : "evening"} />
                          </span>
                        </span>
                      </td>
                    );
                  }
                  return (
                    <td key={i}>
                      <Block shift={shift} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <figcaption className="grid gap-2 border-t border-line bg-canvas/60 p-4 sm:grid-cols-2">
        <p className="sp-request rounded-lg rounded-bl-sm bg-surface px-3 py-2 text-sm text-text ring-1 ring-line">
          <span className="font-semibold text-ink">Ana:</span> Can I take Friday
          off? My sister is getting married.
        </p>
        <p className="sp-reply rounded-lg rounded-br-sm bg-ink px-3 py-2 text-sm text-surface">
          Approved by Marco. Ardit covers your Friday evening. You have 13
          holiday days left.
        </p>
      </figcaption>
    </figure>
  );
}
