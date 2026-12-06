/**
 * Business rules of the maquette: pure functions, no React, no storage.
 * Tested in logic.test.ts with the examples from NOTES.md.
 */
import type {
  Bon, Closing, Cost, CrateReturn, Day, Form, Kind, Load, Lot, Order, OrderLine, Outcome, Payment, ProductResult, State, Summary,
  Truck,
} from "./types.ts";

export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const r3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;
const sum = <T>(list: T[], f: (x: T) => number) => list.reduce((a, x) => a + f(x), 0);

let counter = 0;
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

const fail = (...errors: string[]): Outcome => ({ ok: false, errors });
const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
const num = (n: number) => String(r3(n)).replace(".", ",");
const nextNumber = (prefix: string, list: { number: string }[]) =>
  `${prefix}-${String(Math.max(0, ...list.map((x) => Number(x.number.split("-")[1]) || 0)) + 1).padStart(3, "0")}`;

/* ───────────── Lots (bon lines = stock) ───────────── */

/** Real crates of a "by crate" line: always rounded up (3.5 → 4). */
export const realCrates = (qty: number) => Math.ceil(r3(qty));
export const lotAmount = (l: Pick<Lot, "qty" | "price">) => r2(l.qty * l.price);
/** What can be loaded: real crates, or kg. */
export const lotUnits = (l: Lot) => (l.form === "crate" ? l.crates : l.qty);
export const unitCost = (l: Lot) => lotAmount(l) / lotUnits(l);

export function findLot(s: State, lotId: string): { bon: Bon; lot: Lot } {
  for (const bon of s.bons) {
    const lot = bon.lots.find((l) => l.id === lotId);
    if (lot) return { bon, lot };
  }
  throw new Error(`Lot introuvable : ${lotId}`);
}

/** What was loaded from a lot and what is left (`except`: ignore this truck, when editing it). */
export function lotStock(s: State, lot: Lot, except?: string) {
  const loads = s.trucks.filter((t) => t.id !== except).flatMap((t) => t.loads.filter((l) => l.lotId === lot.id));
  const sent = r3(sum(loads, (l) => l.qty));
  const sentCrates = sum(loads, (l) => l.crates);
  return { sent, sentCrates, left: r3(lotUnits(lot) - sent), cratesLeft: lot.crates - sentCrates };
}

export type Available = { bon: Bon; lot: Lot; left: number; cratesLeft: number };

/** The mini stock for a departure day: everything bought up to that day and not sent yet, oldest first. */
export function miniStock(s: State, day: Day, except?: string): Available[] {
  return s.bons
    .filter((b) => b.date <= day)
    .sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number))
    .flatMap((bon) =>
      bon.lots.map((lot) => {
        const { left, cratesLeft } = lotStock(s, lot, except);
        return { bon, lot, left, cratesLeft };
      }),
    )
    .filter((a) => a.left > 0);
}

/** Crates to propose when part of a kg lot is taken (its crates follow the weight). */
export function suggestCrates(a: Available, qty: number) {
  if (a.lot.form === "crate") return qty;
  if (qty >= a.left) return a.cratesLeft;
  return Math.max(1, Math.min(a.cratesLeft - 1, Math.round((a.cratesLeft * qty) / a.left)));
}

/** Oldest fish first: fills `qty` from lots already sorted by date. */
export function suggestLoads(available: Available[], qty: number): Load[] {
  let rest = qty;
  const loads: Load[] = [];
  for (const a of available) {
    if (rest <= 0) break;
    const take = r3(Math.min(rest, a.left));
    loads.push({ lotId: a.lot.id, qty: take, crates: suggestCrates(a, take) });
    rest = r3(rest - take);
  }
  return loads;
}

/* ───────────── Trucks (sales) ───────────── */

export type Source = { bon: Bon; lot: Lot; load: Load };
export type TruckProduct = {
  productId: string;
  form: Form;
  qty: number;
  crates: number;
  /** Selling price per crate or per kg for the rest (not ordered), as the seller says it. */
  price: number | null;
  /** Part already sold to customers by order, and its money (order prices). */
  ordered: number;
  orderTotal: number;
  /** orders + price × (sent − ordered − thrown away); null until the seller's price is known. */
  total: number | null;
  lost: number;
  /** total ÷ sent: the figure the owner uses today. */
  avg: number | null;
  /** total ÷ really sold: for the analysis. */
  real: number | null;
  fishCost: number;
  sources: Source[];
};

export function truckProducts(s: State, t: Truck): TruckProduct[] {
  const map = new Map<string, TruckProduct>();
  for (const load of t.loads) {
    const { bon, lot } = findLot(s, load.lotId);
    let p = map.get(lot.productId);
    if (!p) {
      const r = t.results[lot.productId];
      p = { productId: lot.productId, form: lot.form, qty: 0, crates: 0, price: r?.price ?? null, ordered: 0, orderTotal: 0, total: null, lost: r?.lost ?? 0, avg: null, real: null, fishCost: 0, sources: [] };
      map.set(lot.productId, p);
    }
    p.qty = r3(p.qty + load.qty);
    p.crates += load.crates;
    p.fishCost += load.qty * unitCost(lot);
    p.sources.push({ bon, lot, load });
  }
  for (const o of s.orders.filter((x) => x.truckId === t.id))
    for (const l of o.lines) {
      const p = map.get(l.productId);
      if (!p) continue;
      p.ordered = r3(p.ordered + l.qty);
      p.orderTotal = r2(p.orderTotal + l.qty * l.price);
    }
  for (const p of map.values()) {
    const sold = r3(p.qty - p.lost);
    // What the seller sold himself. Nothing left (all ordered or thrown away): no price is needed.
    const rest = r3(sold - p.ordered);
    p.total = !t.results[p.productId] ? null : rest <= 0 ? p.orderTotal : p.price === null ? null : r2(p.orderTotal + p.price * rest);
    if (p.total === null) continue;
    p.avg = p.total / p.qty;
    p.real = sold > 0 ? p.total / sold : null;
  }
  return [...map.values()];
}

