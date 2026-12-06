import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { todayDay } from "@/lib/format";
import { DATA_VERSION, demoState } from "./seed";
import type { Outcome, State } from "./types";

/**
 * Everything stays in this browser (no server). Entries are kept after a reload
 * or on another day; "Réinitialiser" brings the example back.
 */
// v3: small, simple example data. Older saved data (v1, v2) is wiped.
const KEY = "aquacore-maquette2-v3";
try {
  for (const old of ["aquacore-maquette2-v1", "aquacore-maquette2-v2"]) localStorage.removeItem(old);
} catch {
  /* storage unavailable */
}

function read(): State | null {
  try {
    const raw = localStorage.getItem(KEY);
    const s = raw ? (JSON.parse(raw) as State) : null;
    const ok = s && Array.isArray(s.bons) && Array.isArray(s.trucks);
    // Saved from older example data (or by a tab opened before an update): start again.
    const current = ok && s.version === DATA_VERSION;
    return current ? s : null;
  } catch {
    return null;
  }
}

function write(s: State) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: the demo still works until the page is closed */
  }
}

type Store = {
  state: State;
  today: string;
  /** Applies a change. Returns its errors (empty = saved) and the id of what was saved. */
  run: (change: (s: State) => Outcome) => { errors: string[]; id: string };
  reset: () => void;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>(() => read() ?? demoState(todayDay()));
  const [today, setToday] = useState(todayDay);
  const latest = useRef(state);

  const replace = useCallback((s: State) => {
    latest.current = s;
    setState(s);
  }, []);

  useEffect(() => {
    if (!read()) write(latest.current);
    const clock = setInterval(() => setToday(todayDay()), 60_000);
    // Two tabs open: follow what the other one saves.
    const sync = (e: StorageEvent) => {
      const s = e.key === KEY ? read() : null;
      if (s) replace(s);
    };
    window.addEventListener("storage", sync);
    return () => {
      clearInterval(clock);
      window.removeEventListener("storage", sync);
    };
  }, [replace]);

  const value = useMemo<Store>(
    () => ({
      state,
      today,
      run: (change) => {
        const result = change(latest.current);
        if (!result.ok) return { errors: result.errors, id: "" };
        write(result.state);
        replace(result.state);
        return { errors: [], id: result.id };
      },
      reset: () => {
        const s = demoState(todayDay());
        write(s);
        replace(s);
      },
    }),
    [state, today, replace],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStore must be used inside StoreProvider");
  return v;
}

/** Names by id, for display. */
export function useNames() {
  const { state } = useStore();
  return useMemo(() => {
    const find = (list: { id: string; name: string }[]) => (id: string) => list.find((x) => x.id === id)?.name ?? "?";
    return { product: find(state.products), supplier: find(state.suppliers), seller: find(state.sellers) };
  }, [state]);
}
