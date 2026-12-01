import assert from "node:assert/strict";
import { test } from "node:test";
import * as L from "./logic.ts";
import type { Form, Outcome, State } from "./types.ts";

const TODAY = "2026-12-31";
const ok = (o: Outcome) => {
  assert.ok(o.ok, o.ok ? "" : o.errors.join(" / "));
  return o;
};
const refused = (o: Outcome, pattern: RegExp) => {
  assert.ok(!o.ok, "should have been refused");
  assert.match(o.errors.join(" / "), pattern);
};

/** Small helper that chains changes, like the app does. */
function world() {
  let s: State = {
    ...L.emptyState(),
    products: [
      { id: "merlan", name: "Merlan (G)", form: "crate" },
      { id: "sardine", name: "Sardine", form: "kg" },
    ],
    suppliers: [{ id: "A", name: "A", city: "" }, { id: "B", name: "B", city: "" }],
    sellers: [{ id: "youssef", name: "Youssef", plate: "" }, { id: "ibrahim", name: "Ibrahim", plate: "" }],
  };
  const run = (o: Outcome) => {
    s = ok(o).state;
    return o.ok ? o.id : "";
  };
  return {
    get s() {
      return s;
    },
    run,
    bon(date: string, lines: [string, number, number, number?][], supplierId = "A") {
      return run(
        L.saveBon(s, { supplierId, date, lines: lines.map(([productId, qty, price, crates = 0]) => ({ productId, form: "crate" as Form, qty, price, crates })) }, TODAY),
      );
    },
    lot: (bonId: string, i = 0) => s.bons.find((b) => b.id === bonId)!.lots[i]!,
    truck(date: string, sellerId: string, city: string, loads: [string, number, number?][]) {
      return run(L.saveTruck(s, { date, sellerId, city, loads: loads.map(([lotId, qty, crates = qty]) => ({ lotId, qty, crates })) }, TODAY));
    },
    back(id: string, results: Record<string, [number | null, number]>, returned: number | null) {
      return run(L.saveReturn(s, id, Object.fromEntries(Object.entries(results).map(([k, [total, lost]]) => [k, { total, lost }])), returned));
    },
    costs: (id: string, ...amounts: number[]) => run(L.saveCosts(s, id, amounts.map((amount) => ({ label: "Gasoil", amount })))),
    stats: (bonId: string) => L.bonStats(s, s.bons.find((b) => b.id === bonId)!),
    truckStats: (id: string) => L.truckStats(s, s.trucks.find((t) => t.id === id)!),
  };
}

test("bon: 3.5 crates at 45 = 157.50 and 4 real crates; 50 kg at 10 = 500 with typed crates", () => {
  const w = world();
  const b = w.bon("2026-12-01", [["merlan", 3.5, 45], ["sardine", 50, 10, 5]]);
  const st = w.stats(b);
  assert.equal(L.lotAmount(w.lot(b)), 157.5);
  assert.equal(w.lot(b).crates, 4);
  assert.equal(st.amount, 657.5);
  assert.equal(st.crates, 9);
  assert.equal(L.unitCost(w.lot(b)), 39.375);
  assert.deepEqual([3, 3.1, 3.5, 4].map(L.realCrates), [3, 4, 4, 4]);
});

test("bon: required fields, and a free line joins the product list only once", () => {
  const w = world();
  refused(L.saveBon(w.s, { supplierId: "", date: "", lines: [] }, TODAY), /fournisseur.*date.*marchandise/);
  refused(L.saveBon(w.s, { supplierId: "A", date: "2027-01-01", lines: [] }, TODAY), /futur/);
  refused(
    L.saveBon(w.s, { supplierId: "A", date: "2026-12-01", lines: [{ productId: "sardine", form: "kg", qty: 50, price: 10, crates: 0 }] }, TODAY),
    /combien de caisses/,
  );
  const line = { productId: "", newName: "Espadon", form: "kg" as Form, qty: 10, price: 60, crates: 1 };
  w.run(L.saveBon(w.s, { supplierId: "A", date: "2026-12-01", lines: [line] }, TODAY));
  w.run(L.saveBon(w.s, { supplierId: "A", date: "2026-12-02", lines: [{ ...line, newName: " espadon " }] }, TODAY));
  assert.equal(w.s.products.filter((p) => p.name === "Espadon").length, 1);
});