export function truckStats(s: State, t: Truck) {
  const products = truckProducts(s, t);
  const crates = sum(t.loads, (l) => l.crates);
  const revenue = sum(products, (p) => p.total ?? 0);
  const fishCost = sum(products, (p) => p.fishCost);
  const costs = sum(t.costs, (c) => c.amount);
  const moneyDone = products.every((p) => p.total !== null);
  const complete = moneyDone && t.costsDone;
  return {
    products,
    crates,
    revenue,
    fishCost,
    costs,
    moneyDone,
    complete,
    beforeCosts: moneyDone ? r2(revenue - fishCost) : null,
    gain: complete ? r2(revenue - fishCost - costs) : null,
    /** Crates that did not come back (null until the return is entered). */
    missingCrates: t.returned === null ? null : crates - t.returned,
    bonIds: [...new Set(products.flatMap((p) => p.sources.map((x) => x.bon.id)))],
  };
}

/** What still has to be entered for a truck. */
export function truckTodo(s: State, t: Truck) {
  const todo: string[] = [];
  if (!truckStats(s, t).moneyDone) todo.push("argent à saisir");
  if (t.returned === null) todo.push("caisses vides à saisir");
  if (!t.costsDone) todo.push("frais à saisir");
  return todo;
}

/**
 * The driver's latest truck whose return (sales money) is not entered yet: he is probably still on the road.
 * Only a hint: loading another truck for him stays allowed (he may plan ahead).
 */
export function openTrip(s: State, sellerId: string, except?: string): Truck | null {
  return (
    s.trucks
      .filter((t) => t.sellerId === sellerId && t.id !== except && !truckStats(s, t).moneyDone)
      .sort((a, b) => b.date.localeCompare(a.date))[0] ?? null
  );
}

/* ───────────── Result of a purchase ───────────── */

/** One load of a bon, with its share of the truck's money, losses and costs. */
export type Share = {
  truck: Truck;
  lot: Lot;
  load: Load;
  fishCost: number;
  money: number | null;
  lost: number;
  costs: number | null;
};

export function bonStats(s: State, bon: Bon) {
  const amount = r2(sum(bon.lots, lotAmount));
  const crates = sum(bon.lots, (l) => l.crates);
  const shares: Share[] = [];
  let moneyEstimated = false;
  let costsEstimated = false;

  for (const truck of s.trucks) {
    if (!truck.loads.some((l) => bon.lots.some((x) => x.id === l.lotId))) continue;
    const t = truckStats(s, truck);
    if (t.bonIds.length > 1) costsEstimated = true;
    for (const p of t.products) {
      const mine = p.sources.filter((x) => x.bon.id === bon.id);
      if (mine.length && mine.length < p.sources.length) moneyEstimated = true;
      for (const { lot, load } of mine) {
        // One total per product: shared by quantity. Costs: shared by crates (kg and crates can't be added).
        const part = load.qty / p.qty;
        shares.push({
          truck,
          lot,
          load,
          fishCost: load.qty * unitCost(lot),
          money: p.total === null ? null : p.total * part,
          lost: p.lost * part,
          costs: truck.costsDone ? (t.costs * load.crates) / t.crates : null,
        });
      }
    }
  }

  const stock = bon.lots.map((lot) => ({ lot, ...lotStock(s, lot) })).filter((x) => x.left > 0);
  const cratesLeft = sum(stock, (x) => x.cratesLeft);
  const stockValue = r2(sum(stock, (x) => x.left * unitCost(x.lot)));
  const moneyDone = shares.every((x) => x.money !== null);
  const costsDone = shares.every((x) => x.costs !== null);
  const complete = stock.length === 0 && moneyDone && costsDone;
  const revenue = r2(sum(shares, (x) => x.money ?? 0));
  const costs = r2(sum(shares, (x) => x.costs ?? 0));

  // Why it won or lost money. Lost fish is already in the purchase, so it is never subtracted twice:
  // price + lost = money − fish cost.
  const lostEffect = -sum(shares, (x) => x.lost * unitCost(x.lot));
  const beforeCosts = revenue - amount;

  return {
    amount,
    crates,
    cratesLeft,
    stock,
    stockValue,
    shares,
    moneyDone,
    costsDone,
    complete,
    revenue,
    costs,
    moneyEstimated,
    costsEstimated,
    estimated: moneyEstimated || costsEstimated,
    beforeCosts: stock.length === 0 && moneyDone ? r2(beforeCosts) : null,
    gain: complete ? r2(beforeCosts - costs) : null,
    effects: complete ? { price: r2(beforeCosts - lostEffect), lost: r2(lostEffect), costs: r2(-costs) } : null,
  };
}

/** Profit counts on the day the fish was BOUGHT, whenever it leaves. */
export function dayStats(s: State, day: Day) {
  const bons = s.bons.filter((b) => b.date === day).map((bon) => ({ bon, st: bonStats(s, bon) }));
  const departures = s.trucks.filter((t) => t.date === day);
  const ids = new Set(bons.flatMap((b) => b.st.shares.map((x) => x.truck.id)));
  /** Trucks that left another day with fish bought this day. */
  const later = s.trucks.filter((t) => t.date !== day && ids.has(t.id));
  const complete = bons.length > 0 && bons.every((b) => b.st.complete);
  const total = (f: (x: ReturnType<typeof bonStats>) => number) => r2(sum(bons, (b) => f(b.st)));
  return {
    bons,
    departures,
    later,
    complete,
    amount: total((x) => x.amount),
    crates: sum(bons, (b) => b.st.crates),
    cratesLeft: sum(bons, (b) => b.st.cratesLeft),
    stockValue: total((x) => x.stockValue),
    revenue: total((x) => x.revenue),
    costs: total((x) => x.costs),
    beforeCosts: bons.length && bons.every((b) => b.st.beforeCosts !== null) ? total((x) => x.beforeCosts ?? 0) : null,
    gain: complete ? total((x) => x.gain ?? 0) : null,
    // Two bons of the same day mixed together don't change the day's total.
    estimated: [...ids].some((id) => {
      const truck = s.trucks.find((t) => t.id === id)!;
      return truck.loads.some((l) => findLot(s, l.lotId).bon.date !== day);
    }),
  };
}

/* ───────────── Analysis ───────────── */

/**
 * What each product really brings in, over finished trucks: money − fish cost − its share of the truck's costs
 * (shared by crates, as in bonStats). perUnit is per crate or per kg sent.
 */
