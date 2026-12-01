import { useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { Check, Package, PackageOpen, Pencil, Plus, ShoppingBasket, Trash2, Truck, TrendingDown, Wallet } from "lucide-react";
import { BonRow, LinkComment, bonDepartures } from "@/components/bits";
import {
  Button, ConfirmButton, Empty, Errors, EstimatedBadge, Field, FormBadge, Gain, Input, Line, Note, NumInput, PageTitle, Section,
  Select, StatusBadge, Tabs, Tile, buttonClasses,
} from "@/components/ui";
import { bonStats, deleteBon, isLocked, lotAmount, lotStock, realCrates, saveBon, truckProducts } from "@/data/logic";
import { useNames, useStore } from "@/data/store";
import type { Bon, Form } from "@/data/types";
import { crates, cratesGone, dayLong, dayShort, dh, isDay, n1, parse0, perUnit, qty, signed, toText } from "@/lib/format";

export function PurchasesPage() {
  const { state } = useStore();
  const [tab, setTab] = useState<"all" | "open" | "done">("all");
  const [limit, setLimit] = useState(12);
  const list = [...state.bons]
    .sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number))
    .filter((b) => tab === "all" || bonStats(state, b).complete === (tab === "done"));
  return (
    <div className="animate-fade-up space-y-5">
      <PageTitle
        title="Achats"
        subtitle="Chaque bon garde son propre gain ou sa propre perte."
        action={
          <Link to="/achats/nouveau" className={buttonClasses("accent")}>
            <Plus aria-hidden />
            Bon d'achat
          </Link>
        }
      />
      <Tabs
        label="Filtrer les achats"
        value={tab}
        onChange={setTab}
        options={[
          { id: "all", label: "Tous" },
          { id: "open", label: "En cours" },
          { id: "done", label: "Terminés" },
        ]}
      />
      {list.length === 0 && <Empty icon={ShoppingBasket} title="Aucun achat ici" />}
      <div className="grid gap-3 md:grid-cols-2">
        {list.slice(0, limit).map((b) => (
          <BonRow key={b.id} bon={b} />
        ))}
      </div>
      {list.length > limit && (
        <Button variant="secondary" className="w-full" onClick={() => setLimit(limit + 12)}>
          Voir plus ({list.length - limit})
        </Button>
      )}
    </div>
  );
}

/* ───────────── Form ───────────── */

const NEW = "new";
type LineState = { key: number; id?: string; productId: string; newName: string; newForm: Form; qty: string; price: string; crates: string };
const blank = (key: number): LineState => ({ key, productId: "", newName: "", newForm: "crate", qty: "", price: "", crates: "" });

export function PurchaseFormPage() {
  const { id } = useParams();
  const { state } = useStore();
  const bon = id ? state.bons.find((b) => b.id === id) : undefined;
  if (id && !bon) return <Navigate to="/achats" replace />;
  return <PurchaseForm key={id ?? "new"} bon={bon} />;
}