test("averages: total ÷ sent on the sale, total ÷ sold in the analysis", () => {
  const w = world();
  const b = w.bon("2026-12-01", [["merlan", 150, 40], ["sardine", 50, 10, 5]]);
  const t = w.truck("2026-12-01", "youssef", "Casablanca", [[w.lot(b).id, 150], [w.lot(b, 1).id, 50, 5]]);
  w.back(t, { merlan: [10000, 50], sardine: [1000, 10] }, 155);
  const [m, k] = w.truckStats(t).products;
  assert.equal(L.r2(m!.avg!), 66.67);
  assert.equal(m!.real, 100);
  assert.equal(k!.avg, 20);
  assert.equal(k!.real, 25);
});

test("3.5 crates bought are 4 crates sold: 3,000 ÷ 4 = 750", () => {
  const w = world();
  const b = w.bon("2026-12-01", [["merlan", 3.5, 45]]);
  const t = w.truck("2026-12-01", "youssef", "Casablanca", [[w.lot(b).id, 4]]);
  w.back(t, { merlan: [3000, 0] }, 4);
  assert.equal(w.truckStats(t).products[0]!.avg, 750);
  assert.equal(w.stats(b).beforeCosts, 2842.5);
});

test("27/28: each purchase keeps its own result (+100 and +700)", () => {
  const w = world();
  const b27 = w.bon("2026-12-27", [["merlan", 10, 50]]);
  const b28 = w.bon("2026-12-28", [["merlan", 20, 30]]);
  assert.equal(w.stats(b27).stockValue, 500);
  assert.equal(w.stats(b27).gain, null, "unsent fish is not a loss");
  // Oldest first: 20 crates = 10 of the 27th + 10 of the 28th.
  const loads = L.suggestLoads(L.miniStock(w.s, "2026-12-28"), 20);
  assert.deepEqual(loads.map((l) => l.qty), [10, 10]);
  assert.equal(loads[0]!.lotId, w.lot(b27).id);
  const casa = w.truck("2026-12-28", "youssef", "Casablanca", loads.map((l) => [l.lotId, l.qty]));
  const kech = w.truck("2026-12-28", "ibrahim", "Marrakech", [[w.lot(b28).id, 10]]);
  w.back(casa, { merlan: [1200, 0] }, 20);
  w.back(kech, { merlan: [700, 0] }, 10);
  assert.equal(w.stats(b27).beforeCosts, 100);
  assert.equal(w.stats(b28).beforeCosts, 700);
  assert.equal(w.stats(b27).gain, null, "costs are still missing");
  w.costs(casa);
  w.costs(kech);
  assert.equal(L.dayStats(w.s, "2026-12-27").gain, 100);
  assert.equal(L.dayStats(w.s, "2026-12-28").gain, 700);
  assert.equal(w.stats(b27).estimated, true);
  assert.equal(L.dayStats(w.s, "2026-12-27").departures.length, 0);
  assert.equal(L.dayStats(w.s, "2026-12-27").later.length, 1);
});

test("two purchases mixed in two trucks, with costs: 190 + 110 = 300", () => {
  const w = world();
  const b23 = w.bon("2026-12-23", [["merlan", 10, 10]]);
  const b24 = w.bon("2026-12-24", [["merlan", 10, 20]]);
  const casa = w.truck("2026-12-24", "youssef", "Casablanca", [[w.lot(b23).id, 6], [w.lot(b24).id, 4]]);
  const tet = w.truck("2026-12-25", "ibrahim", "Tétouan", [[w.lot(b23).id, 4], [w.lot(b24).id, 6]]);
  w.back(casa, { merlan: [300, 0] }, 10);
  w.back(tet, { merlan: [400, 0] }, 10);
  w.costs(casa, 50);
  w.costs(tet, 50);
  assert.equal(w.stats(b23).gain, 190);
  assert.equal(w.stats(b24).gain, 110);
  assert.equal(w.truckStats(casa).gain! + w.truckStats(tet).gain!, 300);
});

