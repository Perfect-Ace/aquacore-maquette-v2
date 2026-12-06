import { useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { Check, ClipboardList, Package, PackageOpen, Pencil, Plus, ReceiptText, RotateCcw, Trash2, Truck as TruckIcon } from "lucide-react";
import { LinkComment, LoadTruckButton, TruckRow, hasOtherDay, originText } from "@/components/bits";
import { OrdersSection } from "@/components/orders";
import {
  Badge, Button, ConfirmButton, Empty, Errors, Field, FormBadge, Gain, Input, Line, Note, NumInput, PageTitle, Section, Select,
  StatusBadge, Tabs, buttonClasses,
} from "@/components/ui";
import {
  type Available, deleteTruck, isLocked, miniStock, r2, r3, saveCosts, saveReturn, saveTruck, suggestCrates, suggestLoads,
  openTrip, orderLoads, orderTotal, truckEditable, truckStats, truckTodo,
} from "@/data/logic";
import { CITIES } from "@/data/seed";
import { useNames, useStore } from "@/data/store";
import type { Truck } from "@/data/types";
import { crates, dayLong, dayShort, dh, isDay, n1, parse, parse0, perUnit, qty, signed, toText } from "@/lib/format";
import { cn } from "@/lib/utils";

export function TrucksPage() {
  const { state, today } = useStore();
  const [tab, setTab] = useState<"todo" | "all">("todo");
  const [limit, setLimit] = useState(12);
  const all = [...state.trucks].sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));
  const todo = all.filter((t) => truckTodo(state, t).length > 0);
  const list = tab === "todo" ? todo : all;
  return (
    <div className="animate-fade-up space-y-5">
      <PageTitle
        title="Camions"
        subtitle="Un camion va dans une seule ville. Chaque camion est une vente."
        action={<LoadTruckButton day={today} />}
      />
      <Tabs
        label="Filtrer les camions"
        value={tab}
        onChange={setTab}
        options={[
          { id: "todo", label: `À compléter (${todo.length})` },
          { id: "all", label: "Tous" },
        ]}
      />
      {list.length === 0 && <Empty icon={TruckIcon} title={tab === "todo" ? "Tous les camions sont complets" : "Aucun camion"} />}
      <div className="grid gap-3 md:grid-cols-2">
        {list.slice(0, limit).map((t) => (
          <TruckRow key={t.id} truck={t} />
        ))}
      </div>
      {list.length > limit && (
        <Button variant="secondary" className="w-full" onClick={() => setLimit(limit + 12)}>
          Voir plus ({list.length - limit})
        </Button>
      )}
    </div>
  );
}

/* ───────────── Loading from the mini stock ───────────── */

export function TruckFormPage() {
  const { id } = useParams();
  const { state } = useStore();
  const truck = id ? state.trucks.find((t) => t.id === id) : undefined;
  if (id && !truck) return <Navigate to="/camions" replace />;
  if (truck && !truckEditable(state, truck)) return <Navigate to={`/camions/${truck.id}`} replace />;
  return <TruckForm key={id ?? "new"} truck={truck} />;
}

type Pick = { qty: string; crates: string };