function PurchaseForm({ bon }: { bon?: Bon }) {
  const { state, today, run } = useStore();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const asked = params.get("d");
  const [date, setDate] = useState(bon?.date ?? (isDay(asked) && asked <= today ? asked : today));
  const [supplierId, setSupplier] = useState(bon?.supplierId ?? "");
  const [errors, setErrors] = useState<string[]>([]);
  const [lines, setLines] = useState<LineState[]>(() =>
    bon
      ? bon.lots.map((l, i) => ({
          key: i, id: l.id, productId: l.productId, newName: "", newForm: l.form,
          qty: toText(l.qty), price: toText(l.price), crates: toText(l.crates),
        }))
      : [blank(0)],
  );

  const formOf = (l: LineState): Form | null =>
    l.productId === NEW ? l.newForm : (state.products.find((p) => p.id === l.productId)?.form ?? null);
  const info = (l: LineState) => {
    const form = formOf(l);
    const q = parse0(l.qty);
    const price = parse0(l.price);
    const ok = q > 0;
    return {
      form,
      amount: ok && price > 0 ? lotAmount({ qty: q, price }) : 0,
      crates: form === "crate" ? (ok ? realCrates(q) : 0) : parse0(l.crates) || 0,
    };
  };
  const all = lines.map(info);
  const total = all.reduce((a, x) => a + x.amount, 0);
  const totalCrates = all.reduce((a, x) => a + x.crates, 0);
  const update = (key: number, patch: Partial<LineState>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const back = bon ? `/achats/${bon.id}` : `/jour?d=${date}`;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = run((s) =>
      saveBon(
        s,
        {
          id: bon?.id,
          supplierId,
          date,
          lines: lines.map((l) => ({
            id: l.id,
            productId: l.productId === NEW ? "" : l.productId,
            newName: l.newName,
            form: formOf(l) ?? "crate",
            qty: parse0(l.qty),
            price: parse0(l.price),
            crates: parse0(l.crates),
          })),
        },
        today,
      ),
    );
    setErrors(res.errors);
    if (res.errors.length === 0) navigate(`/achats/${res.id}`, { replace: Boolean(bon) });
  };

  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-3xl animate-fade-up space-y-5">
      <PageTitle
        title={bon ? `Modifier ${bon.number}` : "Nouveau bon d'achat"}
        subtitle="Choisissez le fournisseur et la date, puis ajoutez la marchandise."
        back={{ to: back, label: "Retour" }}
      />

      <Section title="Fournisseur et date">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Fournisseur" hint={<Link to="/listes" className="font-medium text-sea-700 underline">Ajouter un fournisseur dans Listes</Link>}>
            <Select value={supplierId} onChange={(e) => setSupplier(e.target.value)}>
              <option value="">Choisir…</option>
              {state.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Date d'achat" hint="Le gain sera compté à cette date.">
            <Input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
      </Section>

      <Section title="Marchandise">
        <ol className="space-y-3">
          {lines.map((l, i) => {
            const { form, amount, crates: real } = all[i]!;
            const lot = bon?.lots.find((x) => x.id === l.id);
            const loaded = lot ? lotStock(state, lot).sent > 0 : false;
            return (
              <li key={l.key} className="rounded-xl border border-border bg-mist-50/50 p-3.5">
                <div className="mb-2 flex min-h-9 items-center gap-2">
                  <span className="text-xs font-semibold text-ink-soft">Ligne {i + 1}</span>
                  {form && <FormBadge form={form} />}
                  {lines.length > 1 && !loaded && (
                    <button
                      type="button"
                      aria-label={`Retirer la ligne ${i + 1}`}
                      onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                      className="ml-auto grid size-10 place-items-center rounded-lg text-mist-600 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
                {loaded && <Note className="mb-3">Ce poisson est déjà dans un camion : gardez au moins la quantité partie.</Note>}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <Field label="Produit" className="col-span-2 sm:col-span-3">
                    <Select value={l.productId} disabled={loaded} onChange={(e) => update(l.key, { productId: e.target.value, qty: "", crates: "" })}>
                      <option value="">Choisir dans la liste…</option>
                      <option value={NEW}>+ Ligne libre (nouveau produit)</option>
                      {[...state.products]
                        .sort((a, b) => a.name.localeCompare(b.name, "fr"))
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.form === "kg" ? "kilo" : "caisse"})
                          </option>
                        ))}
                    </Select>
                  </Field>
                  {l.productId === NEW && (
                    <>
                      <Field label="Nom du produit" hint="Il sera aussi ajouté à votre liste." className="col-span-2">
                        <Input value={l.newName} maxLength={60} placeholder="Ex. Espadon (P)" onChange={(e) => update(l.key, { newName: e.target.value })} />
                      </Field>
                      <Field label="Vendu">
                        <Select value={l.newForm} onChange={(e) => update(l.key, { newForm: e.target.value as Form, qty: "", crates: "" })}>
                          <option value="crate">À la caisse</option>
                          <option value="kg">Au kilo</option>
                        </Select>
                      </Field>
                    </>
                  )}
                  {form && (
                    <>
                      <Field label={form === "kg" ? "Poids" : "Caisses payées"} hint={form === "crate" ? "Ex. 3,5" : undefined}>
                        <NumInput unit={form === "kg" ? "kg" : "caisses"} value={l.qty} onChange={(v) => update(l.key, { qty: v })} />
                      </Field>
                      <Field label="Prix">
                        <NumInput unit={form === "kg" ? "DH/kg" : "DH/caisse"} className={form === "crate" ? "pr-20" : undefined} value={l.price} onChange={(v) => update(l.key, { price: v })} />
                      </Field>
                      {form === "kg" ? (
                        <Field label="Rangé dans" hint="À saisir à la main" className="col-span-2 sm:col-span-1">
                          <NumInput unit="caisses" inputMode="numeric" value={l.crates} onChange={(v) => update(l.key, { crates: v })} />
                        </Field>
                      ) : (
                        <div className="col-span-2 sm:col-span-1">
                          <p className="text-[13px] font-medium text-mist-700">Caisses réelles</p>
                          <p className="mt-1 flex h-11 items-center gap-2 rounded-xl bg-sea-50 px-3 font-semibold text-sea-900 tabular">
                            <Package className="size-4" aria-hidden />
                            {crates(real)}
                          </p>
                          <p className="mt-1 text-xs text-ink-muted">Arrondi à la caisse du dessus</p>
                        </div>
                      )}
                      <p className="col-span-2 text-right text-sm text-ink-soft sm:col-span-3">
                        Montant <span className="text-base font-semibold text-ink tabular">{dh(amount)}</span>
                      </p>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        <Button
          variant="secondary"
          className="mt-3 w-full border-dashed"
          onClick={() => setLines((ls) => [...ls, blank(Math.max(0, ...ls.map((x) => x.key)) + 1)])}
        >
          <Plus />
          Ajouter une ligne
        </Button>
      </Section>

      <Errors list={errors} />

      <div className="sticky bottom-[4.5rem] z-10 rounded-2xl border border-border bg-surface/95 p-3.5 shadow-lift backdrop-blur lg:bottom-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-6">
            <p className="text-xs text-ink-muted">
              Total achat
              <span className="block text-xl font-semibold text-ink tabular">{dh(total)}</span>
            </p>
            <p className="text-xs text-ink-muted">
              Total caisses
              <span className="block text-xl font-semibold text-ink tabular">{n1(totalCrates)}</span>
            </p>
          </div>
          <Button type="submit" variant="accent" size="lg" className="w-full sm:w-auto">
            <Check />
            Enregistrer le bon
          </Button>
        </div>
      </div>
    </form>
  );
}

/* ───────────── One bon and its result ───────────── */

export function PurchasePage() {
  const { id } = useParams();
  const { state, today, run } = useStore();
  const names = useNames();
  const navigate = useNavigate();
  const [errors, setErrors] = useState<string[]>([]);
  const bon = state.bons.find((b) => b.id === id);
  if (!bon) return <Navigate to="/achats" replace />;

  const st = bonStats(state, bon);
  const locked = isLocked(state, "supplier", bon.supplierId, bon.date);
  const departures = bonDepartures(state, bon);
  const effects = st.effects && [
    { key: "price", label: "Prix de vente", hint: "vendu plus cher ou moins cher que l'achat", value: st.effects.price, icon: Wallet },
    { key: "lost", label: "Poisson jeté", hint: "déjà payé à l'achat", value: st.effects.lost, icon: TrendingDown },
    { key: "costs", label: "Frais des camions", hint: "gasoil, location, glace…", value: st.effects.costs, icon: Truck },
  ];

  return (
    <div className="animate-fade-up space-y-5">
      <PageTitle
        back={{ to: `/jour?d=${bon.date}`, label: `Journée du ${dayShort(bon.date)}` }}
        title={
          <span className="flex flex-wrap items-center gap-2.5">
            {bon.number}
            <StatusBadge done={st.complete} />
          </span>
        }
        subtitle={
          <>
            <Link to={`/comptes/fournisseur/${bon.supplierId}`} className="font-medium text-ink underline decoration-mist-300 underline-offset-2">
              {names.supplier(bon.supplierId)}
            </Link>{" "}
            · acheté le {dayLong(bon.date)}
          </>
        }
        action={
          !locked && (
            <div className="flex flex-wrap items-center gap-2">
              <Link to={`/achats/${bon.id}/modifier`} className={buttonClasses("secondary", "sm")}>
                <Pencil aria-hidden />
                Modifier
              </Link>
              {st.shares.length === 0 && (
                <ConfirmButton
                  label={<><Trash2 /> Supprimer</>}
                  confirm="Oui, supprimer"
                  onConfirm={() => {
                    const res = run((s) => deleteBon(s, bon.id));
                    setErrors(res.errors);
                    if (res.errors.length === 0) navigate(`/jour?d=${bon.date}`, { replace: true });
                  }}
                />
              )}
            </div>
          )
        }
      />
      <Errors list={errors} />
      {locked && <Note>Le compte de ce fournisseur est clôturé pour cette date : le bon ne peut plus changer.</Note>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile icon={ShoppingBasket} label="Total achat" value={dh(st.amount)} />
        <Tile icon={Package} label="Caisses réelles" value={st.crates} />
        <Tile icon={Truck} label="Envoyées" value={st.crates - st.cratesLeft} />
        <Tile icon={PackageOpen} label="Encore en stock" value={st.cratesLeft} sub={st.stockValue > 0 ? dh(st.stockValue) : undefined} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Marchandise">
          <ul className="divide-y divide-border/70">
            {bon.lots.map((l) => {
              const s = lotStock(state, l);
              return (
                <li key={l.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-medium text-ink">{names.product(l.productId)}</p>
                    <p className="font-semibold text-ink tabular">{dh(lotAmount(l))}</p>
                  </div>
                  <p className="mt-0.5 text-[13px] text-ink-soft">
                    {qty(l.qty, l.form)} × {perUnit(l.price, l.form)} · <b className="font-semibold text-ink">{crates(l.crates)}</b>{" "}
                    {l.form === "crate" ? "réelles" : "utilisées"}
                  </p>
                  {s.left > 0 && (
                    <p className="mt-1 text-xs font-medium text-sea-800">
                      En stock : {qty(s.left, l.form)}
                      {l.form === "kg" ? ` (${crates(s.cratesLeft)})` : ""}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>

        <Section title="Résultat de cet achat" action={st.complete && st.estimated ? <EstimatedBadge /> : undefined}>
          <Line label={st.moneyDone && st.stock.length === 0 ? "Ventes" : "Ventes saisies jusqu'ici"}>{dh(st.revenue)}</Line>
          <Line label="Achat">{signed(-st.amount)}</Line>
          <Line label="Résultat avant les frais" strong>
            {st.beforeCosts === null ? "En cours" : signed(st.beforeCosts)}
          </Line>
          <Line label={st.costsEstimated ? "Part estimée des frais" : "Frais des camions"}>{signed(-st.costs)}</Line>
          <Line label={st.estimated ? "Gain estimé" : "Gain"} strong>
            <Gain value={st.gain} />
          </Line>
          {!st.complete && (
            <Note tone="warning" className="mt-3">
              {st.cratesLeft > 0 && `${crates(st.cratesLeft)} à envoyer. `}
              {!st.moneyDone && "Il manque l'argent d'un camion. "}
              {!st.costsDone && "Il manque les frais d'un camion. "}
              Le poisson en stock n'est pas une perte.
            </Note>
          )}
          {st.estimated && (
            <Note className="mt-3">
              {st.moneyEstimated
                ? "Le même produit de plusieurs achats est dans un camion : l'argent et les pertes sont partagés selon les quantités, et les frais selon les caisses."
                : "Un camion contient aussi d'autres achats : ses frais sont partagés selon les caisses."}
            </Note>
          )}
        </Section>
      </div>

      {effects && (
        <Section title="Pourquoi ce résultat ?" subtitle="Les trois raisons additionnées donnent le gain.">
          <div className="grid gap-3 sm:grid-cols-3">
            {effects.map((e) => (
              <Tile
                key={e.key}
                icon={e.icon}
                label={e.label}
                value={<span className={e.value < 0 ? "text-rose-700" : undefined}>{signed(e.value)}</span>}
                sub={e.hint}
              />
            ))}
          </div>
        </Section>
      )}

      <Section
        title="Où est parti ce poisson ?"
        action={
          st.cratesLeft > 0 && (
            <Link to={`/camions/nouveau?d=${today}`} className={buttonClasses("primary", "sm")}>
              <Truck aria-hidden />
              Charger un camion
            </Link>
          )
        }
      >
        {departures.length === 0 ? (
          <Empty icon={Truck} title="Pas encore envoyé" body="Tout ce poisson est disponible dans le mini-stock." />
        ) : (
          <ul className="space-y-3">
            {departures.map(({ truck, crates: n }) => {
              const mine = st.shares.filter((x) => x.truck.id === truck.id);
              const money = mine.every((x) => x.money !== null) ? mine.reduce((a, x) => a + (x.money ?? 0), 0) : null;
              const shared = truckProducts(state, truck).some((p) => p.sources.some((x) => x.bon.id !== bon.id));
              return (
                <li key={truck.id}>
                  <Link to={`/camions/${truck.id}`} className="block rounded-xl border border-border p-3.5 hover:bg-mist-50">
                    <LinkComment>
                      {cratesGone(n)} le {dayShort(truck.date)} à {truck.city} avec {names.seller(truck.sellerId)}
                      {shared ? " (camion mélangé avec un autre achat)" : ""}
                    </LinkComment>
                    <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-soft">
                      <span>
                        Ventes <b className="font-semibold text-ink tabular">{money === null ? "à saisir" : dh(money)}</b>
                      </span>
                      <span>
                        Frais{" "}
                        <b className="font-semibold text-ink tabular">
                          {truck.costsDone ? dh(mine.reduce((a, x) => a + (x.costs ?? 0), 0)) : "à saisir"}
                        </b>
                      </span>
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </div>
  );
}
