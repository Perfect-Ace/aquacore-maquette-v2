import { addDays } from "../lib/format.ts";
import * as L from "./logic.ts";
import type { Day, Outcome, State } from "./types.ts";

/** Schematic positions (not a real map) on a 400 × 300 board. */
export const PORT = { name: "Port d'Agadir", x: 78, y: 262 };
export const CITIES = [
  { name: "Casablanca", x: 198, y: 119 },
  { name: "Marrakech", x: 173, y: 208 },
  { name: "Tétouan", x: 322, y: 34 },
  { name: "Fès", x: 345, y: 102 },
  { name: "Béni Mellal", x: 271, y: 179 },
];

/** Bump to wipe what browsers saved from older example data. */
export const DATA_VERSION = 7;

const PRODUCTS = [
  { id: "merlang", name: "Merlan (G)", form: "crate" },
  { id: "merlanp", name: "Merlan (P)", form: "crate" },
  { id: "calamar", name: "Calamar", form: "crate" },
  { id: "sardine", name: "Sardine", form: "kg" },
] as const;

/**
 * A small, simple example (round numbers), built with the app's own rules:
 *   J-10 … J-4  last week: one purchase a day, Youssef and Ibrahim each take a truck, all entered;
 *               every account closed twice (J-7 and J-4)
 *   J-3  a normal day: bought, sent in 2 trucks, everything entered
 *   J-2  bought, but kept for the next day
 *   J-1  in progress: one truck mixes the fish of J-2 and J-1; a return and costs are missing
 *        customer orders: Restaurant Le Port (J-3, delivered) and Poissonnerie Atlas (J-1, on the road)
 *   J    customer order from today's purchase (50 kg of sardine), waiting for a truck
 *   J    just bought, ready to load
 */