export function productGains(s: State, trucks: Truck[]) {
  const map = new Map<string, { productId: string; form: Form; trips: number; sent: number; lost: number; crates: number; revenue: number; fishCost: number; costs: number }>();
  for (const t of trucks) {
    const st = truckStats(s, t);
    if (!st.complete) continue;
    for (const p of st.products) {
      const g = map.get(p.productId) ?? { productId: p.productId, form: p.form, trips: 0, sent: 0, lost: 0, crates: 0, revenue: 0, fishCost: 0, costs: 0 };
      g.trips += 1;
      g.sent += p.qty;
      g.lost += p.lost;
      g.crates += p.crates;
      g.revenue += p.total ?? 0;
      g.fishCost += p.fishCost;
      g.costs += st.crates ? (st.costs * p.crates) / st.crates : 0;
      map.set(p.productId, g);
    }
  }
  return [...map.values()]
    .map((g) => {
      const gain = r2(g.revenue - g.fishCost - g.costs);
      return { ...g, gain, perUnit: g.sent ? gain / g.sent : 0, lostRate: g.sent ? g.lost / g.sent : 0 };
    })
    .sort((a, b) => b.gain - a.gain);
}

/** Per supplier, over finished purchases: gain for each 100 DH bought, and the share of his fish thrown away. */
export function supplierGains(s: State, bons: Bon[]) {
  const map = new Map<string, { supplierId: string; bons: number; amount: number; gain: number; lost: number }>();
  for (const bon of bons) {
    const st = bonStats(s, bon);
    if (!st.complete) continue;
    const g = map.get(bon.supplierId) ?? { supplierId: bon.supplierId, bons: 0, amount: 0, gain: 0, lost: 0 };
    g.bons += 1;
    g.amount += st.amount;
    g.gain += st.gain ?? 0;
    g.lost += -(st.effects?.lost ?? 0);
    map.set(bon.supplierId, g);
  }
  return [...map.values()]
    .map((g) => ({ ...g, gain: r2(g.gain), perHundred: g.amount ? (g.gain / g.amount) * 100 : 0, lostRate: g.amount ? g.lost / g.amount : 0 }))
    .sort((a, b) => b.perHundred - a.perHundred);
}

/**
 * Per city, over finished trucks: the result of one crate before costs, the costs of one trip, and so how many
 * crates a truck must sell just to pay its costs (breakEven; null when the fish itself loses money).
 */
export function cityGains(s: State, trucks: Truck[]) {
  const map = new Map<string, { city: string; trips: number; crates: number; beforeCosts: number; costs: number }>();
  for (const t of trucks) {
    const st = truckStats(s, t);
    if (!st.complete) continue;
    const g = map.get(t.city) ?? { city: t.city, trips: 0, crates: 0, beforeCosts: 0, costs: 0 };
    g.trips += 1;
    g.crates += st.crates;
    g.beforeCosts += st.beforeCosts ?? 0;
    g.costs += st.costs;
    map.set(t.city, g);
  }
  return [...map.values()]
    .map((g) => {
      const perCrate = g.crates ? g.beforeCosts / g.crates : 0;
      const costPerTrip = g.costs / g.trips;
      return {
        ...g,
        gain: r2(g.beforeCosts - g.costs),
        perCrate,
        costPerTrip,
        avgCrates: g.crates / g.trips,
        breakEven: perCrate > 0 ? costPerTrip / perCrate : null,
      };
    })
    .sort((a, b) => b.gain - a.gain);
}

/* ───────────── Crates ───────────── */

export function crateTracker(s: State) {
  const taken = sum(s.bons, (b) => sum(b.lots, (l) => l.crates));
  const sent = sum(s.trucks, (t) => sum(t.loads, (l) => l.crates));
  const back = s.trucks.filter((t) => t.returned !== null);
  const returned = sum(back, (t) => t.returned!);
  const givenBack = sum(s.crateReturns, (r) => r.crates);
  const backSent = sum(back, (t) => sum(t.loads, (l) => l.crates));
  return {
    inStock: taken - sent,
    withSellers: sent - backSent,
    empties: returned - givenBack,
    missing: backSent - returned,
    owed: taken - givenBack,
  };
}

/** Crates can't be given back if he doesn't have them, or never took them. */
function commit(state: State, id: string): Outcome {
  const errors: string[] = [...reservationErrors(state)];
  for (const sup of state.suppliers) {
    const taken = sum(state.bons.filter((b) => b.supplierId === sup.id), (b) => sum(b.lots, (l) => l.crates));
    const given = sum(state.crateReturns.filter((r) => r.supplierId === sup.id), (r) => r.crates);
    if (given > taken) errors.push(`${sup.name} : ${given} caisses rendues, mais seulement ${taken} prises chez lui.`);
  }
  const { empties } = crateTracker(state);
  if (empties < 0) errors.push(`Il manque ${-empties} caisses vides : elles ne sont pas encore revenues des camions.`);
  return errors.length ? { ok: false, errors } : { ok: true, state, id };
}

/* ───────────── Accounts and closings ───────────── */

export type Entry = {
  id: string;
  type: "bon" | "truck" | "payment" | "crates";
  date: Day;
  label: string;
  detail: string;
  moneyIn: number;
  moneyOut: number;
  cratesIn: number;
  cratesOut: number;
};

/** Everything in one account, oldest first. "In" raises what is owed, "out" lowers it. */
export function entries(s: State, kind: Kind, partyId: string): Entry[] {
  const zero = { moneyIn: 0, moneyOut: 0, cratesIn: 0, cratesOut: 0 };
  const list: Entry[] = s.payments
    .filter((p) => p.kind === kind && p.partyId === partyId)
    .map((p) => ({
      ...zero, id: p.id, type: "payment", date: p.date, moneyOut: p.amount,
      label: kind === "supplier" ? "Versement" : "Argent reçu",
      detail: [p.method === "virement" ? "Virement" : "Espèces", p.note].filter(Boolean).join(" · "),
    }));
  if (kind === "supplier") {
    for (const b of s.bons.filter((x) => x.supplierId === partyId)) {
      const st = { amount: r2(sum(b.lots, lotAmount)), crates: sum(b.lots, (l) => l.crates) };
      list.push({ ...zero, id: b.id, type: "bon", date: b.date, label: b.number, detail: "Bon d'achat", moneyIn: st.amount, cratesIn: st.crates });
    }
    for (const r of s.crateReturns.filter((x) => x.supplierId === partyId))
      list.push({ ...zero, id: r.id, type: "crates", date: r.date, label: "Caisses rendues", detail: r.note, cratesOut: r.crates });
  } else {
    for (const t of s.trucks.filter((x) => x.sellerId === partyId)) {
      const st = truckStats(s, t);
      list.push({
        ...zero, id: t.id, type: "truck", date: t.date, label: `${t.number} · ${t.city}`,
        detail: st.moneyDone ? "Vente" : "Argent à saisir", moneyIn: st.revenue, cratesIn: st.crates, cratesOut: t.returned ?? 0,
      });
    }
  }
  return list.sort((a, b) => a.date.localeCompare(b.date) || Number(a.moneyOut > 0) - Number(b.moneyOut > 0));
}

