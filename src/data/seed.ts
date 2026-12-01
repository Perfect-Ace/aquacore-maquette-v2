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

const PRODUCTS = [
  { id: "merlang", name: "Merlan (G)", form: "crate", buy: 320 },
  { id: "merlanp", name: "Merlan (P)", form: "crate", buy: 210 },
  { id: "calamar", name: "Calamar", form: "crate", buy: 540 },
  { id: "sole", name: "Sole", form: "crate", buy: 610 },
  { id: "sardine", name: "Sardine", form: "kg", buy: 9 },
  { id: "crevette", name: "Crevette", form: "kg", buy: 58 },
] as const;

/**
 * Example data, built with the app's own rules (an impossible entry would throw).
 * A few weeks of finished days for the analysis, then easy-to-read recent days:
 *   J-4  a normal, finished day
 *   J-3  bought but not sent that day
 *   J-2  a truck mixing the fish of J-3 and J-2
 *   J-1  in progress: money missing for one truck, costs for the other
 *   J    just bought, ready to load
 */
export function demoState(today: Day): State {
  let s: State = {
    ...L.emptyState(),
    products: PRODUCTS.map(({ id, name, form }) => ({ id, name, form })),
    suppliers: [
      { id: "sup1", name: "Mareyeur Ben Salah", city: "Agadir" },
      { id: "sup2", name: "Pêcheries du Sud", city: "Tan-Tan" },
      { id: "sup3", name: "Marée Atlantique", city: "Sidi Ifni" },
    ],
    sellers: [
      { id: "youssef", name: "Youssef", plate: "18842-B-33" },
      { id: "ibrahim", name: "Ibrahim", plate: "50217-A-33" },
      { id: "hassan", name: "Hassan", plate: "34521-A-33" },
      { id: "rachid", name: "Rachid", plate: "27605-D-33" },
    ],
  };
  const run = (o: Outcome) => {
    if (!o.ok) throw new Error(`Données d'exemple : ${o.errors.join(" / ")}`);
    s = o.state;
    return o.id;
  };

  // Small repeatable random generator: the same example every time.
  let seed = 20261;
  const rnd = (a: number, b: number) => {
    seed = (seed * 16807) % 2147483647;
    return a + (seed / 2147483647) * (b - a);
  };
  const int = (a: number, b: number) => Math.round(rnd(a, b));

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
  const send = (date: Day, sellerId: string, city: string, loads: [string, number, number?][]) =>
    run(L.saveTruck(s, { date, sellerId, city, loads: loads.map(([lotId, qty, crates = qty]) => ({ lotId, qty, crates })) }, today));
  const crateCount = (id: string) => s.trucks.find((t) => t.id === id)!.loads.reduce((a, l) => a + l.crates, 0);
  const back = (id: string, results: Record<string, [number, number]>, missing = 0) =>
    run(L.saveReturn(s, id, Object.fromEntries(Object.entries(results).map(([k, [total, lost]]) => [k, { total, lost }])), crateCount(id) - missing));
  const spend = (id: string, diesel: number, rental: number, ice: number) =>
    run(
      L.saveCosts(s, id, [
        { label: "Gasoil", amount: diesel },
        { label: "Location du camion", amount: rental },
        { label: "Glace", amount: ice },
      ]),
    );

  /* ── Finished days, for the analysis ── */
  const sellers = ["youssef", "ibrahim", "hassan", "rachid"];
  const market: Record<string, number> = { Casablanca: 1.54, Marrakech: 1.44, Tétouan: 1.5, Fès: 1.58, "Béni Mellal": 1.4 };
  let turn = 0;
  for (let d = 26; d >= 6; d -= 2) {
    const date = addDays(today, -d);
    const picks = [PRODUCTS[turn % 2 ? 0 : 1]!, PRODUCTS[2 + (turn % 2)]!, PRODUCTS[4 + (turn % 2)]!];
    const lots = buy(
      date,
      `sup${(turn % 3) + 1}`,
      picks.map((p) => {
        const price = Math.round(p.buy * rnd(0.9, 1.12));
        if (p.form === "crate") return [p.id, int(26, 54), price];
        const boxes = int(24, 40);
        return [p.id, boxes * (p.id === "sardine" ? 11 : 8), price, boxes];
      }),
    );
    const cities = [CITIES[turn % 5]!.name, CITIES[(turn + 2) % 5]!.name];
    const ids = cities.map((city, k) =>
      send(
        date,
        sellers[(turn * 2 + k) % 4]!,
        city,
        lots.map((lot) => {
          const first = Math.round(lot.crates * 0.55);
          const boxes = k === 0 ? first : lot.crates - first;
          return [lot.id, lot.form === "crate" ? boxes : boxes * (lot.qty / lot.crates), boxes];
        }),
      ),
    );
    const trend = rnd(0.86, 1.1); // the market goes up and down from day to day
    ids.forEach((id, k) => {
      const city = cities[k]!;
      const results: Record<string, [number, number]> = {};
      for (const p of L.truckProducts(s, s.trucks.find((t) => t.id === id)!)) {
        // Easy to spot in the analysis: too much small Merlan is sent to Tétouan and Béni Mellal.
        const weak = p.productId === "merlanp" && (city === "Tétouan" || city === "Béni Mellal");
        const rate = weak ? rnd(0.22, 0.34) : rnd(0, 0.06);
        const lost = Math.round(p.qty * rate);
        const unit = PRODUCTS.find((x) => x.id === p.productId)!.buy * market[city]! * trend * rnd(0.96, 1.05);
        results[p.productId] = [Math.round(((p.qty - lost) * unit) / 10) * 10, lost];
      }
      back(id, results, rnd(0, 1) > 0.75 ? 1 : 0);
      spend(id, int(18, 30) * 100, int(11, 18) * 100, int(2, 5) * 100);
    });
    turn++;
  }

  /* ── J-4: a normal day, with one loss ── */
  const normal = addDays(today, -4);
  const [n1, n2, n3] = buy(normal, "sup1", [["merlang", 39.5, 300], ["calamar", 20, 520], ["sardine", 600, 9, 60]]);
  const n4 = send(normal, "youssef", "Casablanca", [[n1!.id, 25], [n2!.id, 12], [n3!.id, 350, 35]]);
  const n5 = send(normal, "ibrahim", "Tétouan", [[n1!.id, 15], [n2!.id, 8], [n3!.id, 250, 25]]);
  back(n4, { merlang: [11500, 0], calamar: [9100, 0], sardine: [4900, 0] });
  back(n5, { merlang: [4800, 3], calamar: [5900, 0], sardine: [3300, 20] }, 2);
  spend(n4, 2200, 1300, 300);
  spend(n5, 2500, 1500, 300);

  /* ── J-3 bought and kept, J-2 mixed in a truck ── */
  const kept = addDays(today, -3);
  const mixed = addDays(today, -2);
  const [k1] = buy(kept, "sup2", [["merlang", 30, 350]]);
  const [m1] = buy(mixed, "sup2", [["merlang", 60, 260]]);
  const casa = send(mixed, "hassan", "Casablanca", [[k1!.id, 30], [m1!.id, 30]]);
  const kech = send(mixed, "rachid", "Marrakech", [[m1!.id, 30]]);
  back(casa, { merlang: [24600, 0] });
  back(kech, { merlang: [12000, 2] });
  spend(casa, 1700, 1000, 300);
  spend(kech, 900, 700, 200);

  /* ── J-1: in progress, two suppliers ── */
  const open = addDays(today, -1);
  const [o1, o2] = buy(open, "sup1", [["merlanp", 48, 200], ["sole", 14, 600]]);
  const [o3] = buy(open, "sup3", [["sardine", 440, 9.5, 40]]);
  const o4 = send(open, "youssef", "Casablanca", [[o1!.id, 28], [o2!.id, 8], [o3!.id, 220, 20]]);
  const o5 = send(open, "ibrahim", "Fès", [[o1!.id, 20], [o2!.id, 6], [o3!.id, 220, 20]]);
  back(o4, { merlanp: [8100, 1], sole: [7000, 0], sardine: [2900, 0] });
  spend(o5, 3200, 1900, 400);

  /* ── Today: ready to load ── */
  buy(today, "sup2", [["merlang", 22.5, 310], ["crevette", 120, 56, 15]]);
  buy(today, "sup3", [["merlang", 18, 335]]);

  /* ── Payments bit by bit, crates given back, and one past closing ── */
  const cut = addDays(today, -15);
  const steps = [22, 16, 10, 4].map((d) => addDays(today, -d));
  const settle = (dates: Day[]) => {
    for (const date of dates) {
      const since = addDays(date, -7);
      for (const sup of s.suppliers) {
        const due = L.summarize(s, "supplier", sup.id, null, date);
        const amount = Math.floor((due.money * 0.55) / 1000) * 1000;
        if (amount > 0)
          run(L.addPayment(s, { kind: "supplier", partyId: sup.id, date, amount, method: amount > 20000 ? "virement" : "especes", note: "" }, today));
        const returned = Math.floor(due.crates * 0.6);
        const free = s.trucks.filter((t) => t.date <= since && t.returned !== null).reduce((a, t) => a + t.returned!, 0) - s.crateReturns.reduce((a, r) => a + r.crates, 0);
        const give = Math.min(returned, free);
        if (give > 0) run(L.addCrateReturn(s, { supplierId: sup.id, date, crates: give, note: "" }, today));
      }
      for (const v of s.sellers) {
        const due = L.summarize(s, "seller", v.id, null, date).money;
        const amount = Math.floor((due * 0.7) / 1000) * 1000;
        if (amount > 0) run(L.addPayment(s, { kind: "seller", partyId: v.id, date, amount, method: "especes", note: "" }, today));
      }
    }
  };
  settle(steps.filter((d) => d <= cut));
  run(L.closeAccount(s, "supplier", "sup1", cut, today));
  run(L.closeAccount(s, "seller", "youssef", cut, today));
  settle(steps.filter((d) => d > cut));
  return s;
}