export function demoState(today: Day): State {
  let s: State = {
    ...L.emptyState(),
    version: DATA_VERSION,
    products: PRODUCTS.map(({ id, name, form }) => ({ id, name, form })),
    suppliers: [
      { id: "sup1", name: "Mareyeur Ben Salah", city: "Agadir" },
      { id: "sup2", name: "Pêcheries du Sud", city: "Tan-Tan" },
    ],
    sellers: [
      { id: "youssef", name: "Youssef", plate: "18842-B-33" },
      { id: "ibrahim", name: "Ibrahim", plate: "50217-A-33" },
    ],
    customers: [
      { id: "atlas", name: "Poissonnerie Atlas", city: "Fès" },
      { id: "leport", name: "Restaurant Le Port", city: "Casablanca" },
    ],
  };
  const run = (o: Outcome) => {
    if (!o.ok) throw new Error(`Données d'exemple : ${o.errors.join(" / ")}`);
    s = o.state;
    return o.id;
  };

  /** lines: [product, quantity (crates or kg), price, crates for kg] */
  const buy = (date: Day, supplierId: string, lines: [string, number, number, number?][]) => {
    const id = run(
      L.saveBon(
        s,
        {
          supplierId,
          date,
          lines: lines.map(([productId, qty, price, crates = 0]) => ({
            productId, qty, price, crates, form: PRODUCTS.find((p) => p.id === productId)!.form,
          })),
        },
        today,
      ),
    );
    return s.bons.find((b) => b.id === id)!.lots;
  };
  /** loads: [lot, quantity, crates for kg] */
  const send = (date: Day, sellerId: string, city: string, loads: [string, number, number?][]) =>
    run(L.saveTruck(s, { date, sellerId, city, loads: loads.map(([lotId, qty, crates = qty]) => ({ lotId, qty, crates })) }, today));
  /** results: product → [selling price per crate or kg, thrown away] */
  const back = (id: string, results: Record<string, [number, number]>, returned: number | null) =>
    run(L.saveReturn(s, id, Object.fromEntries(Object.entries(results).map(([k, [price, lost]]) => [k, { price, lost }])), returned));
  const spend = (id: string, diesel: number, rental: number) =>
    run(L.saveCosts(s, id, [{ label: "Gasoil", amount: diesel }, { label: "Location du camion", amount: rental }]));

  /* ── Last week (J-10 … J-4): finished days, one purchase and two trucks each ── */
  type Plan = { city: string; take: number[]; price: number[]; lost: number[]; returned: number; costs: [number, number] };
  type Week = { day: number; sup: string; lines: [string, number, number, number?][]; y: Plan; i: Plan };
  // take: per purchase line, crates (or kg for sardine, its crates follow the weight)
  const week: Week[] = [
    { day: -10, sup: "sup1", lines: [["merlang", 30, 300], ["sardine", 200, 9, 20]],
      y: { city: "Casablanca", take: [18, 100], price: [440, 14], lost: [0, 0], returned: 28, costs: [800, 500] },
      i: { city: "Marrakech", take: [12, 100], price: [420, 13], lost: [1, 10], returned: 22, costs: [800, 500] } },
    { day: -9, sup: "sup2", lines: [["merlanp", 30, 200], ["calamar", 10, 520]],
      y: { city: "Casablanca", take: [15, 6], price: [300, 740], lost: [1, 0], returned: 21, costs: [800, 500] },
      i: { city: "Tétouan", take: [15, 4], price: [280, 720], lost: [2, 0], returned: 19, costs: [1000, 600] } },
    { day: -8, sup: "sup1", lines: [["merlang", 35, 310]],
      y: { city: "Fès", take: [20], price: [460], lost: [0], returned: 20, costs: [1000, 600] },
      i: { city: "Marrakech", take: [15], price: [440], lost: [1], returned: 15, costs: [800, 500] } },
    { day: -7, sup: "sup2", lines: [["sardine", 400, 8.5, 40], ["merlanp", 20, 190]],
      y: { city: "Casablanca", take: [200, 10], price: [13.5, 290], lost: [0, 0], returned: 30, costs: [800, 500] },
      i: { city: "Tétouan", take: [200, 10], price: [13, 270], lost: [10, 1], returned: 30, costs: [1000, 600] } },
    { day: -6, sup: "sup1", lines: [["merlang", 40, 300], ["calamar", 12, 510]],
      y: { city: "Casablanca", take: [25, 6], price: [450, 740], lost: [0, 0], returned: 31, costs: [800, 500] },
      i: { city: "Fès", take: [15, 6], price: [440, 730], lost: [0, 1], returned: 21, costs: [1000, 600] } },
    { day: -5, sup: "sup2", lines: [["merlanp", 30, 205]],
      y: { city: "Marrakech", take: [15], price: [290], lost: [0], returned: 15, costs: [800, 500] },
      i: { city: "Tétouan", take: [15], price: [260], lost: [5], returned: 15, costs: [1000, 600] } }, // loss: 5 crates thrown away
    { day: -4, sup: "sup1", lines: [["merlang", 30, 320], ["sardine", 300, 9, 30]],
      y: { city: "Casablanca", take: [18, 150], price: [470, 14], lost: [0, 0], returned: 33, costs: [800, 500] },
      i: { city: "Marrakech", take: [12, 150], price: [450, 13], lost: [0, 10], returned: 27, costs: [800, 500] } },
  ];
  for (const w of week) {
    const date = addDays(today, w.day);
    const lots = buy(date, w.sup, w.lines);
    for (const [seller, t] of [["youssef", w.y], ["ibrahim", w.i]] as const) {
      const loads = lots.map((lot, k): [string, number, number?] =>
        lot.form === "kg" ? [lot.id, t.take[k]!, (t.take[k]! / lot.qty) * lot.crates] : [lot.id, t.take[k]!],
      );
      const id = send(date, seller, t.city, loads);
      back(id, Object.fromEntries(lots.map((lot, k) => [lot.productId, [t.price[k]!, t.lost[k]!]])), t.returned);
      spend(id, ...t.costs);
    }
  }
  // Paid bit by bit during the week, and empty crates given back.
  run(L.addPayment(s, { kind: "supplier", partyId: "sup1", date: addDays(today, -7), amount: 15000, method: "virement", note: "" }, today));
  run(L.addPayment(s, { kind: "supplier", partyId: "sup2", date: addDays(today, -7), amount: 10000, method: "especes", note: "" }, today));
  run(L.addPayment(s, { kind: "supplier", partyId: "sup2", date: addDays(today, -4), amount: 10000, method: "especes", note: "" }, today));
  run(L.addPayment(s, { kind: "seller", partyId: "youssef", date: addDays(today, -7), amount: 20000, method: "especes", note: "" }, today));
  run(L.addPayment(s, { kind: "seller", partyId: "ibrahim", date: addDays(today, -7), amount: 15000, method: "especes", note: "" }, today));
  run(L.addPayment(s, { kind: "seller", partyId: "ibrahim", date: addDays(today, -4), amount: 10000, method: "especes", note: "" }, today));
  run(L.addCrateReturn(s, { supplierId: "sup1", date: addDays(today, -6), crates: 80, note: "" }, today));
  run(L.addCrateReturn(s, { supplierId: "sup2", date: addDays(today, -5), crates: 60, note: "" }, today));
  // Two seasons already closed for every account: J-10 … J-7, then J-6 … J-4.
  for (const d of [-7, -4])
    for (const [kind, id] of [["supplier", "sup1"], ["supplier", "sup2"], ["seller", "youssef"], ["seller", "ibrahim"]] as const)
      run(L.closeAccount(s, kind, id, addDays(today, d), today));

  /* ── J-3: a normal day ── */
  const d3 = addDays(today, -3);
  // 40 × 300 + 300 kg × 9 = 14,700 DH, 70 crates
  const [a1, a2] = buy(d3, "sup1", [["merlang", 40, 300], ["sardine", 300, 9, 30]]);
  const y3 = send(d3, "youssef", "Casablanca", [[a1!.id, 25], [a2!.id, 150, 15]]);
  const i3 = send(d3, "ibrahim", "Marrakech", [[a1!.id, 15], [a2!.id, 150, 15]]);
  // A restaurant ordered 5 crates delivered by Youssef (same price as the market: the gain stays the same).
  run(L.saveOrder(s, { date: d3, bonId: null, truckId: y3!, customerId: "leport", lines: [{ productId: "merlang", qty: 5, price: 450 }], note: "" }));
  back(y3, { merlang: [450, 0], sardine: [14, 0] }, 40); // 25 × 450 + 150 × 14 = 13,350
  back(i3, { merlang: [430, 1], sardine: [13, 10] }, 29); // 14 × 430 + 140 × 13 = 7,840 · 1 crate missing
  spend(y3, 1200, 800);
  spend(i3, 1000, 700);

  /* ── J-2: bought, kept for the next day ── */
  const d2 = addDays(today, -2);
  const [b1] = buy(d2, "sup2", [["merlanp", 20, 200]]); // 4,000 DH

  /* ── J-1: in progress ── */
  const d1 = addDays(today, -1);
  const [c1, c2] = buy(d1, "sup1", [["merlanp", 30, 210], ["calamar", 10, 520]]); // 6,300 + 5,200
  // Youssef takes the 20 crates of J-2 with 10 of J-1: a mixed truck.
  const y1 = send(d1, "youssef", "Casablanca", [[b1!.id, 20], [c1!.id, 10], [c2!.id, 10]]);
  const i1 = send(d1, "ibrahim", "Fès", [[c1!.id, 20]]);
  // A shop in Fès ordered 8 crates on Ibrahim's truck (its quote can be opened as a PDF).
  run(L.saveOrder(s, { date: d1, bonId: null, truckId: i1!, customerId: "atlas", lines: [{ productId: "merlanp", qty: 8, price: 290 }], note: "Livraison avant 7 h" }));
  back(y1, { merlanp: [300, 2], calamar: [700, 0] }, 40); // 28 × 300 + 10 × 700 = 15,400 · costs still to enter
  spend(i1, 1300, 900); // return still to enter

  /* ── Today: ready to load (3.5 crates paid → 4 real crates) ── */
  const [, todaySardine] = buy(today, "sup2", [["merlang", 22.5, 310], ["sardine", 200, 9.5, 20]]);
  // Restaurant Le Port wants 50 kg of today's sardine: the quote is made, it waits for a truck.
  run(L.saveOrder(s, { date: today, bonId: s.bons.find((b) => b.lots.some((l) => l.id === todaySardine!.id))!.id, truckId: null, customerId: "leport", lines: [{ productId: "sardine", qty: 50, price: 14 }], note: "" }));

  /* ── Payments and empty crates ── */
  run(L.addPayment(s, { kind: "supplier", partyId: "sup1", date: d2, amount: 10000, method: "virement", note: "" }, today));
  run(L.addPayment(s, { kind: "seller", partyId: "youssef", date: d2, amount: 10000, method: "especes", note: "" }, today));
  run(L.addCrateReturn(s, { supplierId: "sup1", date: d1, crates: 60, note: "" }, today));
  return s;
}