/** Account between two closings (`from` excluded, `to` included). Anything before is carried over. */
export function summarize(s: State, kind: Kind, partyId: string, from: Day | null, to: Day | null): Summary {
  const all = entries(s, kind, partyId);
  const before = from ? all.filter((e) => e.date <= from) : [];
  const period = all.filter((e) => (!from || e.date > from) && (!to || e.date <= to));
  const openingMoney = r2(sum(before, (e) => e.moneyIn - e.moneyOut));
  const openingCrates = sum(before, (e) => e.cratesIn - e.cratesOut);
  const moneyIn = r2(sum(period, (e) => e.moneyIn));
  const moneyOut = r2(sum(period, (e) => e.moneyOut));
  const cratesIn = sum(period, (e) => e.cratesIn);
  const cratesOut = sum(period, (e) => e.cratesOut);
  return {
    openingMoney, openingCrates, moneyIn, moneyOut, cratesIn, cratesOut,
    money: r2(openingMoney + moneyIn - moneyOut),
    crates: openingCrates + cratesIn - cratesOut,
  };
}

export const partyClosings = (s: State, kind: Kind, partyId: string) =>
  s.closings.filter((c) => c.kind === kind && c.partyId === partyId).sort((a, b) => b.date.localeCompare(a.date));

export const lastClosing = (s: State, kind: Kind, partyId: string): Closing | undefined => partyClosings(s, kind, partyId)[0];

/** One account's share of a season: what it carried in, did, and owed at the end. */
export type SeasonPart = { partyId: string; summary: Summary; entries: Entry[] };
/**
 * A season of one kind of account: from one closing to the next. Accounts closed on the same day
 * form one season. `end` = null for the season in progress; `from` = the previous closing (excluded).
 */
export type Season = { end: Day | null; from: Day | null; first: Day | null; parts: SeasonPart[] };

/** Seasons of suppliers or sellers, the one in progress first, then the closed ones (newest first). */
export function seasons(s: State, kind: Kind): Season[] {
  const parties = kind === "supplier" ? s.suppliers : s.sellers;
  const part = (partyId: string, from: Day | null, to: Day | null, summary: Summary): SeasonPart => ({
    partyId,
    summary,
    entries: entries(s, kind, partyId).filter((e) => (!from || e.date > from) && (!to || e.date <= to)),
  });
  const season = (end: Day | null, list: { partyId: string; from: Day | null; summary: Summary }[]): Season => {
    const parts = list.map((x) => part(x.partyId, x.from, end, x.summary));
    const froms = list.map((x) => x.from);
    const dates = parts.flatMap((p) => p.entries.map((e) => e.date)).sort();
    return { end, from: froms.includes(null) ? null : (froms.sort()[0] ?? null), first: dates[0] ?? null, parts };
  };
  const current = season(
    null,
    parties.map((p) => {
      const from = lastClosing(s, kind, p.id)?.date ?? null;
      return { partyId: p.id, from, summary: summarize(s, kind, p.id, from, null) };
    }),
  );
  const ends = [...new Set(s.closings.filter((c) => c.kind === kind).map((c) => c.date))].sort().reverse();
  return [current, ...ends.map((d) => season(d, s.closings.filter((c) => c.kind === kind && c.date === d)))];
}

/** Closed periods can't change any more. */
export function isLocked(s: State, kind: Kind, partyId: string, day: Day) {
  const last = lastClosing(s, kind, partyId);
  return Boolean(last && day <= last.date);
}

const LOCKED = "Cette date fait partie d'une période déjà clôturée pour ce compte.";

/** Reasons why this account can't be closed on that day. */
export function closingErrors(s: State, kind: Kind, partyId: string, date: Day, today: Day): string[] {
  if (!isDay(date)) return ["Choisissez la date de clôture."];
  if (date > today) return ["La date de clôture ne peut pas être dans le futur."];
  if (isLocked(s, kind, partyId, date)) return ["Choisissez une date après la dernière clôture."];
  const from = lastClosing(s, kind, partyId)?.date ?? null;
  if (!entries(s, kind, partyId).some((e) => (!from || e.date > from) && e.date <= date))
    return ["Il n'y a aucune opération dans cette période."];
  if (kind === "seller") {
    return s.trucks
      .filter((t) => t.sellerId === partyId && (!from || t.date > from) && t.date <= date)
      .flatMap((t) => {
        const todo = truckTodo(s, t).filter((x) => x !== "frais à saisir");
        return todo.length ? [`${t.number} (${t.city}) : ${todo.join(", ")}.`] : [];
      });
  }
  return [];
}

export function closeAccount(s: State, kind: Kind, partyId: string, date: Day, today: Day): Outcome {
  const errors = closingErrors(s, kind, partyId, date, today);
  if (errors.length) return fail(...errors);
  const from = lastClosing(s, kind, partyId)?.date ?? null;
  const closing: Closing = { id: newId("cl"), kind, partyId, from, date, summary: summarize(s, kind, partyId, from, date) };
  return { ok: true, state: { ...s, closings: [...s.closings, closing] }, id: closing.id };
}

/** Only the latest closing of an account can be undone. */
export function undoClosing(s: State, id: string): Outcome {
  const c = s.closings.find((x) => x.id === id);
  if (!c || lastClosing(s, c.kind, c.partyId)?.id !== id) return fail("Seule la dernière clôture peut être annulée.");
  return { ok: true, state: { ...s, closings: s.closings.filter((x) => x.id !== id) }, id };
}

