import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ArrowDownLeft, ArrowUpRight, Check, PackageCheck, PackageOpen, X } from "lucide-react";
import { addCrateReturn, addPayment, crateTracker, isLocked, lastClosing, saveReturn, summarize } from "@/data/logic";
import { useNames, useStore } from "@/data/store";
import type { Kind, Method } from "@/data/types";
import { crates, dayShort, dh, parse } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button, Errors, Field, Input, Note, NumInput, Select, buttonClasses } from "./ui";

type Action = "moneyIn" | "moneyOut" | "cratesIn" | "cratesOut";

/** The four everyday account updates, one tap away. */
const ACTIONS: { id: Action; label: string; sub: string; icon: React.ElementType; tone: string }[] = [
  { id: "moneyIn", label: "Argent reçu", sub: "d'un vendeur", icon: ArrowDownLeft, tone: "bg-emerald-50 text-emerald-800 ring-emerald-100" },
  { id: "moneyOut", label: "Argent versé", sub: "à un fournisseur", icon: ArrowUpRight, tone: "bg-navy-50 text-navy-800 ring-navy-100" },
  { id: "cratesIn", label: "Caisses reçues", sub: "d'un camion", icon: PackageCheck, tone: "bg-sea-50 text-sea-800 ring-sea-100" },
  { id: "cratesOut", label: "Caisses rendues", sub: "à un fournisseur", icon: PackageOpen, tone: "bg-sea-50 text-sea-800 ring-sea-100" },
];

export function QuickActions() {
  const [open, setOpen] = useState<Action | null>(null);
  return (
    <>
      <div role="group" aria-label="Accès rapide aux comptes" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {ACTIONS.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => setOpen(a.id)}
            className="flex items-center gap-2 rounded-2xl sm:gap-2.5 border border-border/80 bg-surface p-2.5 text-left shadow-card transition-shadow hover:shadow-lift sm:p-3"
          >
            <span className={cn("grid size-8 shrink-0 place-items-center rounded-xl ring-1 ring-inset sm:size-9", a.tone)}>
              <a.icon className="size-[18px]" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-sm leading-tight font-semibold text-ink">{a.label}</span>
              <span className="mt-0.5 block text-xs leading-tight text-ink-muted">{a.sub}</span>
            </span>
          </button>
        ))}
      </div>
      {open && <QuickDialog action={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function QuickDialog({ action, onClose }: { action: Action; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const meta = ACTIONS.find((a) => a.id === action)!;
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      aria-labelledby="quick-title"
      className="m-auto w-[min(26rem,calc(100vw-1.5rem))] rounded-2xl border border-border bg-surface p-0 text-ink shadow-lift backdrop:bg-navy-950/40 backdrop:backdrop-blur-sm"
    >
      <div className="p-4 sm:p-5">
        <div className="mb-4 flex items-center gap-3">
          <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl ring-1 ring-inset", meta.tone)}>
            <meta.icon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="quick-title" className="text-base font-semibold">
              {meta.label}
            </h2>
            <p className="text-xs text-ink-muted">{meta.sub}</p>
          </div>
          <Button variant="ghost" className="w-10 px-0" aria-label="Fermer" onClick={() => ref.current?.close()}>
            <X />
          </Button>
        </div>
        {action === "moneyIn" || action === "moneyOut" ? (
          <MoneyForm kind={action === "moneyIn" ? "seller" : "supplier"} close={() => ref.current?.close()} />
        ) : action === "cratesOut" ? (
          <CratesOutForm close={() => ref.current?.close()} />
        ) : (
          <CratesInForm close={() => ref.current?.close()} />
        )}
      </div>
    </dialog>
  );
}

/** After saving: say what was done, with a way to the account. */
function Done({ text, to, close }: { text: string; to: string; close: () => void }) {
  return (
    <div className="space-y-3">
      <Note tone="success">{text}</Note>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={close}>
          <Check />
          Fermer
        </Button>
        <Link to={to} className={buttonClasses("secondary")}>
          Voir le compte
        </Link>
      </div>
    </div>
  );
}

function MoneyForm({ kind, close }: { kind: Kind; close: () => void }) {
  const { state, today, run } = useStore();
  const supplier = kind === "supplier";
  const parties = supplier ? state.suppliers : state.sellers;
  const [partyId, setParty] = useState(parties.length === 1 ? parties[0]!.id : "");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [method, setMethod] = useState<Method>(supplier ? "virement" : "especes");
  const [errors, setErrors] = useState<string[]>([]);
  const [done, setDone] = useState("");
  const owed = partyId ? summarize(state, kind, partyId, lastClosing(state, kind, partyId)?.date ?? null, null).money : null;
  const name = parties.find((p) => p.id === partyId)?.name;

  if (done) return <Done text={done} to={`/comptes/${supplier ? "fournisseur" : "vendeur"}/${partyId}`} close={close} />;
  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const value = parse(amount) ?? NaN;
        const res = run((s) => addPayment(s, { kind, partyId, date, amount: value, method, note: "" }, today));
        setErrors(res.errors);
        if (res.errors.length === 0) setDone(`${dh(value)} ${supplier ? `versés à ${name}` : `reçus de ${name}`}, le ${dayShort(date)}.`);
      }}
    >
      <Field label={supplier ? "Fournisseur" : "Vendeur"}>
        <Select value={partyId} onChange={(e) => setParty(e.target.value)}>
          <option value="">Choisir…</option>
          {parties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      {owed !== null && (
        <p className="rounded-lg bg-mist-50 px-3 py-2 text-[13px] text-ink-soft">
          {owed > 0 ? (supplier ? "Reste à lui payer : " : "Il vous doit encore : ") : owed < 0 ? "Avance : " : "Compte à jour"}
          {owed !== 0 && <b className="font-semibold text-ink tabular">{dh(Math.abs(owed))}</b>}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Montant">
          <NumInput unit="DH" value={amount} onChange={setAmount} autoFocus />
        </Field>
        <Field label="Moyen">
          <Select value={method} onChange={(e) => setMethod(e.target.value as Method)}>
            <option value="especes">Espèces</option>
            <option value="virement">Virement</option>
          </Select>
        </Field>
      </div>
      <Field label="Date">
        <Input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <Errors list={errors} />
      <Button type="submit" variant="accent" size="lg" className="w-full">
        <Check />
        Enregistrer
      </Button>
    </form>
  );
}

function CratesOutForm({ close }: { close: () => void }) {
  const { state, today, run } = useStore();
  const [supplierId, setSupplier] = useState(state.suppliers.length === 1 ? state.suppliers[0]!.id : "");
  const [count, setCount] = useState("");
  const [date, setDate] = useState(today);
  const [errors, setErrors] = useState<string[]>([]);
  const [done, setDone] = useState("");
  const owed = supplierId ? summarize(state, "supplier", supplierId, null, null).crates : null;
  const name = state.suppliers.find((p) => p.id === supplierId)?.name;

  if (done) return <Done text={done} to={`/comptes/fournisseur/${supplierId}`} close={close} />;
  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const n = parse(count) ?? NaN;
        const res = run((s) => addCrateReturn(s, { supplierId, date, crates: n, note: "" }, today));
        setErrors(res.errors);
        if (res.errors.length === 0) setDone(`${crates(n)} rendues à ${name}, le ${dayShort(date)}.`);
      }}
    >
      <Field label="Fournisseur">
        <Select value={supplierId} onChange={(e) => setSupplier(e.target.value)}>
          <option value="">Choisir…</option>
          {state.suppliers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      <p className="rounded-lg bg-mist-50 px-3 py-2 text-[13px] text-ink-soft">
        Vides chez vous : <b className="font-semibold text-ink tabular">{crates(crateTracker(state).empties)}</b>
        {owed !== null && (
          <>
            {" "}· à lui rendre : <b className="font-semibold text-ink tabular">{crates(owed)}</b>
          </>
        )}
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nombre">
          <NumInput unit="caisses" inputMode="numeric" value={count} onChange={setCount} autoFocus />
        </Field>
        <Field label="Date">
          <Input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <Errors list={errors} />
      <Button type="submit" variant="accent" size="lg" className="w-full">
        <Check />
        Enregistrer
      </Button>
    </form>
  );
}

