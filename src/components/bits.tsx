import { Link } from "react-router";
import { Anchor, ChevronRight, CircleAlert, Clock3, Link2, MapPin, Truck as TruckIcon } from "lucide-react";
import { bonStats, dayStats, findLot, miniStock, truckStats, truckTodo } from "@/data/logic";
import { CITIES, PORT } from "@/data/seed";
import { useNames, useStore } from "@/data/store";
import type { Bon, Day, State, Truck } from "@/data/types";
import { crates, cratesGone, dayShort, dh, qty } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge, Card, Gain, Note, StatusBadge, buttonClasses } from "./ui";

/** "30 caisses de l'achat du 28 nov., 30 caisses de l'achat du 29 nov." */
export function originText(s: State, t: Truck) {
  const byDay = new Map<string, number>();
  for (const load of t.loads) {
    const { date } = findLot(s, load.lotId).bon;
    byDay.set(date, (byDay.get(date) ?? 0) + load.crates);
  }
  return [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([date, n]) => `${crates(n)} de l'achat du ${dayShort(date)}`).join(", ");
}

/** The truck carries fish that was not bought on its departure day. */
export const hasOtherDay = (s: State, t: Truck) => t.loads.some((l) => findLot(s, l.lotId).bon.date !== t.date);

/** Where the fish of a bon went: one line per truck. */
export function bonDepartures(s: State, bon: Bon) {
  const map = new Map<string, { truck: Truck; crates: number }>();
  for (const { truck, load } of bonStats(s, bon).shares) {
    const x = map.get(truck.id) ?? { truck, crates: 0 };
    x.crates += load.crates;
    map.set(truck.id, x);
  }
  return [...map.values()].sort((a, b) => a.truck.date.localeCompare(b.truck.date));
}

/**
 * "Charger un camion" for a date. Only active when the mini stock has fish for that date
 * (bought up to that day and not sent yet); otherwise greyed out with "Rien à charger".
 */
export function LoadTruckButton({ day, label = "Charger un camion", variant = "primary", size = "md", className }: {
  day: Day;
  label?: string;
  variant?: Parameters<typeof buttonClasses>[0];
  size?: Parameters<typeof buttonClasses>[1];
  className?: string;
}) {
  const { state } = useStore();
  const left = miniStock(state, day).reduce((a, x) => a + x.cratesLeft, 0);
  if (left === 0)
    return (
      <span
        aria-disabled="true"
        title="Tout le poisson acheté jusqu'à cette date est déjà parti."
        className={cn(buttonClasses("secondary", size, className), "cursor-not-allowed border-dashed text-ink-muted opacity-70")}
      >
        <TruckIcon aria-hidden />
        Rien à charger
      </span>
    );
  return (
    <Link to={`/camions/nouveau?d=${day}`} className={buttonClasses(variant, size, className)} title={`${crates(left)} dans le mini-stock`}>
      <TruckIcon aria-hidden />
      {label}
    </Link>
  );
}

/** Everything still to enter for a date, each with a link to where it is entered. */
export function dayTodo(s: State, names: ReturnType<typeof useNames>, day: Day, today: Day) {
  const st = dayStats(s, day);
  return [
    ...st.bons
      .filter((b) => b.st.cratesLeft > 0)
      .map((b) => ({ key: b.bon.id, to: `/camions/nouveau?d=${today}`, text: `${b.bon.number} : ${crates(b.st.cratesLeft)} à charger dans un camion` })),
    ...[...st.departures, ...st.later].flatMap((t) =>
      truckTodo(s, t).map((x) => ({ key: t.id + x, to: `/camions/${t.id}`, text: `${names.seller(t.sellerId)} (${t.city}) : ${x}` })),
    ),
  ];
}

