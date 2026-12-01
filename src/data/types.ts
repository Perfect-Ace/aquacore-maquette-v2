/** Calendar day, "YYYY-MM-DD". */
export type Day = string;

/** How a product is bought AND sold. */
export type Form = "crate" | "kg";

export type Product = { id: string; name: string; form: Form };
export type Supplier = { id: string; name: string; city: string };
/** Driver who also sells at the market. */
export type Seller = { id: string; name: string; plate: string };

/**
 * One line of a purchase bon. It is also a stock lot: it keeps its date, supplier and real price.
 * - crate: qty = crates paid (3.5), crates = real crates (4)
 * - kg:    qty = kg, crates = typed by hand
 */
export type Lot = { id: string; productId: string; form: Form; qty: number; price: number; crates: number };

export type Bon = { id: string; number: string; date: Day; supplierId: string; lots: Lot[] };

/** Fish taken from one lot. qty = real crates or kg; crates = real crates. */
export type Load = { lotId: string; qty: number; crates: number };

/** What the seller reports for one product: one total, and what was thrown away. */
export type ProductResult = { total: number | null; lost: number };

export type Cost = { id: string; label: string; amount: number };

/** One truck = one city = one sale. */
export type Truck = {
  id: string;
  number: string;
  date: Day;
  sellerId: string;
  city: string;
  loads: Load[];
  results: Record<string, ProductResult>;
  /** Empty crates brought back; null = not entered yet. */
  returned: number | null;
  costs: Cost[];
  /** True once costs were saved, even when there are none. */
  costsDone: boolean;
};

export type Method = "virement" | "especes";
/** Money paid to a supplier, or received from a seller. */
export type Payment = { id: string; kind: Kind; partyId: string; date: Day; amount: number; method: Method; note: string };
/** Empty crates given back to a supplier. */
export type CrateReturn = { id: string; supplierId: string; date: Day; crates: number; note: string };

export type Kind = "supplier" | "seller";

export type Summary = {
  openingMoney: number;
  openingCrates: number;
  moneyIn: number;
  moneyOut: number;
  cratesIn: number;
  cratesOut: number;
  money: number;
  crates: number;
};

export type Closing = { id: string; kind: Kind; partyId: string; from: Day | null; date: Day; summary: Summary };

export type State = {
  products: Product[];
  suppliers: Supplier[];
  sellers: Seller[];
  bons: Bon[];
  trucks: Truck[];
  payments: Payment[];
  crateReturns: CrateReturn[];
  closings: Closing[];
};

/** Every change either gives the new state, or the reasons it was refused. */
export type Outcome = { ok: true; state: State; id: string } | { ok: false; errors: string[] };
