import { useState } from "react";
import { Link } from "react-router";
import { Check, ClipboardList, Clock, FileText, Pencil, Plus, Trash2, Truck as TruckIcon, UserPlus, X } from "lucide-react";
import { addCustomer, deleteOrder, orderTotal, orderable, orderableFromBon, saveOrder, truckEditable } from "@/data/logic";
import { useNames, useStore } from "@/data/store";
import type { Bon, Order, Truck } from "@/data/types";
import { dh, parse, perUnit, qty, toText } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button, ConfirmButton, Errors, Field, Input, Note, NumInput, Section, Select, buttonClasses } from "./ui";

/**
 * Customer orders, on a truck or on a purchase (bon). From a purchase an order waits "to send" and is
 * ticked when loading a truck. The seller delivers and collects the money, so the order prices count
 * in the truck's sales. Each order has a quote (devis) to print or save as PDF.
 */
export function OrdersSection({ truck, bon }: { truck?: Truck; bon?: Bon }) {
  const { state, run } = useStore();
  const names = useNames();
  const [editing, setEditing] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState<string | null>(null);
  const list = state.orders.filter((o) => (truck ? o.truckId === truck.id : o.bonId === bon?.id));
  const truckOf = (o: Order) => (o.truckId ? state.trucks.find((t) => t.id === o.truckId) : undefined);
  /** An order changes while it waits, or while its truck's return is not entered. */
  const canEdit = (o: Order) => (truck ? truckEditable(state, truck) : o.truckId === null);
  const canAdd = truck ? truckEditable(state, truck) : orderableFromBon(state, bon!).some((x) => x.left > 0);
  const editable = canAdd;
  const customer = (id: string) => state.customers.find((c) => c.id === id);
  const done = (id: string) => {
    setEditing(null);
    setSaved(id);
  };

  return (
    <Section
      title={
        <span className="flex items-center gap-2">
          <ClipboardList className="size-4 text-sea-700" aria-hidden />
          Commandes clients
        </span>
      }
      subtitle={
        truck
          ? "Le vendeur livre et encaisse : l'argent des commandes compte dans les ventes du camion."
          : "Un client commande du poisson de cet achat : faites son devis, puis cochez la commande quand vous chargez un camion."
      }
      action={
        editable &&
        editing === null && (
          <Button variant="secondary" size="sm" onClick={() => { setSaved(null); setEditing("new"); }}>
            <Plus />
            Nouvelle commande
          </Button>
        )
      }
    >
      <div className="space-y-3">
        {editing === "new" && <OrderForm truck={truck} bon={bon} onDone={done} onCancel={() => setEditing(null)} />}
        {list.length === 0 && editing === null && (
          <p className="text-sm text-ink-muted">
            {truck
              ? "Aucune commande. Un client a commandé du poisson pour ce camion ? Ajoutez-la : son devis PDF sera prêt à envoyer."
              : canAdd
                ? "Aucune commande. Un client veut une partie de ce poisson ? Créez sa commande : son devis PDF sera prêt à envoyer."
                : "Aucune commande. Tout le poisson de cet achat est déjà parti ou réservé."}
          </p>
        )}
        {list.map((o) =>
          editing === o.id ? (
            <OrderForm key={o.id} truck={truck} bon={bon} order={o} onDone={done} onCancel={() => setEditing(null)} />
          ) : (
            <div key={o.id} className={cn("rounded-xl border p-3.5", saved === o.id ? "border-emerald-300 bg-emerald-50/40" : "border-border")}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{customer(o.customerId)?.name ?? "?"}</p>
                  <p className="text-xs text-ink-muted">
                    {o.number}
                    {customer(o.customerId)?.city ? ` · ${customer(o.customerId)!.city}` : ""}
                  </p>
                </div>
                <p className="text-lg font-bold text-navy-950 tabular">{dh(orderTotal(o))}</p>
              </div>
              <ul className="mt-2 space-y-0.5 text-sm text-ink-soft">
                {o.lines.map((l) => {
                  const form = state.products.find((p) => p.id === l.productId)?.form ?? "crate";
                  return (
                    <li key={l.productId} className="flex flex-wrap justify-between gap-x-3 tabular">
                      <span>
                        {qty(l.qty, form)} {names.product(l.productId)} × {perUnit(l.price, form)}
                      </span>
                      <span className="font-medium text-ink">{dh(l.qty * l.price)}</span>
                    </li>
                  );
                })}
              </ul>
              {o.note && <p className="mt-1.5 text-xs text-ink-muted">« {o.note} »</p>}
              {!truck && (
                <p className={cn("mt-2 flex items-center gap-1.5 text-[13px] font-medium", o.truckId ? "text-emerald-800" : "text-amber-800")}>
                  {o.truckId ? <TruckIcon className="size-4" aria-hidden /> : <Clock className="size-4" aria-hidden />}
                  {o.truckId ? (
                    <Link to={`/camions/${o.truckId}`} className="underline underline-offset-2">
                      Partie avec {truckOf(o)?.number} · {names.seller(truckOf(o)!.sellerId)} → {truckOf(o)?.city}
                    </Link>
                  ) : (
                    "À envoyer : cochez-la quand vous chargez un camion"
                  )}
                </p>
              )}
              {truck && o.bonId && (
                <p className="mt-1.5 text-xs text-ink-muted">
                  Commande faite depuis l'achat{" "}
                  <Link to={`/achats/${o.bonId}`} className="underline">
                    {state.bons.find((b) => b.id === o.bonId)?.number}
                  </Link>
                </p>
              )}
              {saved === o.id && <Note tone="success" className="mt-2.5">Commande enregistrée. Le devis est prêt.</Note>}
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
                <Link to={`/devis/${o.id}`} target="_blank" className={buttonClasses("primary", "sm")}>
                  <FileText aria-hidden />
                  Devis PDF
                </Link>
                {canEdit(o) && (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => { setSaved(null); setEditing(o.id); }}>
                      <Pencil />
                      Modifier
                    </Button>
                    <ConfirmButton
                      label={<Trash2 aria-label={`Supprimer la commande ${o.number}`} />}
                      confirm="Supprimer"
                      onConfirm={() => setErrors(run((s) => deleteOrder(s, o.id)).errors)}
                    />
                  </>
                )}
              </div>
            </div>
          ),
        )}
        {truck && !editable && list.length > 0 && <p className="text-xs text-ink-muted">Le retour est saisi : les commandes ne changent plus.</p>}
        {!truck && list.some((o) => o.truckId) && <p className="text-xs text-ink-muted">Une commande partie se modifie depuis la page de son camion.</p>}
        <Errors list={errors} />
      </div>
    </Section>
  );
}