test("why money was lost: price, thrown-away fish and costs add up to the result", () => {
  const run = (total: number, lost: number, cost: number) => {
    const w = world();
    const b = w.bon("2026-12-01", [["merlan", 10, 50]]);
    const t = w.truck("2026-12-01", "youssef", "Casablanca", [[w.lot(b).id, 10]]);
    w.back(t, { merlan: [total, lost] }, 10);
    w.costs(t, ...(cost ? [cost] : []));
    return w.stats(b);
  };
  assert.deepEqual(run(400, 0, 0).effects, { price: -100, lost: 0, costs: 0 });
  assert.deepEqual(run(400, 2, 0).effects, { price: 0, lost: -100, costs: 0 });
  const st = run(900, 3, 120);
  assert.equal(st.effects!.price + st.effects!.lost + st.effects!.costs, st.gain);
  assert.equal(st.gain, 280, "lost fish is not subtracted twice");
});

test("a normal day: 80,000 - 60,000 - 14,000 = 6,000, only once everything is entered", () => {
  const w = world();
  const b = w.bon("2026-12-23", [["merlan", 100, 600]]);
  const y = w.truck("2026-12-23", "youssef", "Casablanca", [[w.lot(b).id, 60]]);
  const i = w.truck("2026-12-23", "ibrahim", "Tétouan", [[w.lot(b).id, 40]]);
  assert.deepEqual(L.truckTodo(w.s, w.s.trucks[0]!), ["argent à saisir", "caisses vides à saisir", "frais à saisir"]);
  w.back(y, { merlan: [50000, 0] }, 60);
  w.costs(y, 5000, 5000);
  assert.equal(w.truckStats(y).gain, 4000);
  assert.equal(L.dayStats(w.s, "2026-12-23").gain, null);
  w.back(i, { merlan: [30000, 0] }, 40);
  w.costs(i, 4000);
  const day = L.dayStats(w.s, "2026-12-23");
  assert.equal(day.beforeCosts, 20000);
  assert.equal(day.gain, 6000);
  assert.equal(day.estimated, false);
});

test("loading: never more than what's left, never before it was bought", () => {
  const w = world();
  const b = w.bon("2026-12-10", [["merlan", 10, 50], ["sardine", 50, 10, 5]]);
  const save = (date: string, lot: number, qty: number, crates: number) =>
    L.saveTruck(w.s, { date, sellerId: "youssef", city: "Fès", loads: [{ lotId: w.lot(b, lot).id, qty, crates }] }, TODAY);
  refused(save("2026-12-10", 0, 11, 11), /reste que 10 caisses/);
  refused(save("2026-12-09", 0, 5, 5), /acheté après/);
  refused(save("2026-12-10", 0, 2.5, 3), /entier/);
  refused(save("2026-12-10", 1, 50, 4), /les 5 caisses aussi/);
  refused(save("2026-12-10", 1, 40, 5), /gardez au moins une caisse/);
  w.truck("2026-12-10", "youssef", "Fès", [[w.lot(b, 1).id, 20, 2]]);
  const left = L.miniStock(w.s, "2026-12-10").find((a) => a.lot.form === "kg")!;
  assert.deepEqual([left.left, left.cratesLeft], [30, 3]);
  assert.equal(L.suggestCrates(left, 10), 1);
  assert.equal(L.suggestCrates(left, 29), 2);
  assert.equal(L.suggestCrates(left, 30), 3);
  assert.equal(L.miniStock(w.s, "2026-12-09").length, 0);
});

