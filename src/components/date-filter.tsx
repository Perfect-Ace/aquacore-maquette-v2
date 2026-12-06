import { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import type { Day } from "@/data/types";
import { addDays, dayShort, monthLong } from "@/lib/format";
import { WEEK, monthGrid, shiftMonth } from "@/lib/month";
import { cn } from "@/lib/utils";
import { Button } from "./ui";

/**
 * A button that drops down a calendar. Tap one date, or several, then "Afficher".
 * `marked`: dates that have something (a small dot under the number).
 */
export function DateFilter({
  value,
  onChange,
  today,
  marked,
}: {
  value: Day[];
  onChange: (days: Day[]) => void;
  today: Day;
  marked: Set<Day>;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Day[]>(value);
  const [month, setMonth] = useState((value[0] ?? today).slice(0, 7));
  const box = useRef<HTMLDivElement>(null);

  const show = () => {
    setDraft(value);
    setMonth((value[0] ?? today).slice(0, 7));
    setOpen(true);
  };
  const apply = (days: Day[]) => {
    onChange([...days].sort().reverse());
    setOpen(false);
  };
  const toggle = (d: Day) =>
    setDraft((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]));

  // Close on a click outside or on Escape.
  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", click);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", click);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  const label =
    value.length === 0
      ? "Toutes les dates"
      : value.length === 1
        ? dayShort(value[0]!)
        : `${value.length} dates`;
  const quick = [
    { label: "Aujourd'hui", days: [today] },
    { label: "Hier", days: [addDays(today, -1)] },
    {
      label: "7 derniers jours",
      days: Array.from({ length: 7 }, (_, i) => addDays(today, -i)),
    },
  ];

  return (
    <div ref={box} className="relative">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => (open ? setOpen(false) : show())}
          className={cn(
            "inline-flex h-11 items-center gap-2 rounded-xl border px-3.5 text-sm font-medium transition-colors",
            value.length
              ? "border-sea-600 bg-sea-50 text-sea-900"
              : "border-border bg-surface text-ink hover:bg-mist-50",
          )}
        >
          <CalendarDays className="size-4" aria-hidden />
          {label}
          <ChevronDown
            className={cn("size-4 transition-transform", open && "rotate-180")}
            aria-hidden
          />
        </button>
        {value.length > 0 && (
          <button
            type="button"
            aria-label="Voir toutes les dates"
            onClick={() => onChange([])}
            className="grid size-11 place-items-center rounded-xl text-ink-soft hover:bg-mist-100 hover:text-ink"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      {open && (
        <div
          role="dialog"
          aria-label="Choisir les dates"
          className="absolute top-full left-0 z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-3.5 shadow-lift"
        >
          <div className="mb-3 flex flex-wrap gap-1.5">
            {quick.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => apply(q.days)}
                className="h-8 rounded-full bg-mist-100 px-3 text-xs font-medium text-ink-soft hover:bg-mist-200 hover:text-ink"
              >
                {q.label}
              </button>
            ))}
          </div>

          <div className="mb-2 flex items-center justify-between">
            <Button
              variant="ghost"
              className="w-9 px-0"
              aria-label="Mois précédent"
              onClick={() => setMonth(shiftMonth(month, -1))}
            >
              <ChevronLeft />
            </Button>
            <p className="text-sm font-semibold text-ink first-letter:uppercase">
              {monthLong(`${month}-01` as Day)}
            </p>
            <Button
              variant="ghost"
              className="w-9 px-0"
              aria-label="Mois suivant"
              disabled={month >= today.slice(0, 7)}
              onClick={() => setMonth(shiftMonth(month, 1))}
            >
              <ChevronRight />
            </Button>
          </div>

          <div
            className="grid grid-cols-7 gap-1"
            role="group"
            aria-label="Jours"
          >
            {WEEK.map((w) => (
              <p
                key={w}
                className="text-center text-[11px] font-medium text-ink-muted uppercase"
              >
                {w.slice(0, 2)}
              </p>
            ))}
            {monthGrid(month).map((d, i) => {
              if (!d) return <span key={`e${i}`} />;
              const on = draft.includes(d);
              const future = d > today;
              return (
                <button
                  key={d}
                  type="button"
                  disabled={future}
                  aria-pressed={on}
                  aria-label={`${dayShort(d)}${marked.has(d) ? ", achats" : ""}`}
                  onClick={() => toggle(d)}
                  className={cn(
                    "relative flex h-10 flex-col items-center justify-center rounded-lg text-sm tabular",
                    future
                      ? "text-mist-300"
                      : on
                        ? "bg-navy-900 font-semibold text-white"
                        : "text-ink hover:bg-mist-100",
                    d === today && !on && "font-semibold text-sea-700",
                  )}
                >
                  {Number(d.slice(8))}
                  {marked.has(d) && (
                    <span
                      className={cn(
                        "absolute bottom-1 size-1 rounded-full",
                        on ? "bg-white" : "bg-sea-600",
                      )}
                      aria-hidden
                    />
                  )}
                </button>
              );
            })}
          </div>

          <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-muted">
            <span className="size-1.5 rounded-full bg-sea-600" aria-hidden />{" "}
            Jour avec des achats · touchez plusieurs jours pour les voir
            ensemble
          </p>

          <div className="mt-3 flex items-center gap-2 border-t border-border/70 pt-3">
            <Button
              variant="ghost"
              className="px-3"
              disabled={draft.length === 0}
              onClick={() => setDraft([])}
            >
              Effacer
            </Button>
            <Button
              variant="primary"
              className="ml-auto"
              onClick={() => apply(draft)}
            >
              <Check />
              {draft.length === 0
                ? "Toutes les dates"
                : draft.length === 1
                  ? "Afficher ce jour"
                  : `Afficher ${draft.length} jours`}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
