import { useState } from "react";
import { MapPin, ReceiptText, ShoppingBasket, TrendingDown, Trophy, Truck as TruckIcon, Wallet } from "lucide-react";
import { BarChart } from "@/components/charts";
import { Empty, Field, Note, PageTitle, Section, Select, Tabs, Tile } from "@/components/ui";
import { type TruckProduct, bonStats, cityGains, dayStats, productGains, supplierGains, truckStats, unitCost } from "@/data/logic";
import { CITIES } from "@/data/seed";
import { useNames, useStore } from "@/data/store";
import type { Form, State, Truck } from "@/data/types";
import { addDays, dayLong, dayShort, dh, dh0, n1, percent, perUnit, plural, qty, short, signed } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BreakEven, Insights, ProductRanking, SupplierCards } from "./analysis-extra";

const PERIODS = [
  { id: "7", label: "7 jours" },
  { id: "30", label: "30 jours" },
  { id: "all", label: "Tout" },
] as const;
type Period = (typeof PERIODS)[number]["id"];
const add = <T,>(list: T[], f: (x: T) => number) => list.reduce((a, x) => a + f(x), 0);

type Sale = TruckProduct & { truck: Truck };

/** Every product sold by a finished truck (its money and costs are entered). */
function salesOf(s: State, trucks: Truck[]): Sale[] {
  return trucks.flatMap((truck) => truckStats(s, truck).products.map((p) => ({ ...p, truck })));
}
const lostCost = (x: Sale) => (x.fishCost / x.qty) * x.lost;