export function addPayment(s: State, p: Omit<Payment, "id">, today: Day): Outcome {
  const errors: string[] = [];
  if (!(p.kind === "supplier" ? s.suppliers : s.sellers).some((x) => x.id === p.partyId))
    errors.push(p.kind === "supplier" ? "Choisissez un fournisseur." : "Choisissez un vendeur.");
  if (!(p.amount > 0)) errors.push("Indiquez un montant supérieur à zéro.");
  if (!isDay(p.date) || p.date > today) errors.push("Choisissez une date, au plus tard aujourd'hui.");
  else if (isLocked(s, p.kind, p.partyId, p.date)) errors.push(LOCKED);
  if (errors.length) return fail(...errors);
  const payment = { ...p, amount: r2(p.amount), id: newId("pa") };
  return commit({ ...s, payments: [...s.payments, payment] }, payment.id);
}

export function addCrateReturn(s: State, r: Omit<CrateReturn, "id">, today: Day): Outcome {
  const errors: string[] = [];
  if (!s.suppliers.some((x) => x.id === r.supplierId)) errors.push("Choisissez un fournisseur.");
  if (!Number.isInteger(r.crates) || r.crates <= 0) errors.push("Indiquez un nombre entier de caisses.");
  if (!isDay(r.date) || r.date > today) errors.push("Choisissez une date, au plus tard aujourd'hui.");
  else if (isLocked(s, "supplier", r.supplierId, r.date)) errors.push(LOCKED);
  if (errors.length) return fail(...errors);
  const ret = { ...r, id: newId("cr") };
  return commit({ ...s, crateReturns: [...s.crateReturns, ret] }, ret.id);
}

export function deleteEntry(s: State, id: string): Outcome {
  const p = s.payments.find((x) => x.id === id);
  const r = s.crateReturns.find((x) => x.id === id);
  if (p && isLocked(s, p.kind, p.partyId, p.date)) return fail(LOCKED);
  if (r && isLocked(s, "supplier", r.supplierId, r.date)) return fail(LOCKED);
  return commit(
    { ...s, payments: s.payments.filter((x) => x.id !== id), crateReturns: s.crateReturns.filter((x) => x.id !== id) },
    id,
  );
}

/* ───────────── Purchase bons ───────────── */

/** A line as typed. Either an existing product, or a free line (`newName` + `form`). */
export type LineDraft = {
  id?: string;
  productId: string;
  newName?: string;
  form: Form;
  qty: number;
  price: number;
  /** Typed for kg; ignored for crates (always rounded up). */
  crates: number;
};
export type BonDraft = { id?: string; supplierId: string; date: Day; lines: LineDraft[] };

export function saveBon(s: State, d: BonDraft, today: Day): Outcome {
  const errors: string[] = [];
  const old = d.id ? s.bons.find((b) => b.id === d.id) : undefined;
  if (d.id && !old) return fail("Ce bon n'existe plus.");
  if (!s.suppliers.some((x) => x.id === d.supplierId)) errors.push("Choisissez un fournisseur.");
  if (!isDay(d.date)) errors.push("Choisissez la date d'achat.");
  else if (d.date > today) errors.push("La date d'achat ne peut pas être dans le futur.");
  else if (isLocked(s, "supplier", d.supplierId, d.date)) errors.push(LOCKED);
  if (old && isLocked(s, "supplier", old.supplierId, old.date)) errors.push("Ce bon fait partie d'une période clôturée : il ne peut plus changer.");
  if (d.lines.length === 0) errors.push("Ajoutez au moins une marchandise.");

  const products = [...s.products];
  const lots: Lot[] = [];
  d.lines.forEach((line, i) => {
    const n = `Produit ${i + 1}`;
    let product = products.find((p) => p.id === line.productId);
    if (!product) {
      const name = (line.newName ?? "").trim();
      if (!name) return void errors.push(`${n} : choisissez ou écrivez un produit.`);
      // A free line is also added to his list (or reuses the same product).
      product = products.find((p) => p.name.toLowerCase() === name.toLowerCase() && p.form === line.form);
      if (!product) {
        product = { id: newId("p"), name, form: line.form };
        products.push(product);
      }
    }
    if (!(line.qty > 0)) return void errors.push(`${n} : indiquez ${product.form === "kg" ? "le poids" : "le nombre de caisses"}.`);
    if (!(line.price > 0)) return void errors.push(`${n} : indiquez le prix.`);
    if (product.form === "kg" && (!Number.isInteger(line.crates) || line.crates < 1))
      return void errors.push(`${n} : indiquez dans combien de caisses est rangé le poisson (nombre entier).`);

    const qty = r3(line.qty);
    const lot: Lot = {
      id: line.id ?? newId("l"), productId: product.id, form: product.form, qty, price: r3(line.price),
      crates: product.form === "crate" ? realCrates(qty) : line.crates,
    };
    const before = old?.lots.find((l) => l.id === lot.id);
    if (before) {
      const st = lotStock(s, before);
      if (st.sent > 0) {
        if (before.productId !== lot.productId) errors.push(`${n} : ce poisson est déjà dans un camion, gardez le même produit.`);
        const left = r3(lotUnits(lot) - st.sent);
        const cratesLeft = lot.crates - st.sentCrates;
        if (left < 0 || cratesLeft < 0)
          errors.push(`${n} : ${num(st.sent)} ${lot.form === "kg" ? "kg" : "caisses"} (${st.sentCrates} caisses) sont déjà parties.`);
        else if ((left === 0) !== (cratesLeft === 0)) errors.push(`${n} : il doit rester des kg et des caisses, ou rien du tout.`);
      }
    }
    lots.push(lot);
  });

  if (old) {
    const kept = new Set(lots.map((l) => l.id));
    if (old.lots.some((l) => !kept.has(l.id) && lotStock(s, l).sent > 0) && d.lines.every((l) => l.qty > 0))
      errors.push("Une marchandise déjà chargée dans un camion ne peut pas être retirée.");
    const first = s.trucks.filter((t) => t.loads.some((l) => old.lots.some((x) => x.id === l.lotId))).map((t) => t.date).sort()[0];
    if (first && d.date > first) errors.push("Un camion est déjà parti avec ce poisson avant cette date.");
  }
  if (errors.length) return fail(...errors);

  const bon: Bon = { id: old?.id ?? newId("b"), number: old?.number ?? nextNumber("BA", s.bons), date: d.date, supplierId: d.supplierId, lots };
  return commit({ ...s, products, bons: old ? s.bons.map((b) => (b.id === bon.id ? bon : b)) : [...s.bons, bon] }, bon.id);
}

