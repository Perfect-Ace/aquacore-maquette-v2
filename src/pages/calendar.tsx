import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Plus,
  ShoppingBasket,
  Truck,
} from "lucide-react";
import { LoadTruckButton, TodoList, dayTodo } from "@/components/bits";
import { QuickActions } from "@/components/quick";
import {
  Badge,
  Button,
  Gain,
  Note,
  Section,
  StatusBadge,
  buttonClasses,
} from "@/components/ui";
import { dayStats } from "@/data/logic";
import { useNames, useStore } from "@/data/store";
import type { Day } from "@/data/types";
import { crates, dayLong, isDay, monthLong, plural, signedWhole } from "@/lib/format";
import { WEEK, monthGrid, shiftMonth } from "@/lib/month";
import { cn } from "@/lib/utils";

/** Start screen: the month at a glance, then one date's summary and what is missing. */
export function CalendarPage() {
  const { state, today } = useStore();
  const names = useNames();
  const [params, setParams] = useSearchParams();
  const asked = params.get("d");
  const day = isDay(asked) && asked <= today ? asked : today;
  const [month, setMonth] = useState(day.slice(0, 7));
  const details = useRef<HTMLDivElement>(null);
  const pick = (d: Day) =>
    setParams(d === today ? {} : { d }, { replace: true });
  /** On a phone the details are under the calendar: bring them into view. */
  const open = (d: Day) => {
    pick(d);
    if (window.matchMedia("(max-width: 1023px)").matches)
      setTimeout(
        () =>
          details.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          }),
        50,
      );
  };

  const info = (d: Day) => {
    const st = dayStats(state, d);
    const todo = dayTodo(state, names, d, today);
    const busy = st.bons.length > 0 || st.departures.length > 0;
    return { st, todo, busy };
  };

  const sel = info(day);
  const trucks = [...sel.st.departures, ...sel.st.later];

  return (
    <div className="animate-fade-up space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">
          Calendrier
        </h1>
        <p className="mt-1 text-[15px] text-ink-soft">
          Choisissez une date pour voir ce qui s'est passé et ce qui manque.
        </p>
      </div>

      <QuickActions />

      <div className="grid items-start gap-5 lg:grid-cols-[1.25fr_1fr]">
        <Section
          title={
            <span className="first-letter:uppercase">
              {monthLong(`${month}-01` as Day)}
            </span>
          }
          action={
            <div className="flex items-center gap-1.5">
              <Button
                variant="secondary"
                className="w-10 px-0"
                aria-label="Mois précédent"
                onClick={() => setMonth(shiftMonth(month, -1))}
              >
                <ChevronLeft />
              </Button>
              {(month !== today.slice(0, 7) || day !== today) && (
                <Button
                  variant="ghost"
                  className="px-2.5"
                  onClick={() => {
                    setMonth(today.slice(0, 7));
                    pick(today);
                  }}
                >
                  Aujourd'hui
                </Button>
              )}
              <Button
                variant="secondary"
                className="w-10 px-0"
                aria-label="Mois suivant"
                disabled={month >= today.slice(0, 7)}
                onClick={() => setMonth(shiftMonth(month, 1))}
              >
                <ChevronRight />
              </Button>
            </div>
          }
        >
          <div
            className="grid grid-cols-7 gap-1 sm:gap-1.5"
            role="group"
            aria-label="Jours du mois"
          >
            {WEEK.map((w) => (
              <p
                key={w}
                className="pb-1 text-center text-[11px] font-medium text-ink-muted uppercase"
              >
                {w}
              </p>
            ))}
            {monthGrid(month).map((d, i) => {
              if (!d) return <span key={`empty-${i}`} />;
              const future = d > today;
              const { st, todo, busy } = future
                ? { st: null, todo: [], busy: false }
                : info(d);
              const missing = todo.length > 0;
              const label = [
                dayLong(d),
                future
                  ? "à venir"
                  : !busy
                    ? "rien à cette date"
                    : missing
                      ? `${plural(todo.length, "chose")} à compléter`
                      : "tout est saisi",
              ].join(", ");
              return (
                <button
                  key={d}
                  type="button"
                  disabled={future}
                  aria-pressed={d === day}
                  aria-label={label}
                  onClick={() => open(d)}
                  className={cn(
                    "relative flex min-h-14 flex-col items-center justify-start gap-0.5 rounded-xl px-0.5 pt-1.5 pb-1 text-sm transition-colors sm:min-h-[72px]",
                    future
                      ? "cursor-default text-mist-300"
                      : "hover:bg-mist-50",
                    busy && !missing && "bg-emerald-50/60",
                    missing && "bg-amber-50",
                    d === day && "bg-navy-900 text-white hover:bg-navy-900",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-6 place-items-center rounded-full font-semibold tabular",
                      d === today && d !== day && "ring-2 ring-sea-600",
                    )}
                  >
                    {Number(d.slice(8))}
                  </span>
                  {busy &&
                    (missing ? (
                      <span
                        className={cn(
                          "flex items-center gap-0.5 text-[11px] font-semibold",
                          d === day ? "text-amber-200" : "text-amber-800",
                        )}
                      >
                        <CircleAlert className="size-3.5" aria-hidden />
                        {todo.length}
                      </span>
                    ) : (
                      <CheckCircle2
                        className={cn(
                          "size-3.5",
                          d === day ? "text-emerald-300" : "text-emerald-700",
                        )}
                        aria-hidden
                      />
                    ))}
                  {st?.gain != null && (
                    <span
                      className={cn(
                        "text-[10px] leading-tight font-semibold tracking-tight tabular sm:text-[11px]",
                        d === day
                          ? "text-white/80"
                          : st.gain < 0
                            ? "text-rose-700"
                            : "text-emerald-700",
                      )}
                    >
                      {signedWhole(st.gain)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-border/70 pt-3 text-xs text-ink-soft">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5 text-emerald-700" aria-hidden />{" "}
              Tout est saisi
            </span>
            <span className="flex items-center gap-1.5">
              <CircleAlert className="size-3.5 text-amber-700" aria-hidden />{" "}
              Choses à compléter
            </span>
            <span className="flex items-center gap-1.5">
              <span
                className="size-3.5 rounded-full ring-2 ring-sea-600"
                aria-hidden
              />{" "}
              Aujourd'hui
            </span>
            <span className="flex items-center gap-1.5">
              <b className="font-semibold text-emerald-700 tabular">+2 790</b> Gain du jour en DH
            </span>
          </div>
        </Section>

        <div ref={details} className="scroll-mt-20">
          <Section
            title={
              <span className="first-letter:uppercase">{dayLong(day)}</span>
            }
            action={
              sel.st.bons.length > 0 ? (
                <StatusBadge done={sel.st.complete} />
              ) : undefined
            }
          >
            {!sel.busy && sel.st.later.length === 0 ? (
              <Note>
                Rien à cette date : aucun achat et aucun départ de camion.
              </Note>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[
                    {
                      icon: ShoppingBasket,
                      label: "Achats",
                      value: sel.st.bons.length,
                    },
                    { icon: Truck, label: "Camions", value: trucks.length },
                    {
                      icon: CalendarDays,
                      label: "Caisses achetées",
                      value: sel.st.crates,
                    },
                  ].map((x) => (
                    <div
                      key={x.label}
                      className="rounded-xl bg-mist-50 px-2 py-2.5"
                    >
                      <p className="text-xl font-semibold text-ink tabular">
                        {x.value}
                      </p>
                      <p className="text-xs text-ink-soft">{x.label}</p>
                    </div>
                  ))}
                </div>
                {sel.st.bons.length > 0 && (
                  <p className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-soft">
                    Gain de la journée
                    <Gain
                      value={sel.st.gain}
                      estimated={sel.st.gain !== null && sel.st.estimated}
                      className="text-lg"
                    />
                  </p>
                )}
                {sel.st.cratesLeft > 0 && (
                  <Badge tone="accent">
                    <ShoppingBasket aria-hidden />
                    {crates(sel.st.cratesLeft)} encore en stock
                  </Badge>
                )}
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-ink">
                    Ce qui manque
                  </h3>
                  <TodoList items={sel.todo} />
                </div>
              </div>
            )}
            <div className="mt-4 grid gap-2 border-t border-border/70 pt-4">
              <Link
                to={`/jour${day === today ? "" : `?d=${day}`}`}
                className={buttonClasses("primary", "lg")}
              >
                Voir la journée
                <ArrowRight aria-hidden />
              </Link>
              <div className="grid grid-cols-2 gap-2">
                <Link
                  to={`/achats/nouveau?d=${day}`}
                  className={buttonClasses("secondary")}
                >
                  <Plus aria-hidden />
                  Bon d'achat
                </Link>
                <LoadTruckButton day={day} label="Camion" variant="secondary" />
              </div>
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
