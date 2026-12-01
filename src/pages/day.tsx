import { Link, useSearchParams } from "react-router";
import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, CircleAlert, Plus, ShoppingBasket, Truck } from "lucide-react";
import { BonRow, RouteMap, TruckRow } from "@/components/bits";
import { Button, Empty, EstimatedBadge, Gain, Input, Line, Note, Section, StatusBadge, buttonClasses } from "@/components/ui";
import { dayStats, truckTodo } from "@/data/logic";
import { useNames, useStore } from "@/data/store";
import { addDays, crates, dayLong, dayShort, dh, isDay, signed } from "@/lib/format";
import { cn } from "@/lib/utils";

/** One date = its purchases, its trucks, its costs and its profit. */
export function DayPage() {
  const { state, today } = useStore();
  const names = useNames();
  const [params, setParams] = useSearchParams();
  const asked = params.get("d");
  const day = isDay(asked) ? asked : today;
  const go = (d: string) => isDay(d) && d <= today && setParams(d === today ? {} : { d });

  const st = dayStats(state, day);
  const trucks = [...st.departures, ...st.later];
  const empty = st.bons.length === 0 && trucks.length === 0;

  const todo = [
    ...st.bons
      .filter((b) => b.st.cratesLeft > 0)
      .map((b) => ({ key: b.bon.id, to: `/camions/nouveau?d=${today}`, text: `${b.bon.number} : ${crates(b.st.cratesLeft)} à charger dans un camion` })),
    ...trucks.flatMap((t) =>
      truckTodo(state, t).map((x) => ({ key: t.id + x, to: `/camions/${t.id}`, text: `${names.seller(t.sellerId)} (${t.city}) : ${x}` })),
    ),
  ];

  return (
    <div className="animate-fade-up space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight first-letter:uppercase sm:text-[28px]">{dayLong(day)}</h1>
          <p className="mt-1 text-[15px] text-ink-soft">Les achats, les camions et le gain de cette date.</p>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <Button variant="secondary" className="w-11 px-0" aria-label="Jour précédent" onClick={() => go(addDays(day, -1))}>
            <ChevronLeft />
          </Button>
          <Input type="date" aria-label="Choisir une date" value={day} max={today} onChange={(e) => go(e.target.value)} className="flex-1 sm:w-44" />
          <Button variant="secondary" className="w-11 px-0" aria-label="Jour suivant" disabled={day >= today} onClick={() => go(addDays(day, 1))}>
            <ChevronRight />
          </Button>
          {day !== today && (
            <Button variant="ghost" className="px-2.5" onClick={() => go(today)}>
              Aujourd'hui
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:flex">
        <Link to={`/achats/nouveau?d=${day}`} className={buttonClasses("accent", "lg")}>
          <Plus aria-hidden />
          Bon d'achat
        </Link>
        <Link to={`/camions/nouveau?d=${day}`} className={buttonClasses("primary", "lg")}>
          <Truck aria-hidden />
          Charger un camion
        </Link>
      </div>

      {empty ? (
        <Empty icon={CalendarDays} title="Rien à cette date" body="Aucun achat et aucun départ de camion." />
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            {st.bons.length > 0 ? (
              <Section
                title="Gain de la journée"
                subtitle="Il suit le poisson acheté ce jour, même s'il part un autre jour."
                action={<StatusBadge done={st.complete} />}
              >
                <p className="text-3xl tracking-tight">
                  <Gain value={st.gain} estimated={st.gain !== null && st.estimated} />
                </p>
                <div className="mt-3">
                  <Line label={st.complete ? "Ventes" : "Ventes saisies jusqu'ici"}>{dh(st.revenue)}</Line>
                  <Line label="Achats">{signed(-st.amount)}</Line>
                  <Line label="Résultat avant les frais" strong>
                    {st.beforeCosts === null ? "En cours" : signed(st.beforeCosts)}
                  </Line>
                  <Line label={st.complete ? "Frais des camions" : "Frais saisis jusqu'ici"}>{signed(-st.costs)}</Line>
                </div>
                {st.estimated && (
                  <Note className="mt-3">
                    <EstimatedBadge /> Un camion transporte aussi du poisson acheté un autre jour. Son argent est partagé selon
                    les quantités et ses frais selon les caisses.
                  </Note>
                )}
              </Section>
            ) : (
              <Section title="Gain de la journée">
                <Note>Aucun achat ce jour-là. Le gain de ces camions est compté au jour où leur poisson a été acheté.</Note>
              </Section>
            )}

            <div className="space-y-5">
              <Section title="Ce qui manque">
                {todo.length === 0 ? (
                  <Note tone="success">Tout est saisi pour cette date.</Note>
                ) : (
                  <ul className="space-y-2">
                    {todo.map((x) => (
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
                )}
              </Section>

              {st.bons.length > 0 && (
                <Section title="Contrôle des caisses" subtitle="Achetées = envoyées + encore en stock">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    {[
                      { label: "Achetées", value: st.crates },
                      { label: "Envoyées", value: st.crates - st.cratesLeft },
                      { label: "En stock", value: st.cratesLeft, warn: st.cratesLeft > 0 },
                    ].map((x) => (
                      <div key={x.label} className={cn("rounded-xl px-2 py-3", x.warn ? "bg-amber-50" : "bg-mist-50")}>
                        <p className="text-xl font-semibold text-ink tabular">{x.value}</p>
                        <p className="text-xs text-ink-soft">{x.label}</p>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 flex items-center gap-1.5 text-[13px] text-ink-soft">
                    {st.cratesLeft === 0 ? (
                      <>
                        <CheckCircle2 className="size-4 text-emerald-600" aria-hidden /> Toutes les caisses sont parties.
                      </>
                    ) : (
                      <>
                        <CircleAlert className="size-4 text-amber-700" aria-hidden /> Le poisson en stock ({dh(st.stockValue)}) n'est pas une perte.
                      </>
                    )}
                  </p>
                </Section>
              )}
            </div>
          </div>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold tracking-tight">Achats du jour</h2>
            {st.bons.length === 0 ? (
              <Empty icon={ShoppingBasket} title="Aucun achat ce jour-là" />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {st.bons.map((b) => (
                  <BonRow key={b.bon.id} bon={b.bon} />
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold tracking-tight">Camions</h2>
            {trucks.length === 0 ? (
              <Empty icon={Truck} title="Aucun camion" body="Chargez un camion avec le poisson disponible." />
            ) : (
              <div className="grid items-start gap-4 lg:grid-cols-2">
                <RouteMap trucks={trucks} />
                <div className="space-y-3">
                  {st.departures.map((t) => (
                    <TruckRow key={t.id} truck={t} />
                  ))}
                  {st.later.length > 0 && (
                    <>
                      <p className="pt-1 text-[13px] font-medium text-ink-soft">
                        Partis un autre jour, avec du poisson acheté le {dayShort(day)} :
                      </p>
                      {st.later.map((t) => (
                        <TruckRow key={t.id} truck={t} />
                      ))}
                    </>
                  )}
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