export function deleteBon(s: State, id: string): Outcome {
  const bon = s.bons.find((b) => b.id === id);
  if (!bon) return fail("Ce bon n'existe plus.");
  if (isLocked(s, "supplier", bon.supplierId, bon.date)) return fail("Ce bon fait partie d'une période clôturée.");
  if (bon.lots.some((l) => lotStock(s, l).sent > 0)) return fail("Du poisson de ce bon est déjà dans un camion.");
  return commit({ ...s, bons: s.bons.filter((b) => b.id !== id) }, id);
}

/* ───────────── Truck changes ───────────── */

/** The load can change until something about the return is entered. */
export function truckEditable(s: State, t: Truck) {
  const started = t.returned !== null || Object.values(t.results).some((r) => r.price !== null || r.lost > 0);
  return !started && !isLocked(s, "seller", t.sellerId, t.date);
}

/** orderIds: the orders sent with this truck (left out = keep the current ones). */
export type TruckDraft = { id?: string; date: Day; sellerId: string; city: string; loads: Load[]; orderIds?: string[] };

export function saveTruck(s: State, d: TruckDraft, today: Day): Outcome {
  const errors: string[] = [];
  const old = d.id ? s.trucks.find((t) => t.id === d.id) : undefined;
  if (d.id && !old) return fail("Ce camion n'existe plus.");
  if (old && !truckEditable(s, old)) return fail("Le retour est déjà saisi : le chargement ne peut plus changer.");
  if (!s.sellers.some((x) => x.id === d.sellerId)) errors.push("Choisissez un chauffeur-vendeur.");
  if (!d.city) errors.push("Choisissez une ville.");
  if (!isDay(d.date)) errors.push("Choisissez la date de départ.");
  else if (d.date > today) errors.push("La date de départ ne peut pas être dans le futur.");
  else if (isLocked(s, "seller", d.sellerId, d.date)) errors.push(LOCKED);
  if (d.loads.length === 0) errors.push("Chargez au moins un produit.");
  if (new Set(d.loads.map((l) => l.lotId)).size !== d.loads.length) errors.push("Le même achat est chargé deux fois.");

  for (const load of d.loads) {
    const { bon, lot } = findLot(s, load.lotId);
    const name = `${s.products.find((p) => p.id === lot.productId)?.name} (${bon.number})`;
    const st = lotStock(s, lot, old?.id);
    const unit = lot.form === "kg" ? "kg" : "caisses";
    if (bon.date > d.date) errors.push(`${name} : acheté après le départ du camion.`);
    if (!(load.qty > 0)) errors.push(`${name} : quantité invalide.`);
    else if (lot.form === "crate" && !Number.isInteger(load.qty)) errors.push(`${name} : indiquez un nombre entier de caisses.`);
    else if (!Number.isInteger(load.crates) || load.crates < 1) errors.push(`${name} : indiquez le nombre de caisses (entier).`);
    else if (r3(load.qty) > st.left) errors.push(`${name} : il ne reste que ${num(st.left)} ${unit}.`);
    else if (load.crates > st.cratesLeft) errors.push(`${name} : il ne reste que ${st.cratesLeft} caisses.`);
    else if ((r3(st.left - load.qty) === 0) !== (st.cratesLeft - load.crates === 0))
      errors.push(
        r3(st.left - load.qty) === 0
          ? `${name} : tout le poisson part, donc les ${st.cratesLeft} caisses aussi.`
          : `${name} : il reste ${num(st.left - load.qty)} kg, gardez au moins une caisse.`,
      );
  }
  const orderIds = d.orderIds ?? s.orders.filter((o) => old && o.truckId === old.id).map((o) => o.id);
  const sent = orderIds.map((oid) => s.orders.find((o) => o.id === oid));
  if (sent.some((o) => !o || (o.truckId !== null && o.truckId !== old?.id))) errors.push("Une commande choisie est déjà partie avec un autre camion.");
  const loaded = new Map<string, number>();
  for (const l of d.loads) {
    const { lot } = findLot(s, l.lotId);
    loaded.set(lot.productId, r3((loaded.get(lot.productId) ?? 0) + l.qty));
  }
  const wanted = new Map<string, number>();
  for (const o of sent) for (const l of o?.lines ?? []) wanted.set(l.productId, r3((wanted.get(l.productId) ?? 0) + l.qty));
  for (const [productId, n] of wanted) {
    const p = s.products.find((x) => x.id === productId)!;
    if ((loaded.get(productId) ?? 0) < n)
      errors.push(`${p.name} : ${num(n)} ${p.form === "kg" ? "kg" : "caisses"} sont commandés par des clients, chargez-les dans le camion.`);
  }
  if (errors.length) return fail(...errors);

  const base = old ?? { id: newId("t"), number: nextNumber("C", s.trucks), results: {}, returned: null, costs: [], costsDone: false };
  const loads = d.loads.map((l) => {
    const { lot } = findLot(s, l.lotId);
    return { lotId: l.lotId, qty: r3(l.qty), crates: lot.form === "crate" ? l.qty : l.crates };
  });
  const truck: Truck = { ...base, date: d.date, sellerId: d.sellerId, city: d.city, loads, results: {} };
  const orders = s.orders.map((o) =>
    orderIds.includes(o.id) ? { ...o, truckId: truck.id } : old && o.truckId === old.id ? { ...o, truckId: null } : o,
  );
  return commit({ ...s, orders, trucks: old ? s.trucks.map((t) => (t.id === truck.id ? truck : t)) : [...s.trucks, truck] }, truck.id);
}

export function deleteTruck(s: State, id: string): Outcome {
  const t = s.trucks.find((x) => x.id === id);
  if (!t) return fail("Ce camion n'existe plus.");
  if (!truckEditable(s, t)) return fail("Le retour est déjà saisi : ce camion ne peut plus être supprimé.");
  // Its orders go back to "to send".
  const orders = s.orders.map((o) => (o.truckId === id ? { ...o, truckId: null } : o));
  return commit({ ...s, orders, trucks: s.trucks.filter((x) => x.id !== id) }, id);
}