export function TodoList({ items }: { items: ReturnType<typeof dayTodo> }) {
  if (items.length === 0) return <Note tone="success">Tout est saisi pour cette date.</Note>;
  return (
    <ul className="space-y-2">
      {items.map((x) => (
        <li key={x.key}>
          <Link
            to={x.to}
            className="flex min-h-11 items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950 hover:bg-amber-100"
          >
            <CircleAlert className="size-4 shrink-0 text-amber-700" aria-hidden />
            <span className="flex-1">{x.text}</span>
            <ChevronRight className="size-4 shrink-0" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function LinkComment({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-xs text-navy-700">
      <Link2 className="mt-px size-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

export function TruckRow({ truck }: { truck: Truck }) {
  const { state } = useStore();
  const names = useNames();
  const st = truckStats(state, truck);
  const todo = truckTodo(state, truck);
  return (
    <Link to={`/camions/${truck.id}`} className="group block">
      <Card className="p-3.5 transition-shadow group-hover:shadow-lift sm:p-4">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-navy-900 text-white">
            <TruckIcon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-ink">
              {names.seller(truck.sellerId)} → {truck.city}
            </p>
            <p className="text-xs text-ink-muted">
              {truck.number} · parti le {dayShort(truck.date)} · {crates(st.crates)}
            </p>
          </div>
          <ChevronRight className="size-4 shrink-0 text-mist-400" aria-hidden />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-ink-soft">
            Ventes <span className="font-semibold text-ink tabular">{st.moneyDone ? dh(st.revenue) : "à saisir"}</span>
          </span>
          <span className="text-sm text-ink-soft">
            Gain <Gain value={st.gain} />
          </span>
        </div>
        {todo.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {todo.map((x) => (
              <Badge key={x} tone="warning">
                <Clock3 aria-hidden />
                {x}
              </Badge>
            ))}
          </div>
        )}
        {hasOtherDay(state, truck) && (
          <div className="mt-2">
            <LinkComment>{originText(state, truck)}</LinkComment>
          </div>
        )}
      </Card>
    </Link>
  );
}

/** The one thing a purchase still waits for, in words (null when it is finished). */
export function bonNext(st: ReturnType<typeof bonStats>) {
  if (st.cratesLeft > 0) return `${crates(st.cratesLeft)} à envoyer dans un camion`;
  if (!st.moneyDone) return "argent des ventes à saisir";
  if (!st.costsDone) return "frais des camions à saisir";
  return null;
}

export function BonRow({ bon }: { bon: Bon }) {
  const { state } = useStore();
  const names = useNames();
  const st = bonStats(state, bon);
  const later = bonDepartures(state, bon).filter((d) => d.truck.date !== bon.date);
  const next = bonNext(st);
  return (
    <Link to={`/achats/${bon.id}`} className="group block">
      <Card className="p-3.5 transition-shadow group-hover:shadow-lift sm:p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink">{names.supplier(bon.supplierId)}</p>
            <p className="text-xs text-ink-muted">
              {bon.number} · acheté le {dayShort(bon.date)}
            </p>
          </div>
          <StatusBadge done={st.complete} />
        </div>
        <p className="mt-2 line-clamp-2 text-[13px] text-ink-soft">
          {bon.lots.map((l) => `${names.product(l.productId)} ${qty(l.qty, l.form)}`).join(" · ")}
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-sm">
          <span className="text-ink-soft">
            <span className="font-semibold text-ink tabular">{dh(st.amount)}</span> · {crates(st.crates)}
          </span>
          {st.complete && (
            <span className="text-ink-soft">
              Gain <Gain value={st.gain} estimated={st.estimated} />
            </span>
          )}
        </div>
        {next && (
          <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[13px] text-amber-950">
            <CircleAlert className="size-4 shrink-0 text-amber-700" aria-hidden />
            <span>
              <b className="font-semibold">À faire :</b> {next}
            </span>
          </p>
        )}
        {later.length > 0 && (
          <div className="mt-2">
            <LinkComment>
              {later.map((d) => `${cratesGone(d.crates)} le ${dayShort(d.truck.date)} à ${d.truck.city}`).join(", ")}
            </LinkComment>
          </div>
        )}
      </Card>
    </Link>
  );
}

/** Where the trucks went. Schematic, not a live position: it shows each truck's city. */
export function RouteMap({ trucks }: { trucks: Truck[] }) {
  const { state } = useStore();
  const names = useNames();
  const at = (p: { x: number; y: number }) => ({ left: `${(p.x / 400) * 100}%`, top: `${(p.y / 300) * 100}%` });
  return (
    <div className="relative aspect-[4/3.4] w-full overflow-hidden rounded-xl bg-[#f7faf9] ring-1 ring-border/70 sm:aspect-[4/3]">
      <svg viewBox="0 0 400 300" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
        <path d="M304 0C288 34 268 72 242 92 226 106 212 108 190 112 160 126 122 148 98 176 82 194 66 204 64 220 60 240 74 252 70 270L58 300H0V0Z" fill="#e6f4f5" />
        {CITIES.map((c) => {
          const on = trucks.some((t) => t.city === c.name);
          const bend = { x: (PORT.x + c.x) / 2 - (c.y - PORT.y) * 0.12, y: (PORT.y + c.y) / 2 + (c.x - PORT.x) * 0.12 };
          return (
            <path
              key={c.name}
              d={`M${PORT.x} ${PORT.y}Q${bend.x} ${bend.y} ${c.x} ${c.y}`}
              fill="none"
              stroke={on ? "#00a199" : "#c9d2de"}
              strokeWidth={on ? 3 : 1.5}
              strokeDasharray={on ? undefined : "4 5"}
              strokeLinecap="round"
              opacity={on ? 0.6 : 1}
            />
          );
        })}
      </svg>
      <span className="absolute top-[18%] left-3 text-[11px] text-sea-800 italic">Océan Atlantique</span>
      {CITIES.map((c) => {
        const here = trucks.filter((t) => t.city === c.name);
        const todo = here.some((t) => truckTodo(state, t).length > 0);
        return (
          <div key={c.name} className="absolute flex -translate-x-1/2 -translate-y-3 flex-col items-center" style={at(c)}>
            <span className={cn("grid size-6 place-items-center rounded-full text-white ring-2 ring-white", here.length ? (todo ? "bg-amber-600" : "bg-sea-600") : "bg-mist-400")}>
              {here.length ? <TruckIcon className="size-3.5" aria-hidden /> : <MapPin className="size-3" aria-hidden />}
            </span>
            <span className="mt-0.5 rounded bg-white/90 px-1 text-[11px] font-medium whitespace-nowrap text-ink-soft">{c.name}</span>
            {here.map((t) => (
              <Link key={t.id} to={`/camions/${t.id}`} className="mt-0.5 rounded-full bg-navy-900 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-white hover:bg-navy-700">
                {names.seller(t.sellerId)}
                {todo && truckTodo(state, t).length > 0 ? " · à compléter" : ""}
              </Link>
            ))}
          </div>
        );
      })}
      <div className="absolute flex -translate-x-1/2 -translate-y-4 flex-col items-center" style={at(PORT)}>
        <span className="grid size-8 place-items-center rounded-xl bg-navy-900 text-white ring-2 ring-white">
          <Anchor className="size-4" aria-hidden />
        </span>
        <span className="mt-0.5 rounded bg-white/90 px-1 text-[11px] font-semibold whitespace-nowrap text-ink">{PORT.name}</span>
      </div>
    </div>
  );
}