test("editing: loaded fish stays consistent, and an entered return locks the load", () => {
  const w = world();
  const b = w.bon("2026-12-10", [["merlan", 10, 50]]);
  const lot = w.lot(b);
  const t = w.truck("2026-12-11", "youssef", "Fès", [[lot.id, 6]]);
  const edit = (qty: number, date = "2026-12-10") =>
    L.saveBon(w.s, { id: b, supplierId: "A", date, lines: [{ id: lot.id, productId: "merlan", form: "crate", qty, price: 60, crates: 0 }] }, TODAY);
  refused(edit(5), /déjà parties/);
  refused(edit(10, "2026-12-12"), /déjà parti/);
  refused(L.deleteBon(w.s, b), /déjà dans un camion/);
  w.run(edit(5.5));
  assert.equal(w.stats(b).stock.length, 0);
  w.back(t, { merlan: [null, 0] }, 5);
  assert.equal(w.truckStats(t).missingCrates, 1);
  refused(L.saveTruck(w.s, { id: t, date: "2026-12-11", sellerId: "youssef", city: "Fès", loads: [{ lotId: lot.id, qty: 3, crates: 3 }] }, TODAY), /déjà saisi/);
  refused(L.deleteTruck(w.s, t), /déjà saisi/);
  // Clearing the return makes the load editable again.
  w.back(t, { merlan: [null, 0] }, null);
  w.run(L.deleteTruck(w.s, t));
  assert.equal(w.stats(b).cratesLeft, 6);
});

test("return: impossible numbers are refused, selling below cost is allowed", () => {
  const w = world();
  const b = w.bon("2026-12-10", [["merlan", 10, 50]]);
  const t = w.truck("2026-12-10", "youssef", "Fès", [[w.lot(b).id, 10]]);
  const ret = (total: number | null, lost: number, returned: number | null) => L.saveReturn(w.s, t, { merlan: { total, lost } }, returned);
  refused(ret(100, 11, 10), /perdu plus/);
  refused(ret(100, 10, 10), /tout est perdu/);
  refused(ret(-5, 0, 10), /montant invalide/);
  refused(ret(Number.NaN, 0, 10), /montant invalide/);
  refused(ret(100, 0, 11), /revenir plus/);
  ok(ret(0, 10, 10));
  ok(ret(50, 0, 10));
  refused(L.saveCosts(w.s, t, [{ label: "", amount: 5 }]), /de quoi/);
  refused(L.saveCosts(w.s, t, [{ label: "Glace", amount: 0 }]), /supérieur/);
});

test("crates: every crate is always somewhere", () => {
  const w = world();
  const b = w.bon("2026-12-10", [["merlan", 100, 50]]);
  const t1 = w.truck("2026-12-10", "youssef", "Fès", [[w.lot(b).id, 50]]);
  w.truck("2026-12-10", "ibrahim", "Tétouan", [[w.lot(b).id, 30]]);
  refused(L.addCrateReturn(w.s, { supplierId: "A", date: "2026-12-12", crates: 10, note: "" }, TODAY), /caisses vides/);
  w.back(t1, { merlan: [1000, 20] }, 48); // thrown-away fish doesn't remove crates
  w.run(L.addCrateReturn(w.s, { supplierId: "A", date: "2026-12-12", crates: 40, note: "" }, TODAY));
  const c = L.crateTracker(w.s);
  assert.deepEqual(c, { inStock: 20, withSellers: 30, empties: 8, missing: 2, owed: 60 });
  assert.equal(c.inStock + c.withSellers + c.empties + c.missing, c.owed);
  refused(L.addCrateReturn(w.s, { supplierId: "B", date: "2026-12-12", crates: 1, note: "" }, TODAY), /prises chez lui/);
  refused(L.saveReturn(w.s, t1, { merlan: { total: 1000, lost: 20 } }, 30), /caisses vides/);
});