/** The seller's report. Empty fields stay "to enter"; it can be completed or corrected later. */
export function saveReturn(s: State, id: string, results: Record<string, ProductResult>, returned: number | null): Outcome {
  const t = s.trucks.find((x) => x.id === id);
  if (!t) return fail("Ce camion n'existe plus.");
  if (isLocked(s, "seller", t.sellerId, t.date)) return fail("Le compte de ce vendeur est clôturé pour cette date.");
  const st = truckStats(s, t);
  const errors: string[] = [];
  const clean: Record<string, ProductResult> = {};
  for (const p of st.products) {
    const name = s.products.find((x) => x.id === p.productId)?.name;
    const r = results[p.productId] ?? { price: null, lost: 0 };
    // Selling below the purchase price is normal (market price): never blocked.
    if (r.price !== null && !(r.price >= 0)) errors.push(`${name} : prix de vente invalide.`);
    if (!(r.lost >= 0)) errors.push(`${name} : quantité jetée invalide.`);
    else if (r3(r.lost) > p.qty) errors.push(`${name} : jeté plus que la quantité envoyée (${num(p.qty)}).`);
    else if (p.ordered > 0 && r3(r.lost) > r3(p.qty - p.ordered))
      errors.push(`${name} : ${num(p.ordered)} sont commandés par des clients, il ne peut en jeter que ${num(p.qty - p.ordered)}.`);
    clean[p.productId] = { price: r.price === null ? null : r2(r.price), lost: r3(r.lost) };
  }
  if (returned !== null) {
    if (!Number.isInteger(returned) || returned < 0) errors.push("Caisses vides : indiquez un nombre entier.");
    else if (returned > st.crates) errors.push(`Caisses vides : ${st.crates} caisses sont parties, il ne peut pas en revenir plus.`);
  }
  if (errors.length) return fail(...errors);
  return commit({ ...s, trucks: s.trucks.map((x) => (x.id === id ? { ...x, results: clean, returned } : x)) }, id);
}

export function saveCosts(s: State, id: string, costs: Omit<Cost, "id">[]): Outcome {
  if (!s.trucks.some((t) => t.id === id)) return fail("Ce camion n'existe plus.");
  const errors = costs.flatMap((c, i) => {
    if (!c.label.trim()) return [`Frais ${i + 1} : écrivez de quoi il s'agit.`];
    return c.amount > 0 ? [] : [`${c.label} : indiquez un montant supérieur à zéro.`];
  });
  if (errors.length) return fail(...errors);
  const list = costs.map((c) => ({ id: newId("f"), label: c.label.trim(), amount: r2(c.amount) }));
  return commit({ ...s, trucks: s.trucks.map((t) => (t.id === id ? { ...t, costs: list, costsDone: true } : t)) }, id);
}

/* ───────────── Lists ───────────── */

export function addProduct(s: State, name: string, form: Form): Outcome {
  const clean = name.trim();
  if (!clean) return fail("Écrivez le nom du produit.");
  if (s.products.some((p) => p.form === form && p.name.toLowerCase() === clean.toLowerCase())) return fail("Ce produit existe déjà.");
  const id = newId("p");
  return { ok: true, id, state: { ...s, products: [...s.products, { id, name: clean, form }] } };
}

export function addParty(s: State, kind: Kind, name: string, extra: string): Outcome {
  const clean = name.trim();
  if (!clean) return fail("Écrivez le nom.");
  const list: { name: string }[] = kind === "supplier" ? s.suppliers : s.sellers;
  if (list.some((p) => p.name.toLowerCase() === clean.toLowerCase())) return fail("Ce nom existe déjà.");
  const id = newId(kind === "supplier" ? "s" : "v");
  return {
    ok: true,
    id,
    state:
      kind === "supplier"
        ? { ...s, suppliers: [...s.suppliers, { id, name: clean, city: extra.trim() }] }
        : { ...s, sellers: [...s.sellers, { id, name: clean, plate: extra.trim() }] },
  };
}

export function addCustomer(s: State, name: string, city: string): Outcome {
  const clean = name.trim();
  if (!clean) return fail("Écrivez le nom du client.");
  if (s.customers.some((c) => c.name.toLowerCase() === clean.toLowerCase())) return fail("Ce client existe déjà.");
  const id = newId("k");
  return { ok: true, id, state: { ...s, customers: [...s.customers, { id, name: clean, city: city.trim() }] } };
}

/** Only unused items can be removed, so no history is lost. */
export function isUsed(s: State, id: string) {
  return (
    s.orders.some((o) => o.customerId === id) ||
    s.bons.some((b) => b.supplierId === id || b.lots.some((l) => l.productId === id)) ||
    s.trucks.some((t) => t.sellerId === id) ||
    s.payments.some((p) => p.partyId === id) ||
    s.crateReturns.some((r) => r.supplierId === id)
  );
}

export function removeItem(s: State, id: string): Outcome {
  if (isUsed(s, id)) return fail("Déjà utilisé : il ne peut pas être supprimé.");
  const keep = <T extends { id: string }>(list: T[]) => list.filter((x) => x.id !== id);
  return {
    ok: true,
    id,
    state: { ...s, products: keep(s.products), suppliers: keep(s.suppliers), sellers: keep(s.sellers), customers: keep(s.customers) },
  };
}

export const emptyState = (): State => ({
  products: [], suppliers: [], sellers: [], bons: [], trucks: [], payments: [], crateReturns: [], closings: [], customers: [], orders: [],
});

/* ───────────── Customer orders (sent with a truck) ───────────── */

/** Quantity ordered per product on a truck (crates, or kg), optionally without one order. */
export function ordered(s: State, truckId: string, except?: string) {
  const map = new Map<string, number>();
  for (const o of s.orders.filter((x) => x.truckId === truckId && x.id !== except))
    for (const l of o.lines) map.set(l.productId, r3((map.get(l.productId) ?? 0) + l.qty));
  return map;
}

export const orderTotal = (o: { lines: OrderLine[] }) => r2(sum(o.lines, (l) => l.qty * l.price));

/** What can still be ordered on a truck, per product (loaded − already ordered by others). */
export function orderable(s: State, t: Truck, except?: string) {
  const taken = ordered(s, t.id, except);
  return truckProducts(s, t).map((p) => ({ productId: p.productId, form: p.form, left: r3(p.qty - (taken.get(p.productId) ?? 0)) }));
}

/**
 * Fish to load for the orders ticked on a truck: from the order's own purchase first, then the oldest.
 * `short`: orders the stock of that day can't fill.
 */