type Row = { productId: string; qty: string; price: string };

function OrderForm({ truck, bon, order, onDone, onCancel }: { truck?: Truck; bon?: Bon; order?: Order; onDone: (id: string) => void; onCancel: () => void }) {
  const { state, today, run } = useStore();
  const names = useNames();
  const room = truck ? orderable(state, truck, order?.id) : orderableFromBon(state, bon!, order?.id);
  const where = truck ? "dans ce camion" : "dans cet achat";
  const [customerId, setCustomer] = useState(order?.customerId ?? "");
  const [rows, setRows] = useState<Row[]>(
    order?.lines.map((l) => ({ productId: l.productId, qty: toText(l.qty), price: toText(l.price) })) ?? [
      { productId: room.length === 1 ? room[0]!.productId : "", qty: "", price: "" },
    ],
  );
  const [note, setNote] = useState(order?.note ?? "");
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCity, setNewCity] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  const form = (id: string) => room.find((r) => r.productId === id)?.form ?? "crate";
  const lineTotal = (r: Row) => {
    const q = parse(r.qty), p = parse(r.price);
    return q !== null && p !== null && q > 0 && p > 0 ? q * p : null;
  };
  const total = rows.reduce((a, r) => a + (lineTotal(r) ?? 0), 0);
  const update = (i: number, patch: Partial<Row>) => setRows((list) => list.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  const createCustomer = () => {
    const res = run((s) => addCustomer(s, newName, newCity));
    setErrors(res.errors);
    if (res.errors.length === 0) {
      setCustomer(res.id);
      setAdding(false);
      setNewName("");
      setNewCity("");
    }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = rows.map((r) => ({ productId: r.productId, qty: parse(r.qty) ?? NaN, price: parse(r.price) ?? NaN }));
    const res = run((s) =>
      saveOrder(s, { id: order?.id, date: truck ? truck.date : today, bonId: bon?.id ?? null, truckId: truck?.id ?? null, customerId, lines, note }),
    );
    setErrors(res.errors);
    if (res.errors.length === 0) onDone(res.id);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border-2 border-sea-200 bg-sea-50/40 p-3.5">
      <p className="text-sm font-semibold text-ink">{order ? `Modifier ${order.number}` : "Nouvelle commande"}</p>

      {adding ? (
        <div className="space-y-2 rounded-xl border border-border bg-surface p-3">
          <p className="text-[13px] font-medium text-ink">Nouveau client</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Input aria-label="Nom du client" placeholder="Nom (ex. Poissonnerie Atlas)" value={newName} maxLength={60} onChange={(e) => setNewName(e.target.value)} />
            <Input aria-label="Ville du client" placeholder="Ville (facultatif)" value={newCity} maxLength={60} onChange={(e) => setNewCity(e.target.value)} />
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="accent" onClick={createCustomer}>
              <Check />
              Ajouter le client
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>
              Annuler
            </Button>
          </div>
        </div>
      ) : (
        <Field label="Client">
          <Select
            value={customerId}
            onChange={(e) => (e.target.value === "+new" ? setAdding(true) : setCustomer(e.target.value))}
          >
            <option value="">Choisir…</option>
            {[...state.customers]
              .sort((a, b) => a.name.localeCompare(b.name, "fr"))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.city ? ` · ${c.city}` : ""}
                </option>
              ))}
            <option value="+new">+ Nouveau client</option>
          </Select>
        </Field>
      )}

      <div className="space-y-2.5">
        {rows.map((r, i) => {
          const f = form(r.productId);
          const t = lineTotal(r);
          const left = room.find((x) => x.productId === r.productId)?.left;
          return (
            <fieldset key={i} className="min-w-0 rounded-xl border border-border bg-surface p-3">
              <legend className="sr-only">Produit {i + 1}</legend>
              <div className="flex items-end gap-2">
                <Field label={`Produit ${i + 1}`} className="flex-1">
                  <Select value={r.productId} onChange={(e) => update(i, { productId: e.target.value })}>
                    <option value="">Choisir…</option>
                    {room.map((x) => (
                      <option key={x.productId} value={x.productId} disabled={x.left <= 0 || (x.productId !== r.productId && rows.some((y) => y.productId === x.productId))}>
                        {names.product(x.productId)} · {qty(x.left, x.form)}
                      </option>
                    ))}
                  </Select>
                </Field>
                {rows.length > 1 && (
                  <Button variant="ghost" className="w-11 px-0" aria-label={`Retirer le produit ${i + 1}`} onClick={() => setRows(rows.filter((_, k) => k !== i))}>
                    <X />
                  </Button>
                )}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Field label={f === "kg" ? "Quantité (kg)" : "Nombre de caisses"}>
                  <NumInput unit={f === "kg" ? "kg" : "caisses"} inputMode={f === "kg" ? "decimal" : "numeric"} value={r.qty} onChange={(v) => update(i, { qty: v })} />
                </Field>
                <Field label={f === "kg" ? "Prix du kilo" : "Prix d'une caisse"}>
                  <NumInput unit={f === "kg" ? "DH/kg" : "DH/caisse"} className={f === "crate" ? "pr-20" : undefined} value={r.price} onChange={(v) => update(i, { price: v })} />
                </Field>
              </div>
              <p className="mt-2 text-[13px] text-ink-soft tabular">
                {t !== null ? (
                  <>
                    {qty(parse(r.qty)!, f)} × {perUnit(parse(r.price)!, f)} = <b className="font-semibold text-ink">{dh(t)}</b>
                  </>
                ) : left !== undefined ? (
                  `Encore ${qty(left, f)} à commander ${where}.`
                ) : (
                  `Choisissez un produit ${truck ? "du camion" : "de cet achat"}.`
                )}
              </p>
            </fieldset>
          );
        })}
        {rows.length < room.length && (
          <Button variant="ghost" size="sm" onClick={() => setRows([...rows, { productId: "", qty: "", price: "" }])}>
            <Plus />
            Ajouter un autre produit
          </Button>
        )}
      </div>

      <Field label="Remarque sur le devis (facultatif)">
        <Input value={note} maxLength={120} placeholder="Ex. Livraison avant 7 h" onChange={(e) => setNote(e.target.value)} />
      </Field>

      <p className="flex items-center justify-between gap-3 rounded-xl bg-navy-900 px-3.5 py-3 text-white">
        <span className="text-sm">Total de la commande</span>
        <span className="text-lg font-semibold tabular">{dh(total)}</span>
      </p>
      <Errors list={errors} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="accent">
          <Check />
          Enregistrer la commande
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Annuler
        </Button>
      </div>
      {state.customers.length === 0 && !adding && (
        <p className="flex items-center gap-1.5 text-xs text-ink-muted">
          <UserPlus className="size-3.5" aria-hidden />
          Pas encore de client : choisissez « + Nouveau client » dans la liste.
        </p>
      )}
    </form>
  );
}