/** Empty crates a seller brought back: they are the "caisses vides" of his truck's return. */
function CratesInForm({ close }: { close: () => void }) {
  const { state, run } = useStore();
  const names = useNames();
  const waiting = state.trucks
    .filter((t) => t.returned === null && !isLocked(state, "seller", t.sellerId, t.date))
    .sort((a, b) => b.date.localeCompare(a.date));
  const [truckId, setTruck] = useState(waiting.length === 1 ? waiting[0]!.id : "");
  const [count, setCount] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [done, setDone] = useState("");
  const truck = waiting.find((t) => t.id === truckId);
  const sent = truck ? truck.loads.reduce((a, l) => a + l.crates, 0) : 0;

  if (done) return <Done text={done} to={`/camions/${truckId}`} close={close} />;
  if (waiting.length === 0) return <Note>Aucun camion n'attend ses caisses vides : tous les retours de caisses sont saisis.</Note>;
  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!truck) return setErrors(["Choisissez le camion."]);
        const n = parse(count);
        const res = run((s) => saveReturn(s, truck.id, truck.results, n === null ? NaN : n));
        setErrors(res.errors);
        if (res.errors.length === 0) setDone(`${crates(n!)} revenues avec ${truck.number} (${names.seller(truck.sellerId)} → ${truck.city}).`);
      }}
    >
      <Field label="Camion">
        <Select value={truckId} onChange={(e) => setTruck(e.target.value)}>
          <option value="">Choisir…</option>
          {waiting.map((t) => (
            <option key={t.id} value={t.id}>
              {t.number} · {names.seller(t.sellerId)} → {t.city} ({dayShort(t.date)})
            </option>
          ))}
        </Select>
      </Field>
      {truck && (
        <p className="rounded-lg bg-mist-50 px-3 py-2 text-[13px] text-ink-soft">
          Parties avec ce camion : <b className="font-semibold text-ink tabular">{crates(sent)}</b>
        </p>
      )}
      <Field label="Caisses vides ramenées">
        <NumInput unit="caisses" inputMode="numeric" value={count} onChange={setCount} autoFocus />
      </Field>
      <Errors list={errors} />
      <Button type="submit" variant="accent" size="lg" className="w-full">
        <Check />
        Enregistrer
      </Button>
    </form>
  );
}