function TruckForm({ truck }: { truck?: Truck }) {
  const { state, today, run } = useStore();
  const names = useNames();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const asked = params.get("d");
  const [date, setDate] = useState(truck?.date ?? (isDay(asked) && asked <= today ? asked : today));
  const [sellerId, setSeller] = useState(truck?.sellerId ?? "");
  const [city, setCity] = useState(truck?.city ?? "");
  const trip = sellerId ? openTrip(state, sellerId, truck?.id) : null;
  const [errors, setErrors] = useState<string[]>([]);
  /** Customer orders sent with this truck (ticked). Their fish is loaded automatically. */
  const waiting = state.orders.filter((o) => o.truckId === null || (truck && o.truckId === truck.id));
  const [orderIds, setOrderIds] = useState<string[]>(() => state.orders.filter((o) => truck && o.truckId === truck.id).map((o) => o.id));
  const stock = useMemo(() => (isDay(date) ? miniStock(state, date, truck?.id) : []), [state, date, truck?.id]);
  const forOrders = useMemo(
    () => orderLoads(stock, orderIds.map((oid) => state.orders.find((o) => o.id === oid)!).filter(Boolean)),
    [stock, orderIds, state.orders],
  );
  /** What is taken from each purchase on top of the orders (lot id → typed values). */
  const [picks, setPicks] = useState<Record<string, Pick>>(() => {
    // Editing: what was loaded, minus what the orders take.
    const first = orderLoads(stock, state.orders.filter((o) => truck && o.truckId === truck.id)).taken;
    return Object.fromEntries(
      (truck?.loads ?? []).flatMap((l) => {
        const t = first.get(l.lotId);
        const q = r3(l.qty - (t?.qty ?? 0));
        return q > 0 ? [[l.lotId, { qty: toText(q), crates: toText(l.crates - (t?.crates ?? 0)) }]] : [];
      }),
    );
  });
  /** Text typed in a product's total box (kept as typed). */
  const [totals, setTotals] = useState<Record<string, string>>({});
  /** Fish kept for orders not ticked here. */
  const others = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of waiting.filter((x) => !orderIds.includes(x.id)))
      for (const l of o.lines) map.set(l.productId, r3((map.get(l.productId) ?? 0) + l.qty));
    return map;
  }, [waiting, orderIds]);

  // The mini stock shows what is left once the ticked orders are loaded.
  const groups = useMemo(() => {
    const map = new Map<string, Available[]>();
    for (const a of stock) {
      const t = forOrders.taken.get(a.lot.id);
      const free = { ...a, left: r3(a.left - (t?.qty ?? 0)), cratesLeft: a.cratesLeft - (t?.crates ?? 0) };
      if (free.left > 0) map.set(a.lot.productId, [...(map.get(a.lot.productId) ?? []), free]);
    }
    return [...map].sort(([a], [b]) => names.product(a).localeCompare(names.product(b), "fr"));
  }, [stock, forOrders, names]);
  const toggle = (oid: string) => {
    setTotals({});
    setOrderIds((ids) => (ids.includes(oid) ? ids.filter((x) => x !== oid) : [...ids, oid]));
  };

  const take = (a: Available) => {
    const p = picks[a.lot.id];
    const q = parse0(p?.qty ?? "");
    return { qty: q, crates: a.lot.form === "crate" ? q : parse0(p?.crates ?? "") };
  };
  const totalOf = (list: Available[]) => r3(list.reduce((x, a) => x + (take(a).qty || 0), 0));

  /** Typing a total fills the purchases, oldest fish first. */
  const setTotal = (productId: string, list: Available[], text: string) => {
    const wanted = parse0(text);
    setTotals((t) => ({ ...t, [productId]: text }));
    setPicks((old) => {
      const next = { ...old };
      for (const a of list) delete next[a.lot.id];
      for (const l of wanted > 0 ? suggestLoads(list, wanted) : []) next[l.lotId] = { qty: toText(l.qty), crates: toText(l.crates) };
      return next;
    });
  };

  /** Changing one purchase by hand updates the total. */
  const setPick = (productId: string, a: Available, patch: Partial<Pick>) => {
    setTotals((t) => {
      const { [productId]: _typed, ...rest } = t;
      return rest;
    });
    setPicks((old) => {
      const next = { qty: "", crates: "", ...old[a.lot.id], ...patch };
      const q = parse0(next.qty);
      if (patch.qty !== undefined) next.crates = q > 0 ? toText(suggestCrates(a, Math.min(q, a.left))) : "";
      return { ...old, [a.lot.id]: next };
    });
  };

  const taken = groups.flatMap(([, list]) => list.map((a) => ({ a, ...take(a) })));
  const orderCrates = [...forOrders.taken.values()].reduce((x, l) => x + l.crates, 0);
  const loadCrates = taken.reduce((x, t) => x + (t.crates || 0), 0) + orderCrates;
  const stockCrates = stock.reduce((x, a) => x + a.cratesLeft, 0);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    // Wanting more than what's available must be said, not silently cut.
    const over = groups.flatMap(([id, list]) => {
      const wanted = parse(totals[id] ?? "");
      const left = Math.max(0, r3(list.reduce((x, a) => x + a.left, 0) - (others.get(id) ?? 0)));
      if (Number.isNaN(wanted)) return [`${names.product(id)} : quantité invalide.`];
      return wanted !== null && wanted > left ? [`${names.product(id)} : seulement ${qty(left, list[0]!.lot.form)} disponibles.`] : [];
    });
    if (over.length) return setErrors(over);
    // Ordered fish + what was picked, one line per purchase.
    const merged = new Map<string, { lotId: string; qty: number; crates: number }>();
    for (const l of forOrders.taken.values()) merged.set(l.lotId, { ...l });
    for (const t of taken.filter((x) => x.qty > 0 || Number.isNaN(x.qty))) {
      const m = merged.get(t.a.lot.id);
      merged.set(t.a.lot.id, { lotId: t.a.lot.id, qty: r3((m?.qty ?? 0) + t.qty), crates: (m?.crates ?? 0) + t.crates });
    }
    const loads = [...merged.values()];
    const res = run((s) => saveTruck(s, { id: truck?.id, date, sellerId, city, loads, orderIds }, today));
    setErrors(res.errors);
    if (res.errors.length === 0) navigate(`/camions/${res.id}`, { replace: Boolean(truck) });
  };

  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-3xl animate-fade-up space-y-5">
      <PageTitle
        title={truck ? `Modifier ${truck.number}` : "Charger un camion"}
        subtitle="Le poisson vient directement de vos achats : rien à réécrire."
        back={{ to: truck ? `/camions/${truck.id}` : `/jour?d=${date}`, label: "Retour" }}
      />

      <Section title="Camion">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Chauffeur-vendeur">
            <Select value={sellerId} onChange={(e) => setSeller(e.target.value)}>
              <option value="">Choisir…</option>
              {state.sellers.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                  {openTrip(state, v.id, truck?.id) ? " · en voyage" : ""}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Ville">
            <Select value={city} onChange={(e) => setCity(e.target.value)}>
              <option value="">Choisir…</option>
              {CITIES.map((c) => (
                <option key={c.name}>{c.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Date de départ">
            <Input
              type="date"
              value={date}
              max={today}
              onChange={(e) => {
                setDate(e.target.value);
                setTotals({});
              }}
            />
          </Field>
        </div>
        {trip && (
          <Note tone="warning" className="mt-3">
            <span>
              <b className="font-semibold">{names.seller(sellerId)} est déjà en voyage</b> : camion <span className="whitespace-nowrap">{trip.number}</span> parti
              le {dayShort(trip.date)} vers {trip.city}, retour pas encore saisi. Vous pouvez quand même charger ce camion
              (par exemple s'il prépare son prochain voyage).
            </span>
          </Note>
        )}
      </Section>

      {waiting.length > 0 && (
        <Section
          title="Commandes à envoyer"
          subtitle="Cochez les commandes de clients qui partent avec ce camion. Leur poisson est chargé tout seul."
          action={<Badge tone="accent"><ClipboardList aria-hidden />{orderIds.length} / {waiting.length} cochée{orderIds.length > 1 ? "s" : ""}</Badge>}
        >
          <ul className="space-y-2.5">
            {waiting.map((o) => {
              const on = orderIds.includes(o.id);
              const short = on && forOrders.short.has(o.id);
              const bonOf = o.bonId ? state.bons.find((b) => b.id === o.bonId) : undefined;
              return (
                <li key={o.id}>
                  <label
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3.5 transition-colors",
                      on ? (short ? "border-rose-300 bg-rose-50/50" : "border-navy-900 bg-navy-50/50") : "border-border bg-surface hover:bg-mist-50",
                    )}
                  >
                    <input type="checkbox" checked={on} onChange={() => toggle(o.id)} className="mt-1 size-5 shrink-0 accent-navy-900" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className="font-semibold text-ink">{state.customers.find((c) => c.id === o.customerId)?.name}</span>
                        <span className="font-bold text-navy-950 tabular">{dh(orderTotal(o))}</span>
                      </span>
                      <span className="block text-xs text-ink-muted">
                        {o.number}
                        {bonOf ? ` · de l'achat ${bonOf.number} (${dayShort(bonOf.date)})` : ""}
                      </span>
                      <span className="mt-1 block text-[13px] text-ink-soft">
                        {o.lines.map((l) => `${qty(l.qty, state.products.find((p) => p.id === l.productId)?.form ?? "crate")} ${names.product(l.productId)}`).join(" · ")}
                      </span>
                      {on && !short && (
                        <span className="mt-1.5 block text-xs font-medium text-navy-800">
                          Chargé pour cette commande :{" "}
                          {(forOrders.perOrder.get(o.id) ?? [])
                            .map((l) => {
                              const a = stock.find((x) => x.lot.id === l.lotId)!;
                              return `${qty(l.qty, a.lot.form)} de l'achat du ${dayShort(a.bon.date)}`;
                            })
                            .join(", ")}
                        </span>
                      )}
                      {short && (
                        <span className="mt-1.5 block text-xs font-medium text-rose-700">
                          Pas assez de poisson à cette date pour cette commande. Changez la date de départ.
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      <Section
        title="Mini-stock"
        subtitle={
          isDay(date)
            ? `Poisson acheté jusqu'au ${dayShort(date)} et pas encore envoyé${orderIds.length ? ", sans les commandes cochées" : ""}. Choisissez les caisses en plus.`
            : "Choisissez la date de départ"
        }
        action={<Badge tone="accent"><Package aria-hidden />{crates(groups.reduce((x, [, l]) => x + l.reduce((y, a) => y + a.cratesLeft, 0), 0))} disponibles</Badge>}
      >
        {groups.length === 0 ? (
          <Empty
            icon={PackageOpen}
            title={orderIds.length ? "Plus rien en dehors des commandes" : "Aucun poisson disponible à cette date"}
            body="Créez d'abord un bon d'achat, ou changez la date de départ."
            action={<Link to={`/achats/nouveau?d=${isDay(date) ? date : today}`} className={buttonClasses("accent")}>Nouveau bon d'achat</Link>}
          />
        ) : (
          <ul className="space-y-3">
            {groups.map(([productId, list]) => {
              const form = list[0]!.lot.form;
              const kept = others.get(productId) ?? 0;
              const left = Math.max(0, r3(list.reduce((x, a) => x + a.left, 0) - kept));
              const total = totalOf(list);
              const rest = r3(left - total);
              return (
                <li key={productId} className="rounded-xl border border-border bg-mist-50/50 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-ink">{names.product(productId)}</p>
                    <FormBadge form={form} />
                  </div>
                  <div className="mt-2.5 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
                    <Field label={`À charger (${qty(left, form)} disponibles)`}>
                      <NumInput
                        unit={form === "kg" ? "kg" : "caisses"}
                        value={totals[productId] ?? (total > 0 ? toText(total) : "")}
                        onChange={(v) => setTotal(productId, list, v)}
                      />
                    </Field>
                    <Button variant="secondary" onClick={() => setTotal(productId, list, toText(left))}>
                      Tout
                    </Button>
                  </div>
                  <p className={cn("mt-1.5 text-xs font-medium", rest < 0 ? "text-rose-700" : "text-ink-muted")}>
                    {rest < 0 ? `${qty(-rest, form)} de trop` : `Reste après ce camion : ${qty(rest + kept, form)}`}
                  </p>
                  {kept > 0 && (
                    <p className="mt-1 text-xs font-medium text-amber-800">
                      {qty(kept, form)} gardés pour des commandes pas cochées : ils ne peuvent pas partir sans leur commande.
                    </p>
                  )}

                  <div className="mt-3 border-t border-border pt-3">
                    <p className="mb-2 text-xs font-semibold text-ink-soft">Pris dans quel achat ? (le plus ancien d'abord, modifiable)</p>
                    <div className="space-y-2.5">
                      {list.map((a) => {
                        const p = picks[a.lot.id] ?? { qty: "", crates: "" };
                        const label = `${names.product(productId)}, achat du ${dayShort(a.bon.date)}`;
                        return (
                          <div key={a.lot.id} className="grid items-center gap-2 rounded-lg bg-surface p-2.5 ring-1 ring-border/70 sm:grid-cols-[minmax(0,1fr)_auto]">
                            <div className="min-w-0 text-[13px]">
                              <p className="font-medium text-ink">
                                Achat du {dayShort(a.bon.date)}
                                {a.bon.date < date && <span className="ml-1.5 text-xs font-normal text-amber-800">plus ancien</span>}
                              </p>
                              <p className="text-xs text-ink-muted">
                                {names.supplier(a.bon.supplierId)} · {perUnit(a.lot.price, form)} · reste {qty(a.left, form)}
                                {form === "kg" ? ` (${crates(a.cratesLeft)})` : ""}
                              </p>
                            </div>
                            <div className={cn("grid gap-2", form === "kg" ? "grid-cols-2 sm:w-64" : "sm:w-36")}>
                              <NumInput
                                aria-label={`Quantité : ${label}`}
                                unit={form === "kg" ? "kg" : "caisses"}
                                value={p.qty}
                                onChange={(v) => setPick(productId, a, { qty: v })}
                              />
                              {form === "kg" && (
                                <NumInput
                                  aria-label={`Caisses : ${label}`}
                                  unit="caisses"
                                  inputMode="numeric"
                                  value={p.crates}
                                  onChange={(v) => setPick(productId, a, { crates: v })}
                                />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Errors list={errors} />

      <div className="sticky bottom-[4.5rem] z-10 rounded-2xl border border-border bg-surface/95 p-3.5 shadow-lift backdrop-blur lg:bottom-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-6">
            {orderCrates > 0 && (
              <p className="text-xs text-ink-muted">
                Commandes
                <span className="block text-xl font-semibold text-navy-900 tabular">{crates(orderCrates)}</span>
              </p>
            )}
            <p className="text-xs text-ink-muted">
              Dans ce camion
              <span className="block text-xl font-semibold text-ink tabular">{crates(loadCrates)}</span>
            </p>
            <p className="text-xs text-ink-muted">
              Reste en stock
              <span className={cn("block text-xl font-semibold tabular", stockCrates - loadCrates === 0 ? "text-emerald-700" : "text-ink")}>
                {crates(Math.max(0, stockCrates - loadCrates))}
              </span>
            </p>
          </div>
          <Button type="submit" size="lg" className="w-full sm:w-auto">
            <Check />
            Enregistrer le camion
          </Button>
        </div>
      </div>
    </form>
  );
}

/* ───────────── One truck: load, return, costs, result ───────────── */

export function TruckPage() {
  const { id } = useParams();
  const { state, run } = useStore();
  const names = useNames();
  const navigate = useNavigate();
  const [errors, setErrors] = useState<string[]>([]);
  const truck = state.trucks.find((t) => t.id === id);
  if (!truck) return <Navigate to="/camions" replace />;
  const st = truckStats(state, truck);
  const todo = truckTodo(state, truck);

  return (
    <div className="animate-fade-up space-y-5">
      <PageTitle
        back={{ to: `/jour?d=${truck.date}`, label: `Journée du ${dayShort(truck.date)}` }}
        title={
          <span className="flex flex-wrap items-center gap-2.5">
            {names.seller(truck.sellerId)} → {truck.city}
            <StatusBadge done={todo.length === 0} />
          </span>
        }
        subtitle={`${truck.number} · parti le ${dayLong(truck.date)} · ${crates(st.crates)}`}
        action={
          truckEditable(state, truck) && (
            <div className="flex flex-wrap items-center gap-2">
              <Link to={`/camions/${truck.id}/modifier`} className={buttonClasses("secondary", "sm")}>
                <Pencil aria-hidden />
                Modifier
              </Link>
              <ConfirmButton
                label={<><Trash2 /> Supprimer</>}
                confirm="Oui, supprimer"
                onConfirm={() => {
                  const res = run((s) => deleteTruck(s, truck.id));
                  setErrors(res.errors);
                  if (res.errors.length === 0) navigate(`/jour?d=${truck.date}`, { replace: true });
                }}
              />
            </div>
          )
        }
      />
      <Errors list={errors} />
      {hasOtherDay(state, truck) && (
        <Note>
          <p>
            <b>Ce camion transporte :</b> {originText(state, truck)}
          </p>
          <p>Le résultat est compté au jour d'achat de chaque poisson.</p>
        </Note>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-5">
        <div className="min-w-0 space-y-5 lg:col-span-3">
          <OrdersSection truck={truck} />
          <ReturnForm key={`r-${truck.id}`} truck={truck} />
          <CostsForm key={`c-${truck.id}`} truck={truck} />
        </div>
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <Section title="Gain du camion">
            <Line label={st.moneyDone ? "Ventes" : "Ventes saisies jusqu'ici"}>{dh(st.revenue)}</Line>
            <Line label="Achat de ce poisson">{signed(-st.fishCost)}</Line>
            <Line label="Résultat avant les frais" strong>
              {st.beforeCosts === null ? "En cours" : signed(st.beforeCosts)}
            </Line>
            <Line label="Frais du voyage">{truck.costsDone ? signed(-st.costs) : "à saisir"}</Line>
            <Line label="Gain" strong>
              <Gain value={st.gain} />
            </Line>
          </Section>

          <Section title="Chargement" subtitle="Avec l'achat d'où vient chaque produit">
            <ul className="divide-y divide-border/70">
              {st.products.map((p) => (
                <li key={p.productId} className="py-3 first:pt-0 last:pb-0">
                  <p className="flex items-baseline justify-between gap-3 font-medium text-ink">
                    {names.product(p.productId)}
                    <span className="tabular">
                      {qty(p.qty, p.form)}
                      {p.form === "kg" && <span className="text-xs font-normal text-ink-muted"> ({crates(p.crates)})</span>}
                    </span>
                  </p>
                  <div className="mt-1 space-y-1">
                    {p.sources.map(({ bon, lot, load }) => (
                      <Link key={lot.id} to={`/achats/${bon.id}`} className="block rounded-md py-0.5 hover:underline">
                        <LinkComment>
                          {qty(load.qty, p.form)} de l'achat du {dayShort(bon.date)} ({bon.number}, {names.supplier(bon.supplierId)})
                        </LinkComment>
                      </Link>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
    </div>
  );
}

function ReturnForm({ truck }: { truck: Truck }) {
  const { state, run } = useStore();
  const names = useNames();
  const st = truckStats(state, truck);
  const locked = isLocked(state, "seller", truck.sellerId, truck.date);
  const [rows, setRows] = useState<Record<string, { price: string; lost: string }>>(() =>
    Object.fromEntries(st.products.map((p) => [p.productId, { price: toText(p.price), lost: p.lost ? toText(p.lost) : "" }])),
  );
  const [returned, setReturned] = useState(toText(truck.returned));
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const back = parse(returned);
  /** Total of what is typed now (null while a price is missing). */
  const formTotal = st.products.reduce<number | null>((a, p) => {
    const r = rows[p.productId]!;
    const rest = r3(p.qty - (parse0(r.lost) || 0) - p.ordered);
    if (a === null) return null;
    if (rest <= 0) return r2(a + p.orderTotal);
    const price = parse(r.price);
    return price === null || !(price >= 0) ? null : r2(a + p.orderTotal + price * rest);
  }, 0);
  const ordersOf = (productId: string) =>
    state.orders
      .filter((o) => o.truckId === truck.id)
      .flatMap((o) => o.lines.filter((l) => l.productId === productId).map((l) => ({ ...l, number: o.number, customerId: o.customerId })));

  const update = (id: string, patch: Partial<{ price: string; lost: string }>) => {
    setSaved(false);
    setRows((r) => ({ ...r, [id]: { ...r[id]!, ...patch } }));
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const results = Object.fromEntries(
      Object.entries(rows).map(([id, r]) => [id, { price: parse(r.price), lost: parse0(r.lost) }]),
    );
    const res = run((s) => saveReturn(s, truck.id, results, back));
    setErrors(res.errors);
    setSaved(res.errors.length === 0);
  };

  return (
    <Section
      title={
        <span className="flex items-center gap-2">
          <RotateCcw className="size-4 text-sea-700" aria-hidden />
          Retour du vendeur
        </span>
      }
      subtitle="Pour chaque poisson : combien il a jeté et à quel prix il a vendu. Le total se calcule tout seul."
      action={<StatusBadge done={st.moneyDone && truck.returned !== null} />}
    >
      <form onSubmit={submit} noValidate className="space-y-3">
        {locked && <Note>Le compte de ce vendeur est clôturé pour cette date : le retour ne peut plus changer.</Note>}
        {st.products.map((p) => {
          const r = rows[p.productId]!;
          const unit = p.form === "kg" ? "kg" : "caisses";
          const lost = parse0(r.lost);
          const price = parse(r.price);
          const own = r3(p.qty - p.ordered);
          const sold = Number.isFinite(lost) ? r3(own - lost) : NaN;
          const orders = ordersOf(p.productId);
          return (
            <fieldset key={p.productId} disabled={locked} className="min-w-0 rounded-xl border border-border bg-mist-50/50 p-3.5">
              <legend className="sr-only">{names.product(p.productId)}</legend>
              <p className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2 font-semibold text-ink">
                {names.product(p.productId)}
                <span className="text-[13px] font-normal text-ink-soft">
                  {qty(p.qty, p.form)} {p.form === "kg" ? "envoyés" : "envoyées"}
                </span>
              </p>
              {p.ordered > 0 && (
                <div className="mb-3 rounded-lg border border-navy-100 bg-navy-50 px-3 py-2 text-sm text-navy-900">
                  <p className="font-medium">
                    Commandé par des clients : {qty(p.ordered, p.form)} = <b className="tabular">{dh(p.orderTotal)}</b>
                  </p>
                  <ul className="mt-0.5 text-xs text-navy-800">
                    {orders.map((o) => (
                      <li key={o.number}>
                        {o.number} · {state.customers.find((c) => c.id === o.customerId)?.name} : {qty(o.qty, p.form)} × {perUnit(o.price, p.form)}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1 text-xs text-navy-800">
                    {own > 0 ? `Le vendeur vend lui-même le reste : ${qty(own, p.form)}.` : "Tout est commandé : pas de prix à demander au vendeur."}
                  </p>
                </div>
              )}
              {own > 0 && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Poisson jeté">
                  <NumInput unit={unit} placeholder="0" value={r.lost} onChange={(v) => update(p.productId, { lost: v })} />
                </Field>
                <Field label={p.ordered > 0 ? (p.form === "kg" ? "Le reste vendu à (le kilo)" : "Le reste vendu à (la caisse)") : p.form === "kg" ? "Vendu à (le kilo)" : "Vendu à (la caisse)"}>
                  <NumInput
                    unit={p.form === "kg" ? "DH/kg" : "DH/caisse"}
                    className={p.form === "crate" ? "pr-20" : undefined}
                    placeholder="prix"
                    value={r.price}
                    onChange={(v) => update(p.productId, { price: v })}
                  />
                </Field>
              </div>
              )}
              <div className={cn("rounded-lg bg-sea-50 px-3 py-2 text-sm text-sea-900", own > 0 && "mt-3")}>
                {own <= 0 ? (
                  <span>
                    Total : <b className="font-semibold tabular">{dh(p.orderTotal)}</b> (commandes)
                  </span>
                ) : !(sold >= 0) ? (
                  <span className="text-ink-muted">Vérifiez la quantité jetée.</span>
                ) : sold === 0 ? (
                  <span>
                    {p.ordered > 0 ? "Le reste est jeté" : "Tout est jeté"} : <b className="font-semibold tabular">{dh(p.orderTotal)}</b>
                    {p.ordered > 0 && " (commandes)"}
                  </span>
                ) : price === null || !(price >= 0) ? (
                  <span>
                    Vendu par le vendeur : <b className="font-semibold">{qty(sold, p.form)}</b> · le total se calcule avec le prix
                  </span>
                ) : (
                  <span>
                    {p.ordered > 0 && <>Commandes {dh(p.orderTotal)} + </>}
                    {qty(sold, p.form)} × {perUnit(price, p.form)} ={" "}
                    <b className="font-semibold tabular">{dh(r2(p.orderTotal + price * sold))}</b>
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-xs text-ink-muted">Acheté en moyenne {perUnit(p.fishCost / p.qty, p.form)}</p>
            </fieldset>
          );
        })}

        <p className="flex items-center justify-between gap-3 rounded-xl bg-navy-900 px-3.5 py-3 text-white">
          <span className="text-sm">Total des ventes</span>
          <span className="text-lg font-semibold tabular">
            {formTotal === null ? "à compléter" : dh(formTotal)}
          </span>
        </p>

        <fieldset disabled={locked} className="min-w-0 rounded-xl border border-border bg-mist-50/50 p-3.5">
          <legend className="sr-only">Caisses vides</legend>
          <Field label={`Caisses vides ramenées (${st.crates} parties)`}>
            <NumInput
              unit="caisses"
              inputMode="numeric"
              placeholder="à saisir"
              value={returned}
              onChange={(v) => {
                setSaved(false);
                setReturned(v);
              }}
            />
          </Field>
          {back !== null && back >= 0 && back <= st.crates && (
            <p className={cn("mt-2 text-[13px] font-medium", back < st.crates ? "text-amber-900" : "text-emerald-800")}>
              {back < st.crates ? `${crates(st.crates - back)} manquante${st.crates - back > 1 ? "s" : ""}` : "Toutes les caisses sont revenues."}
            </p>
          )}
        </fieldset>

        <Errors list={errors} />
        {saved && <Note tone="success">Retour enregistré.</Note>}
        {!locked && (
          <Button type="submit" variant="accent" size="lg" className="w-full">
            <Check />
            Enregistrer le retour
          </Button>
        )}
      </form>
    </Section>
  );
}

const PRESETS = ["Gasoil", "Location du camion", "Glace", "Paiement du vendeur"];
type CostRow = { key: number; label: string; amount: string };

function CostsForm({ truck }: { truck: Truck }) {
  const { run } = useStore();
  const [rows, setRows] = useState<CostRow[]>(() => truck.costs.map((c, key) => ({ key, label: c.label, amount: toText(c.amount) })));
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const total = rows.reduce((a, r) => a + (parse0(r.amount) || 0), 0);

  const change = (next: CostRow[]) => {
    setSaved(false);
    setRows(next);
  };
  const add = (label: string) => change([...rows, { key: Math.max(-1, ...rows.map((r) => r.key)) + 1, label, amount: "" }]);
  const update = (key: number, patch: Partial<CostRow>) => change(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = run((s) => saveCosts(s, truck.id, rows.map((r) => ({ label: r.label, amount: parse0(r.amount) }))));
    setErrors(res.errors);
    setSaved(res.errors.length === 0);
  };

  return (
    <Section
      title={
        <span className="flex items-center gap-2">
          <ReceiptText className="size-4 text-sea-700" aria-hidden />
          Frais du voyage
        </span>
      }
      subtitle="Aller et retour, pour ce camion"
      action={<StatusBadge done={truck.costsDone} />}
    >
      <form onSubmit={submit} noValidate className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {PRESETS.filter((p) => !rows.some((r) => r.label === p)).map((p) => (
            <Button key={p} variant="secondary" size="sm" onClick={() => add(p)}>
              <Plus />
              {p}
            </Button>
          ))}
          <Button variant="secondary" size="sm" onClick={() => add("")}>
            <Plus />
            Autre
          </Button>
        </div>
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[minmax(0,1fr)_7.5rem_2.5rem] items-center gap-2">
            <Input aria-label="Type de frais" placeholder="Quel frais ?" maxLength={60} value={r.label} onChange={(e) => update(r.key, { label: e.target.value })} />
            <NumInput aria-label={`Montant : ${r.label || "autre frais"}`} unit="DH" value={r.amount} onChange={(v) => update(r.key, { amount: v })} />
            <button
              type="button"
              aria-label={`Retirer : ${r.label || "autre frais"}`}
              onClick={() => change(rows.filter((x) => x.key !== r.key))}
              className="grid size-10 place-items-center rounded-lg text-mist-600 hover:bg-rose-50 hover:text-rose-700"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
        <Line label="Total des frais" strong>
          {Number.isFinite(total) ? dh(total) : n1(0)}
        </Line>
        <Errors list={errors} />
        {saved && <Note tone="success">Frais enregistrés.</Note>}
        <Button type="submit" variant={rows.length ? "accent" : "secondary"} size="lg" className="w-full">
          <Check />
          {rows.length ? "Enregistrer les frais" : "Confirmer : aucun frais"}
        </Button>
      </form>
    </Section>
  );
}