export function orderLoads(available: Available[], orders: Order[]) {
  const taken = new Map<string, Load>();
  const perOrder = new Map<string, Load[]>();
  const short = new Set<string>();
  for (const o of orders) {
    const mine: Load[] = [];
    for (const l of o.lines) {
      const list = available
        .filter((a) => a.lot.productId === l.productId)
        .map((a) => {
          const t = taken.get(a.lot.id);
          return { ...a, left: r3(a.left - (t?.qty ?? 0)), cratesLeft: a.cratesLeft - (t?.crates ?? 0) };
        })
        .filter((a) => a.left > 0)
        .sort((x, y) => Number(y.bon.id === o.bonId) - Number(x.bon.id === o.bonId));
      const loads = suggestLoads(list, l.qty);
      if (r3(sum(loads, (x) => x.qty)) < l.qty) short.add(o.id);
      for (const x of loads) {
        const t = taken.get(x.lotId);
        taken.set(x.lotId, { lotId: x.lotId, qty: r3((t?.qty ?? 0) + x.qty), crates: (t?.crates ?? 0) + x.crates });
        mine.push(x);
      }
    }
    perOrder.set(o.id, mine);
  }
  return { taken, perOrder, short };
}

/** Orders still waiting for a truck. */
export const pendingOrders = (s: State) => s.orders.filter((o) => o.truckId === null);

/** Fish of a product not sent yet (all purchases, crates or kg). */
export function productLeft(s: State, productId: string, bonId?: string | null) {
  return r3(sum(s.bons.filter((b) => !bonId || b.id === bonId).flatMap((b) => b.lots.filter((l) => l.productId === productId)), (l) => lotStock(s, l).left));
}

/** Fish reserved by orders waiting for a truck, per product (optionally without some orders). */
export function reserved(s: State, except: string[] = []) {
  const map = new Map<string, number>();
  for (const o of pendingOrders(s).filter((x) => !except.includes(x.id)))
    for (const l of o.lines) map.set(l.productId, r3((map.get(l.productId) ?? 0) + l.qty));
  return map;
}

/** Orders waiting for a truck can't take more fish than what is still in stock. */
function reservationErrors(s: State) {
  return [...reserved(s)].flatMap(([productId, n]) => {
    const left = productLeft(s, productId);
    const p = s.products.find((x) => x.id === productId);
    return n > left
      ? [`${p?.name} : ${num(n)} ${p?.form === "kg" ? "kg" : "caisses"} sont réservés pour des commandes pas encore envoyées, il n'en reste que ${num(left)} en stock.`]
      : [];
  });
}

/** What can still be ordered from a purchase, per product (its fish left, minus other orders waiting). */
export function orderableFromBon(s: State, bon: Bon, except?: string) {
  const res = reserved(s, except ? [except] : []);
  const ids = [...new Set(bon.lots.map((l) => l.productId))];
  return ids.map((productId) => {
    const form = bon.lots.find((l) => l.productId === productId)!.form;
    const free = r3(productLeft(s, productId) - (res.get(productId) ?? 0));
    return { productId, form, left: Math.max(0, r3(Math.min(productLeft(s, productId, bon.id), free))) };
  });
}

export type OrderDraft = { id?: string; date: Day; bonId: string | null; truckId: string | null; customerId: string; lines: OrderLine[]; note: string };

export function saveOrder(s: State, d: OrderDraft): Outcome {
  const old = d.id ? s.orders.find((o) => o.id === d.id) : undefined;
  if (d.id && !old) return fail("Cette commande n'existe plus.");
  const truckId = old ? old.truckId : d.truckId;
  const t = truckId ? s.trucks.find((x) => x.id === truckId) : undefined;
  if (truckId && !t) return fail("Ce camion n'existe plus.");
  if (t && !truckEditable(s, t)) return fail("Le retour du camion est déjà saisi : les commandes ne peuvent plus changer.");
  const bon = d.bonId ? s.bons.find((b) => b.id === d.bonId) : undefined;
  if (!t && !bon) return fail("Choisissez l'achat ou le camion de cette commande.");
  const errors: string[] = [];
  if (!s.customers.some((c) => c.id === d.customerId)) errors.push("Choisissez un client.");
  if (d.lines.length === 0) errors.push("Ajoutez au moins un produit.");
  if (new Set(d.lines.map((l) => l.productId)).size !== d.lines.length) errors.push("Le même produit est deux fois dans la commande.");
  const room = t ? orderable(s, t, old?.id) : orderableFromBon(s, bon!, old?.id);
  d.lines.forEach((l, i) => {
    const p = s.products.find((x) => x.id === l.productId);
    const n = `Produit ${i + 1}${p ? ` (${p.name})` : ""}`;
    const r = room.find((x) => x.productId === l.productId);
    if (!p || !r) return errors.push(`${n} : choisissez un produit ${t ? "chargé dans ce camion" : "de cet achat"}.`);
    const unit = p.form === "kg" ? "kg" : "caisses";
    if (!(l.qty > 0)) errors.push(`${n} : indiquez la quantité.`);
    else if (p.form === "crate" && !Number.isInteger(l.qty)) errors.push(`${n} : indiquez un nombre entier de caisses.`);
    else if (r3(l.qty) > r.left) errors.push(`${n} : il ne reste que ${num(r.left)} ${unit} à commander ${t ? "dans ce camion" : "dans cet achat"}.`);
    if (!(l.price > 0)) errors.push(`${n} : indiquez le prix ${p.form === "kg" ? "du kilo" : "de la caisse"}.`);
  });
  if (errors.length) return fail(...errors);
  const order: Order = {
    id: old?.id ?? newId("o"),
    number: old?.number ?? nextNumber("CMD", s.orders),
    date: old?.date ?? d.date,
    bonId: old?.bonId ?? d.bonId,
    truckId,
    customerId: d.customerId,
    lines: d.lines.map((l) => ({ productId: l.productId, qty: r3(l.qty), price: r2(l.price) })),
    note: d.note.trim(),
  };
  return commit({ ...s, orders: old ? s.orders.map((o) => (o.id === order.id ? order : o)) : [...s.orders, order] }, order.id);
}

export function deleteOrder(s: State, id: string): Outcome {
  const o = s.orders.find((x) => x.id === id);
  if (!o) return fail("Cette commande n'existe plus.");
  const t = o.truckId ? s.trucks.find((x) => x.id === o.truckId) : undefined;
  if (t && !truckEditable(s, t)) return fail("Le retour du camion est déjà saisi : cette commande ne peut plus être supprimée.");
  return { ok: true, id, state: { ...s, orders: s.orders.filter((x) => x.id !== id) } };
}