test("supplier closing: 50,000 - 15,000 = 35,000 left, then carried over and locked", () => {
  const w = world();
  const b = w.bon("2026-12-01", [["merlan", 1000, 50]]);
  const t = w.truck("2026-12-01", "youssef", "Casablanca", [[w.lot(b).id, 1000]]);
  w.back(t, { merlan: [60000, 0] }, 1000);
  const pay = (date: string, amount: number) =>
    L.addPayment(w.s, { kind: "supplier", partyId: "A", date, amount, method: "virement", note: "" }, TODAY);
  const before = w.stats(b).beforeCosts;
  w.run(pay("2026-12-05", 10000));
  w.run(pay("2026-12-15", 5000));
  assert.equal(w.stats(b).beforeCosts, before, "a payment never changes the profit");
  w.run(L.addCrateReturn(w.s, { supplierId: "A", date: "2026-12-20", crates: 900, note: "" }, TODAY));
  refused(L.closeAccount(w.s, "supplier", "A", "2027-01-01", TODAY), /futur/);
  const id = w.run(L.closeAccount(w.s, "supplier", "A", "2026-12-30", TODAY));
  const sum = w.s.closings[0]!.summary;
  assert.deepEqual([sum.moneyIn, sum.moneyOut, sum.money], [50000, 15000, 35000]);
  assert.deepEqual([sum.cratesIn, sum.cratesOut, sum.crates], [1000, 900, 100]);

  refused(pay("2026-12-30", 100), /clôturée/);
  refused(L.deleteEntry(w.s, w.s.payments[0]!.id), /clôturée/);
  refused(
    L.saveBon(w.s, { supplierId: "A", date: "2026-12-29", lines: [{ productId: "merlan", form: "crate", qty: 1, price: 1, crates: 0 }] }, TODAY),
    /clôturée/,
  );
  refused(L.closeAccount(w.s, "supplier", "A", "2026-12-31", TODAY), /aucune opération/);
  w.run(pay("2026-12-31", 20000));
  const open = L.summarize(w.s, "supplier", "A", "2026-12-30", null);
  assert.deepEqual([open.openingMoney, open.openingCrates, open.moneyOut, open.money], [35000, 100, 20000, 15000]);
  const second = w.run(L.closeAccount(w.s, "supplier", "A", "2026-12-31", TODAY));
  refused(L.undoClosing(w.s, id), /dernière/);
  w.run(L.undoClosing(w.s, second));
  w.run(L.undoClosing(w.s, id));
  w.run(L.deleteEntry(w.s, w.s.payments[0]!.id));
});

test("seller closing: 80,000 - 30,000 = 50,000 to receive, refused while a return is missing", () => {
  const w = world();
  const b = w.bon("2026-12-01", [["merlan", 100, 600]]);
  const t = w.truck("2026-12-02", "youssef", "Casablanca", [[w.lot(b).id, 100]]);
  refused(L.closeAccount(w.s, "seller", "youssef", "2026-12-30", TODAY), /argent à saisir, caisses vides/);
  w.back(t, { merlan: [80000, 0] }, 98);
  for (const [date, amount] of [["2026-12-05", 20000], ["2026-12-09", 10000]] as const)
    w.run(L.addPayment(w.s, { kind: "seller", partyId: "youssef", date, amount, method: "especes", note: "" }, TODAY));
  w.run(L.closeAccount(w.s, "seller", "youssef", "2026-12-30", TODAY));
  const sum = w.s.closings[0]!.summary;
  assert.deepEqual([sum.money, sum.crates], [50000, 2]);
  refused(L.saveReturn(w.s, t, { merlan: { total: 1, lost: 0 } }, 98), /clôturé/);
  w.costs(t, 5000); // costs are not part of the seller's account
  assert.equal(L.summarize(w.s, "seller", "youssef", null, null).money, 50000);
});

test("lists: no duplicates, and used items can't be removed", () => {
  const w = world();
  refused(L.addProduct(w.s, "sardine", "kg"), /existe déjà/);
  ok(L.addProduct(w.s, "Sardine", "crate"));
  refused(L.addParty(w.s, "supplier", " ", ""), /nom/);
  w.bon("2026-12-01", [["merlan", 1, 1]]);
  refused(L.removeItem(w.s, "merlan"), /utilisé/);
  refused(L.removeItem(w.s, "A"), /utilisé/);
  w.run(L.removeItem(w.s, "B"));
});
