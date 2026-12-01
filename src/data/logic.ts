/**
 * Business rules of the maquette: pure functions, no React, no storage.
 * Tested in logic.test.ts with the examples from NOTES.md.
 */
import type {
  Bon, Closing, Cost, CrateReturn, Day, Form, Kind, Load, Lot, Outcome, Payment, ProductResult, State, Summary, Truck,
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
      p = { productId: lot.productId, form: lot.form, qty: 0, crates: 0, total: r?.total ?? null, lost: r?.lost ?? 0, avg: null, real: null, fishCost: 0, sources: [] };
      map.set(lot.productId, p);
    }
    p.qty = r3(p.qty + load.qty);
    p.crates += load.crates;
    p.fishCost += load.qty * unitCost(lot);
    p.sources.push({ bon, lot, load });
  }
  for (const p of map.values()) {
    if (p.total === null) continue;
    const sold = r3(p.qty - p.lost);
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
  const errors: string[] = [];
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
  if (!(p.amount > 0)) errors.push("Indiquez un montant supérieur à zéro.");
  if (!isDay(p.date) || p.date > today) errors.push("Choisissez une date, au plus tard aujourd'hui.");
  else if (isLocked(s, p.kind, p.partyId, p.date)) errors.push(LOCKED);
  if (errors.length) return fail(...errors);
  const payment = { ...p, amount: r2(p.amount), id: newId("pa") };
  return commit({ ...s, payments: [...s.payments, payment] }, payment.id);
}

export function addCrateReturn(s: State, r: Omit<CrateReturn, "id">, today: Day): Outcome {
  const errors: string[] = [];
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
    const n = `Ligne ${i + 1}`;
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
  const started = t.returned !== null || Object.values(t.results).some((r) => r.total !== null || r.lost > 0);
  return !started && !isLocked(s, "seller", t.sellerId, t.date);
}

export type TruckDraft = { id?: string; date: Day; sellerId: string; city: string; loads: Load[] };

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
  if (errors.length) return fail(...errors);

  const base = old ?? { id: newId("t"), number: nextNumber("C", s.trucks), results: {}, returned: null, costs: [], costsDone: false };
  const loads = d.loads.map((l) => {
    const { lot } = findLot(s, l.lotId);
    return { lotId: l.lotId, qty: r3(l.qty), crates: lot.form === "crate" ? l.qty : l.crates };
  });
  const truck: Truck = { ...base, date: d.date, sellerId: d.sellerId, city: d.city, loads, results: {} };
  return commit({ ...s, trucks: old ? s.trucks.map((t) => (t.id === truck.id ? truck : t)) : [...s.trucks, truck] }, truck.id);
}

export function deleteTruck(s: State, id: string): Outcome {
  const t = s.trucks.find((x) => x.id === id);
  if (!t) return fail("Ce camion n'existe plus.");
  if (!truckEditable(s, t)) return fail("Le retour est déjà saisi : ce camion ne peut plus être supprimé.");
  return commit({ ...s, trucks: s.trucks.filter((x) => x.id !== id) }, id);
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
    const r = results[p.productId] ?? { total: null, lost: 0 };
    // Selling below the purchase price is normal (market price): never blocked.
    if (r.total !== null && !(r.total >= 0)) errors.push(`${name} : montant invalide.`);
    if (!(r.lost >= 0)) errors.push(`${name} : quantité perdue invalide.`);
    else if (r3(r.lost) > p.qty) errors.push(`${name} : perdu plus que la quantité envoyée (${num(p.qty)}).`);
    else if (r3(r.lost) === p.qty && (r.total ?? 0) > 0) errors.push(`${name} : tout est perdu, il ne peut pas y avoir d'argent.`);
    clean[p.productId] = { total: r.total === null ? null : r2(r.total), lost: r3(r.lost) };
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

/** Only unused items can be removed, so no history is lost. */
export function isUsed(s: State, id: string) {
  return (
    s.bons.some((b) => b.supplierId === id || b.lots.some((l) => l.productId === id)) ||
    s.trucks.some((t) => t.sellerId === id) ||
    s.payments.some((p) => p.partyId === id) ||
    s.crateReturns.some((r) => r.supplierId === id)
  );
}

export function removeItem(s: State, id: string): Outcome {
  if (isUsed(s, id)) return fail("Déjà utilisé : il ne peut pas être supprimé.");
  const keep = <T extends { id: string }>(list: T[]) => list.filter((x) => x.id !== id);
  return { ok: true, id, state: { ...s, products: keep(s.products), suppliers: keep(s.suppliers), sellers: keep(s.sellers) } };
}

export const emptyState = (): State => ({
  products: [], suppliers: [], sellers: [], bons: [], trucks: [], payments: [], crateReturns: [], closings: [],
});