export function AnalysisPage() {
  const { state, today } = useStore();
  const [period, setPeriod] = useState<Period>("30");
  const from = period === "all" ? "" : addDays(today, 1 - Number(period));

  // Purchases: counted on the day the fish was bought.
  const bought = state.bons.filter((b) => b.date >= from).map((bon) => ({ bon, st: bonStats(state, bon) }));
  const done = bought.filter((b) => b.st.complete);
  const open = bought.length - done.length;
  const total = {
    purchase: add(done, (b) => b.st.amount),
    revenue: add(done, (b) => b.st.revenue),
    costs: add(done, (b) => b.st.costs),
    gain: add(done, (b) => b.st.gain ?? 0),
    price: add(done, (b) => b.st.effects?.price ?? 0),
    lost: add(done, (b) => b.st.effects?.lost ?? 0),
  };
  const days = [...new Set(bought.map((b) => b.bon.date))]
    .sort()
    .map((day) => ({ day, st: dayStats(state, day) }))
    .filter((d) => d.st.gain !== null);

  // Cities and products: counted on the truck's departure day.
  const trucks = state.trucks.filter((t) => t.date >= from && truckStats(state, t).complete);
  const sales = salesOf(state, trucks);
  const products = productGains(state, trucks);
  const cities = cityGains(state, trucks);
  const suppliers = supplierGains(state, done.map((b) => b.bon));

  const reasons = [
    { label: "Prix de vente", hint: "différence entre le prix réel et le prix d'achat du poisson vendu", value: total.price, icon: Wallet },
    { label: "Poisson jeté", hint: "au prix d'achat, déjà payé", value: total.lost, icon: TrendingDown },
    { label: "Frais des camions", hint: "gasoil, location, glace…", value: -total.costs, icon: ReceiptText },
  ];
  const biggest = Math.max(1, ...reasons.map((r) => Math.abs(r.value)));

  return (
    <div className="animate-fade-up space-y-5">
      <PageTitle
        title="Analyse"
        subtitle="Où vous gagnez, où vous perdez, et pourquoi."
        action={<Tabs label="Période" value={period} onChange={setPeriod} options={[...PERIODS]} />}
      />
      {open > 0 && (
        <Note>
          {plural(open, "achat")} en cours : {open > 1 ? "ils ne sont" : "il n'est"} pas compté{open > 1 ? "s" : ""} dans les totaux tant qu'il manque
          une information.
        </Note>
      )}

      {done.length === 0 ? (
        <Empty icon={ShoppingBasket} title="Aucun achat terminé dans cette période" body="Choisissez une période plus longue." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile color="var(--color-cost)" label="Achats" value={dh0(total.purchase)} sub={plural(done.length, "achat terminé", "achats terminés")} />
            <Tile color="var(--color-sales)" label="Ventes" value={dh0(total.revenue)} />
            <Tile color="var(--color-cost)" label="Frais" value={dh0(total.costs)} />
            <Tile
              icon={Trophy}
              label="Gain"
              value={<span className={total.gain < 0 ? "text-rose-700" : "text-emerald-700"}>{signed(Math.round(total.gain))}</span>}
              sub={total.revenue > 0 ? `${percent(total.gain / total.revenue)} des ventes` : undefined}
            />
          </div>

          <Insights products={products} cities={cities} suppliers={suppliers} trucks={trucks} />

          <Section title="Pourquoi ce gain ?" subtitle="Les trois raisons additionnées donnent le gain.">
            <ul className="space-y-4">
              {reasons.map((r) => (
                <li key={r.label}>
                  <div className="flex items-start justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-start gap-2">
                      <r.icon className="mt-0.5 size-4 shrink-0 text-ink-soft" aria-hidden />
                      <span>
                        <b className="font-semibold text-ink">{r.label}</b>
                        <span className="block text-xs text-ink-muted">{r.hint}</span>
                      </span>
                    </span>
                    <span className={cn("shrink-0 font-semibold tabular", r.value < 0 ? "text-rose-700" : "text-emerald-700")}>{signed(Math.round(r.value))}</span>
                  </div>
                  <div className="mt-1.5 grid grid-cols-2 gap-0.5" aria-hidden>
                    <div className="flex h-3 justify-end rounded-l bg-mist-100">
                      {r.value < 0 && <div className="rounded-l bg-loss" style={{ width: `${(-r.value / biggest) * 100}%` }} />}
                    </div>
                    <div className="flex h-3 rounded-r bg-mist-100">
                      {r.value > 0 && <div className="rounded-r bg-sales" style={{ width: `${(r.value / biggest) * 100}%` }} />}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </Section>

          {days.length > 0 && (
            <Section title="Gain par jour d'achat" subtitle="Seulement les jours terminés. Touchez une barre pour le détail.">
              <BarChart
                rows={days.map((d) => ({ label: dayShort(d.day), full: dayLong(d.day), gain: d.st.gain ?? 0 }))}
                series={[{ key: "gain", name: "Gain", color: "#122039" }]}
                format={dh}
                axis={short}
                height={210}
              />
            </Section>
          )}

          <SupplierCards suppliers={suppliers} />
        </>
      )}

      {sales.length === 0 ? (
        <Empty icon={TruckIcon} title="Aucun camion terminé dans cette période" />
      ) : (
        <>
          <TruckResults trucks={trucks} />
          <CityCards sales={sales} trucks={trucks} cities={cities} />
          <ProductRanking products={products} />
          <ProductGrid sales={sales} />
          <PriceDetail sales={sales} />
        </>
      )}
    </div>
  );
}

function CityCards({ sales, trucks, cities: eco }: { sales: Sale[]; trucks: Truck[]; cities: ReturnType<typeof cityGains> }) {
  const { state } = useStore();
  const names = useNames();
  const cities = CITIES.flatMap(({ name }) => {
    const mine = sales.filter((x) => x.truck.city === name);
    const trips = trucks.filter((t) => t.city === name);
    if (!trips.length) return [];
    const byProduct = [...new Set(mine.map((x) => x.productId))]
      .map((id) => ({ id, value: add(mine.filter((x) => x.productId === id), (x) => (x.total ?? 0) - x.fishCost) }))
      .sort((a, b) => b.value - a.value);
    return [{
      name,
      trips: trips.length,
      gain: add(trips, (t) => truckStats(state, t).gain ?? 0),
      lost: add(mine, lostCost),
      rate: add(mine, lostCost) / add(mine, (x) => x.fishCost),
      best: byProduct[0]!,
    }];
  }).sort((a, b) => b.gain - a.gain);

  return (
    <Section title="Par ville" subtitle="Gain des camions terminés, après les frais, par date de départ">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cities.map((c) => (
          <div key={c.name} className="rounded-xl border border-border p-3.5">
            <p className="flex items-center gap-1.5 font-semibold text-ink">
              <MapPin className="size-4 text-sea-700" aria-hidden />
              {c.name}
              <span className="ml-auto text-xs font-normal text-ink-muted">{plural(c.trips, "camion")}</span>
            </p>
            <p className={cn("mt-1.5 text-xl font-semibold tabular", c.gain < 0 ? "text-rose-700" : "text-ink")}>{signed(Math.round(c.gain))}</p>
            <div className="mt-2 space-y-1 text-[13px] text-ink-soft">
              <p>
                Poisson jeté : <b className="font-semibold text-ink tabular">{dh0(c.lost)}</b> ({percent(c.rate)} du coût)
              </p>
              <p>
                Meilleur produit : <b className="font-semibold text-ink">{names.product(c.best.id)}</b>
              </p>
            </div>
            {eco.find((e) => e.city === c.name) && <BreakEven c={eco.find((e) => e.city === c.name)!} />}
          </div>
        ))}
      </div>
    </Section>
  );
}

function TruckResults({ trucks }: { trucks: Truck[] }) {
  const { state } = useStore();
  const names = useNames();
  const sellers = [...new Set(trucks.map((t) => t.sellerId))]
    .map((id) => {
      const mine = trucks.filter((t) => t.sellerId === id);
      return { id, trips: mine.length, gain: add(mine, (t) => truckStats(state, t).gain ?? 0) };
    })
    .sort((a, b) => b.gain - a.gain);
  return (
    <Section title="Par camion" subtitle="Gain des camions terminés de chaque chauffeur-vendeur, par date de départ">
      <ul className="grid gap-2 sm:grid-cols-2">
        {sellers.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 rounded-xl bg-mist-50 px-3.5 py-3 text-sm">
            <span>
              <b className="font-semibold text-ink">{names.seller(s.id)}</b>
              <span className="block text-xs text-ink-muted">
                {plural(s.trips, "voyage")} · {signed(Math.round(s.gain / s.trips))} en moyenne
              </span>
            </span>
            <span className={cn("font-semibold tabular", s.gain < 0 ? "text-rose-700" : "text-ink")}>{signed(Math.round(s.gain))}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

type Metric = "result" | "lost";
const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => `rgb(${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i]! - v) * t)).join(" ")})`;

function ProductGrid({ sales }: { sales: Sale[] }) {
  const names = useNames();
  const [metric, setMetric] = useState<Metric>("lost");
  const products = [...new Set(sales.map((x) => x.productId))].sort((a, b) => names.product(a).localeCompare(names.product(b), "fr"));
  const cities = CITIES.map((c) => c.name).filter((c) => sales.some((x) => x.truck.city === c));
  const cell = (productId: string, city: string) => {
    const mine = sales.filter((x) => x.productId === productId && x.truck.city === city);
    if (!mine.length) return null;
    return metric === "lost" ? add(mine, (x) => x.lost) / add(mine, (x) => x.qty) : add(mine, (x) => (x.total ?? 0) - x.fishCost);
  };
  const values = products.flatMap((p) => cities.map((c) => cell(p, c) ?? 0));
  const max = Math.max(...values, 0) || 1;
  const min = Math.min(...values, 0);

  const style = (v: number) => {
    // Losses: light → dark orange. Result: red below zero, teal above.
    const t = v >= 0 ? v / max : v / min;
    const background = metric === "lost" ? mix("#fff3eb", "#a53c14", t) : v >= 0 ? mix("#eef6f5", "#046b67", t) : mix("#fdf0f2", "#9f1239", t);
    return { background, color: t > 0.6 ? "#fff" : "var(--color-ink)" };
  };

  return (
    <Section
      title="Produits par ville"
      subtitle={metric === "lost" ? "Part du poisson jeté : plus c'est foncé, plus on en jette" : "Ventes − achat du poisson, avant les frais"}
      action={
        <Tabs
          label="Chiffre affiché"
          value={metric}
          onChange={setMetric}
          options={[
            { id: "lost", label: "Pertes" },
            { id: "result", label: "Résultat" },
          ]}
        />
      }
    >
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Produits par ville">
        <table className="w-full min-w-[600px] table-fixed border-separate border-spacing-[3px] text-[13px]">
          <thead>
            <tr>
              <th scope="col" className="w-24 text-left text-xs font-medium text-ink-muted">
                Produit
              </th>
              {cities.map((c) => (
                <th scope="col" key={c} className="pb-1 text-xs font-semibold text-ink">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p}>
                <th scope="row" className="pr-2 text-left font-medium text-ink-soft">
                  {names.product(p)}
                </th>
                {cities.map((c) => {
                  const v = cell(p, c);
                  return v === null ? (
                    <td key={c} className="h-11 rounded-[4px] bg-mist-50 text-center text-mist-500">
                      —
                    </td>
                  ) : (
                    <td key={c} className="h-11 rounded-[4px] text-center font-semibold tabular" style={style(v)}>
                      {metric === "lost" ? percent(v) : short(v)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

/** One product: how much was sent and really sold, and its real price, city by city. */
function PriceDetail({ sales }: { sales: Sale[] }) {
  const names = useNames();
  const products = [...new Set(sales.map((x) => x.productId))].sort((a, b) => names.product(a).localeCompare(names.product(b), "fr"));
  const [picked, setPicked] = useState("");
  const productId = products.includes(picked) ? picked : (products.find((p) => p === "merlanp") ?? products[0]!);
  const mine = sales.filter((x) => x.productId === productId);
  const form: Form = mine[0]!.form;
  const cities = CITIES.map((c) => c.name).filter((c) => mine.some((x) => x.truck.city === c));
  const [pickedCity, setPickedCity] = useState("");
  const city = cities.includes(pickedCity) ? pickedCity : cities[0]!;

  const trend = mine
    .filter((x) => x.truck.city === city && x.real !== null)
    .sort((a, b) => a.truck.date.localeCompare(b.truck.date))
    .slice(-12);

  return (
    <Section title="Prix et quantités d'un produit" subtitle="Pour décider combien envoyer dans chaque ville">
      <Field label="Produit" className="sm:max-w-xs">
        <Select value={productId} onChange={(e) => setPicked(e.target.value)}>
          {products.map((p) => (
            <option key={p} value={p}>
              {names.product(p)}
            </option>
          ))}
        </Select>
      </Field>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cities.map((c) => {
          const list = mine.filter((x) => x.truck.city === c);
          const sent = add(list, (x) => x.qty);
          const lost = add(list, (x) => x.lost);
          const money = add(list, (x) => x.total ?? 0);
          const cost = add(list, (x) => add(x.sources, (s) => s.load.qty * unitCost(s.lot))) / sent;
          const sold = sent - lost;
          const real = sold > 0 ? money / sold : null;
          const high = lost / sent >= 0.1;
          return (
            <div key={c} className={cn("rounded-xl border p-3.5 text-[13px]", high ? "border-orange-300 bg-orange-50/60" : "border-border")}>
              <p className="flex items-center justify-between gap-2 font-semibold text-ink">
                {c}
                <span className="text-xs font-normal text-ink-muted">{plural(list.length, "voyage")}</span>
              </p>
              <dl className="mt-2 space-y-1 text-ink-soft">
                {[
                  ["Envoyé par voyage", qty(sent / list.length, form)],
                  ["Vraiment vendu", qty(sold / list.length, form)],
                  ["Perdu", `${qty(lost / list.length, form)} (${percent(lost / sent)})`],
                  ["Coût d'achat", perUnit(cost, form)],
                  ["Prix moyen (÷ envoyé)", perUnit(money / sent, form)],
                  ["Prix réel (÷ vendu)", real === null ? "—" : perUnit(real, form)],
                ].map(([label, value], i) => (
                  <div key={label} className="flex justify-between gap-3">
                    <dt>{label}</dt>
                    <dd className={cn("text-right tabular", i === 5 ? "font-bold text-ink" : "font-medium text-ink")}>{value}</dd>
                  </div>
                ))}
              </dl>
              {high && (
                <p className="mt-2.5 flex items-start gap-1.5 border-t border-orange-200 pt-2 font-medium text-orange-900">
                  <TrendingDown className="mt-0.5 size-4 shrink-0" aria-hidden />
                  Beaucoup de pertes : {n1(sold / list.length)} vendus en moyenne sur {n1(sent / list.length)} envoyés.
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-6 border-t border-border pt-4">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <h3 className="text-sm font-semibold text-ink">Évolution du prix réel</h3>
          <Field label="Ville" className="w-full sm:w-52">
            <Select value={city} onChange={(e) => setPickedCity(e.target.value)}>
              {cities.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
        </div>
        {trend.length === 0 ? (
          <Empty icon={Wallet} title="Pas encore de prix réel" />
        ) : (
          <BarChart
            rows={trend.map((x) => ({ label: dayShort(x.truck.date), full: `Départ du ${dayShort(x.truck.date)}`, real: x.real ?? 0 }))}
            series={[{ key: "real", name: "Prix réel", color: "var(--color-sales)" }]}
            format={(v) => perUnit(v, form)}
            axis={short}
            height={180}
          />
        )}
      </div>
    </Section>
  );
}
