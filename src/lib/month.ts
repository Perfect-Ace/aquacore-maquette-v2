import type { Day } from "../data/types.ts";
import { addDays, toDate } from "./format.ts";

export const WEEK = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

/** "2026-12" → the days shown for that month, Monday first (null = empty cell). */
export function monthGrid(month: string): (Day | null)[] {
  const first = `${month}-01` as Day;
  const offset = (toDate(first).getDay() + 6) % 7;
  const days: (Day | null)[] = Array(offset).fill(null);
  for (let d = first; d.startsWith(month); d = addDays(d, 1)) days.push(d);
  while (days.length % 7) days.push(null);
  return days;
}

export const shiftMonth = (month: string, n: number) => {
  const x = toDate(`${month}-01` as Day);
  x.setMonth(x.getMonth() + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`;
};

