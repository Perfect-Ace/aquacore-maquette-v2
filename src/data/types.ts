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

/**
 * What the seller reports for one product: his selling price (DH per crate, or per kg)
 * and what was thrown away. The money is calculated: price × (sent − thrown away).
 */
export type ProductResult = { price: number | null; lost: number };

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

/** A customer who orders fish, delivered by a seller's truck. */
export type Customer = { id: string; name: string; city: string };
/** One product of an order, in the truck's unit (crates, or kg) at the agreed price per crate or kg. */
export type OrderLine = { productId: string; qty: number; price: number };
/**
 * A customer order. Made from a purchase (bonId) it waits "to send" (truckId null) and reserves its fish;
 * it is then ticked when loading a truck. It can also be made straight on a truck.
 * The seller collects the money: it is part of that truck's sales at the order prices.
 */
export type Order = {
  id: string;
  number: string;
  /** Day the quote was made. */
  date: Day;
  bonId: string | null;
  truckId: string | null;
  customerId: string;
  lines: OrderLine[];
  note: string;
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
  /** Version of the example data it started from (saved data from an older version is dropped). */
  version?: number;
  products: Product[];
  suppliers: Supplier[];
  sellers: Seller[];
  bons: Bon[];
  trucks: Truck[];
  payments: Payment[];
  crateReturns: CrateReturn[];
  closings: Closing[];
  customers: Customer[];
  orders: Order[];
};

/** Every change either gives the new state, or the reasons it was refused. */
export type Outcome = { ok: true; state: State; id: string } | { ok: false; errors: string[] };
