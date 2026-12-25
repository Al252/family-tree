"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CalendarIcon, ChevronIcon } from "@/components/icons";
import { MONTH_NAMES, dateParts, monthDays, readBack, writeDate, type DateParts } from "@/lib/dates";

type View = "decades" | "years" | "months" | "days";
const SURE: { id: DateParts["qualifier"]; label: string }[] = [
  { id: "exact", label: "Exact" },
  { id: "about", label: "About" },
  { id: "before", label: "Before" },
  { id: "after", label: "After" },
];
const COLUMNS: Record<View, number> = { decades: 3, years: 3, months: 3, days: 7 };
/** Decades on one page: 120 years, so most living relatives are on the first. */
const PAGE = 120;

const decadeOf = (year: number) => Math.floor(year / 10) * 10;

/**
 * A date to type or to pick. The calendar goes decade, year, month, day, so 1932 is two taps away,
 * and each tap already fills the box: stop at the year if that is all anyone knows.
 */
export function DateField({ name, label, initial, placeholder }: { name: string; label: string; initial: string; placeholder: string }) {
  const [text, setText] = useState(initial);
  const [open, setOpen] = useState(false);
  const [today, setToday] = useState<[number, number, number]>([0, 0, 0]);
  const [view, setView] = useState<View>("decades");
  /** What the calendar is showing, which can be ahead of what has been picked. */
  const [year, setYear] = useState(0);
  const [month, setMonth] = useState(1);
  const [sure, setSure] = useState<DateParts["qualifier"]>("exact");
  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const hintId = useId();

  const picked = dateParts(text);
  const [thisYear, thisMonth, thisDay] = today;
  const lastDecade = decadeOf(thisYear);
  const page = Math.floor((lastDecade - decadeOf(year)) / PAGE);
  const pageStart = lastDecade - page * PAGE - PAGE + 10;

  const show = () => {
    const now = new Date();
    setToday([now.getFullYear(), now.getMonth() + 1, now.getDate()]);
    // A date in the future can't be shown on the calendar, so it opens as if empty.
    const at = picked && picked.year <= now.getFullYear() ? picked : null;
    setYear(at?.year ?? now.getFullYear());
    setMonth(at?.month ?? 1);
    setSure(at?.qualifier ?? "exact");
    setView(!at ? "decades" : at.month ? "days" : "months");
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    toggle.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
    };
  }, [open]);

  // Each step brings new buttons, so the keyboard and screen readers are taken to them.
  useEffect(() => {
    if (!open) return;
    const cells = panel.current?.querySelector("[data-cells]");
    (cells?.querySelector<HTMLElement>("[aria-pressed=true]:enabled") ?? cells?.querySelector<HTMLElement>("button:enabled"))?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: "nearest" });
  }, [open, view]);

  const put = (parts: Omit<DateParts, "qualifier">, qualifier = sure) => setText(writeDate({ ...parts, qualifier }));

  const changeSure = (q: DateParts["qualifier"]) => {
    setSure(q);
    if (picked) put(picked, q);
  };

  const step = (by: number) => {
    if (view === "decades") setYear(Math.min(thisYear, year + by * PAGE));
    else if (view === "years") setYear(Math.min(thisYear, year + by * 10));
    else if (view === "months") setYear(year + by);
    else {
      const m = month + by;
      setMonth(m < 1 ? 12 : m > 12 ? 1 : m);
      if (m < 1 || m > 12) setYear(year + by);
    }
  };
  const canStep = (by: number) => {
    if (view === "decades") return by < 0 ? pageStart > 1000 : page > 0;
    if (view === "years") return by < 0 ? decadeOf(year) > 1000 : decadeOf(year) < lastDecade;
    if (view === "months") return by < 0 ? year > 1000 : year < thisYear;
    return by < 0 ? year > 1000 || month > 1 : year < thisYear || month < thisMonth;
  };

  const arrows = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLUMNS[view], ArrowDown: COLUMNS[view] }[e.key];
    if (!by) return;
    e.preventDefault();
    const cells = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled")];
    cells[cells.indexOf(document.activeElement as HTMLButtonElement) + by]?.focus();
  };

  const cells: { key: string; text: string; spoken?: string; on: boolean; off: boolean; pick: () => void }[] =
    view === "decades"
      ? Array.from({ length: PAGE / 10 }, (_, i) => pageStart + i * 10).map((d) => ({
          key: `${d}`,
          text: `${d}s`,
          on: !!picked && decadeOf(picked.year) === d,
          off: d > thisYear,
          pick: () => {
            setYear(d);
            setView("years");
          },
        }))
      : view === "years"
        ? Array.from({ length: 10 }, (_, i) => decadeOf(year) + i).map((y) => ({
            key: `${y}`,
            text: `${y}`,
            on: picked?.year === y,
            off: y > thisYear,
            pick: () => {
              setYear(y);
              put({ year: y, month: null, day: null });
              setView("months");
            },
          }))
        : view === "months"
          ? MONTH_NAMES.map((m, i) => ({
              key: m,
              text: m.slice(0, 3),
              spoken: `${m} ${year}`,
              on: picked?.year === year && picked.month === i + 1,
              off: year === thisYear && i + 1 > thisMonth,
              pick: () => {
                setMonth(i + 1);
                put({ year, month: i + 1, day: null });
                setView("days");
              },
            }))
          : monthDays(year, month)
              .filter((d) => d !== null)
              .map((d) => ({
                key: `${d}`,
                text: `${d}`,
                spoken: `${d} ${MONTH_NAMES[month - 1]} ${year}`,
                on: picked?.year === year && picked.month === month && picked.day === d,
                off: year === thisYear && month === thisMonth && d > thisDay,
                pick: () => {
                  put({ year, month, day: d });
                  close();
                },
              }));

  const spoken = text.trim() ? readBack(text) : null;
  const known = picked && (picked.day ? null : picked.month ? "month" : "year");
  const crumb = "press h-9 cursor-pointer rounded-full px-2.5 text-[15px] font-semibold hover:bg-fill";

  return (
    <div ref={box} className="relative">
      <label htmlFor={name} className="label">
        {label}
      </label>
      <div className="relative">
        <input
          id={name}
          name={name}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          className="field pr-13"
          autoComplete="off"
          aria-describedby={hintId}
        />
        <button
          ref={toggle}
          type="button"
          onClick={() => (open ? setOpen(false) : show())}
          aria-label={`Pick the ${label.toLowerCase()} from a calendar`}
          aria-expanded={open}
          className="press absolute inset-y-0 right-0 flex w-12 cursor-pointer items-center justify-center rounded-xl text-accent"
        >
          <CalendarIcon size={22} />
        </button>
      </div>
      <p id={hintId} className="mt-1.5 text-xs text-muted">
        {spoken ?? (text.trim() ? "Kept as you typed it, but we can’t tell the year for the tree." : "Type it, or tap the calendar.")}
      </p>

      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label={label}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            close();
          }}
          className="calendar absolute top-full left-0 z-30 mt-2 w-full min-w-[19rem] scroll-mt-48 scroll-mb-28 rounded-[22px] bg-surface md:scroll-mb-8 p-3 shadow-[var(--lift)] sm:w-[21rem]"
        >
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => step(-1)} disabled={!canStep(-1)} aria-label="Earlier" className="press flex h-11 w-11 cursor-pointer items-center justify-center rounded-full hover:bg-fill disabled:opacity-25">
              <ChevronIcon size={20} className="rotate-180" />
            </button>
            <div className="flex items-center" aria-live="polite">
              {view === "decades" && (
                <span className="px-2.5 text-[15px] font-semibold">
                  {pageStart} – {Math.min(thisYear, pageStart + PAGE - 1)}
                </span>
              )}
              {view === "years" && (
                <button type="button" className={crumb} onClick={() => setView("decades")} aria-label={`${decadeOf(year)}s, choose another decade`}>
                  {decadeOf(year)}s
                </button>
              )}
              {view === "days" && (
                <button type="button" className={crumb} onClick={() => setView("months")} aria-label={`${MONTH_NAMES[month - 1]}, choose another month`}>
                  {MONTH_NAMES[month - 1]}
                </button>
              )}
              {(view === "months" || view === "days") && (
                <button type="button" className={crumb} onClick={() => setView("years")} aria-label={`${year}, choose another year`}>
                  {year}
                </button>
              )}
            </div>
            <button type="button" onClick={() => step(1)} disabled={!canStep(1)} aria-label="Later" className="press flex h-11 w-11 cursor-pointer items-center justify-center rounded-full hover:bg-fill disabled:opacity-25">
              <ChevronIcon size={20} />
            </button>
          </div>

          <div key={view} className="calendar-step mt-1">
            {view === "days" && (
              <div className="grid grid-cols-7 text-center text-[13px] text-muted" aria-hidden="true">
                {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                  <span key={i} className="py-1">
                    {d}
                  </span>
                ))}
              </div>
            )}
            <div data-cells onKeyDown={arrows} className={`grid ${view === "days" ? "grid-cols-7" : "grid-cols-3 gap-1.5"}`}>
              {cells.map((c, i) => (
                <button
                  key={c.key}
                  type="button"
                  aria-label={c.spoken}
                  aria-pressed={c.on}
                  disabled={c.off}
                  onClick={c.pick}
                  style={view === "days" && i === 0 ? { gridColumnStart: monthDays(year, month).indexOf(1) + 1 } : undefined}
                  className={`press flex h-11 cursor-pointer items-center justify-center rounded-full text-base tabular-nums disabled:cursor-default disabled:opacity-30 ${c.on ? "bg-accent font-semibold text-on-accent" : view === "days" ? "enabled:hover:bg-fill" : "bg-fill enabled:hover:bg-line"}`}
                >
                  {c.text}
                </button>
              ))}
            </div>
          </div>

          <div role="group" aria-label="How sure is this date?" className="mt-3 flex gap-1 rounded-full bg-fill p-1">
            {SURE.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={sure === s.id}
                onClick={() => changeSure(s.id)}
                className={`press h-9 flex-1 cursor-pointer rounded-full text-sm font-medium ${sure === s.id ? "bg-raised text-ink shadow-[0_1px_4px_rgb(0_0_0/0.16)] dark:bg-line-strong" : "text-ink-2"}`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="mt-2 flex items-center justify-between">
            <button
              type="button"
              disabled={!text}
              onClick={() => {
                setText("");
                setSure("exact");
                setYear(thisYear);
                setView("decades");
              }}
              className="press h-11 cursor-pointer rounded-full px-4 text-[15px] font-medium text-muted hover:text-ink disabled:opacity-40"
            >
              Clear
            </button>
            <button type="button" onClick={close} className="press h-11 cursor-pointer rounded-full px-4 text-[15px] font-semibold text-accent">
              {known ? `Only the ${known} is known` : "Done"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
