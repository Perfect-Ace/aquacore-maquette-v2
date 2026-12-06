import type { Day, Form } from "../data/types.ts";

const NBSP = " ";
const fix = (s: string) => s.replace(/ /g, NBSP).replace(/^-/, "−");
const fmt = (o: Intl.NumberFormatOptions) => new Intl.NumberFormat("fr-FR", o);
const whole = fmt({ maximumFractionDigits: 0 });
const cents = fmt({ minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtyFmt = fmt({ maximumFractionDigits: 1 });
const compact = fmt({ notation: "compact", maximumFractionDigits: 1 });
const pctFmt = fmt({ style: "percent", maximumFractionDigits: 1 });

/** 12 400 DH, or 157,50 DH when there are cents. */
export const dh = (v: number) => {
  const c = Math.round(v * 100);
  return `${fix(c % 100 === 0 ? whole.format(c / 100 || 0) : cents.format(c / 100))}${NBSP}DH`;
};
/** Rounded, for big totals and charts. */
export const dh0 = (v: number) => `${fix(whole.format(Math.round(v) || 0))}${NBSP}DH`;
/** +4 000 DH / −500 DH */
/** +2 790 / −2 100: a whole amount with its sign, without "DH" (small spaces). */
export const signedWhole = (v: number) => (Math.round(v) > 0 ? "+" : "") + fix(whole.format(Math.round(v)));
export const signed = (v: number) => (v > 0 ? `+${dh(v)}` : dh(v));
export const short = (v: number) => fix(compact.format(v));
export const percent = (v: number) => fix(pctFmt.format(v));
export const n1 = (v: number) => fix(qtyFmt.format(v));

export const crates = (n: number) => `${n1(n)}${NBSP}caisse${Math.abs(n) >= 2 ? "s" : ""}`;
export const cratesGone = (n: number) => `${crates(n)} ${Math.abs(n) >= 2 ? "parties" : "partie"}`;
export const qty = (n: number, form: Form) => (form === "kg" ? `${n1(n)}${NBSP}kg` : crates(n));
export const perUnit = (v: number, form: Form) => `${dh(v)} / ${form === "kg" ? "kg" : "caisse"}`;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

/** Text typed by the user → number. Empty → null, invalid → NaN. */
export function parse(text: string): number | null {
  const t = text.replace(/[\s  ]/g, "").replace(",", ".");
  if (t === "") return null;
  return /^\d*\.?\d+$|^\d+\.$/.test(t) ? Number(t) : Number.NaN;
}
/** Same, but empty counts as 0 (the rules then say the value is missing). */
export const parse0 = (text: string) => parse(text) ?? 0;
/** Number → text for an input. */
export const toText = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n).replace(".", ","));

/* Calendar days are plain "YYYY-MM-DD" text, read in local time. */
export const toDate = (d: Day) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y!, m! - 1, day!);
};
export const toDay = (d: Date): Day =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const todayDay = () => toDay(new Date());
export const addDays = (d: Day, n: number) => {
  const x = toDate(d);
  x.setDate(x.getDate() + n);
  return toDay(x);
};
const dateFmt = (d: Day, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", o).format(toDate(d));
/** 23 nov. */
export const dayShort = (d: Day) => dateFmt(d, { day: "numeric", month: "short" });
/** lundi 23 novembre 2026 */
export const dayLong = (d: Day) => dateFmt(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
/** décembre 2026 */
export const monthLong = (d: Day) => dateFmt(d, { month: "long", year: "numeric" });
export const isDay = (d: string | null): d is Day => Boolean(d && /^\d{4}-\d{2}-\d{2}$/.test(d) && toDay(toDate(d)) === d);
