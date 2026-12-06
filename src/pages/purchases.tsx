import { useState } from "react";
import {
  Link,
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router";
import {
  Check,
  ChevronDown,
  CircleAlert,
  Package,
  Pencil,
  Plus,
  ShoppingBasket,
  Trash2,
  Truck,
  TrendingDown,
  Wallet,
} from "lucide-react";
import { BonRow, bonDepartures, bonNext } from "@/components/bits";
import { OrdersSection } from "@/components/orders";
import { DateFilter } from "@/components/date-filter";
import {
  Button,
  ConfirmButton,
  Empty,
  Errors,
  EstimatedBadge,
  Field,
  FormBadge,
  Gain,
  Input,
  Line,
  Note,
  NumInput,
  PageTitle,
  Section,
  Select,
  StatusBadge,
  Tabs,
  buttonClasses,
} from "@/components/ui";
import {
  bonStats,
  deleteBon,
  isLocked,
  lotAmount,
  lotStock,
  realCrates,
  saveBon,
  truckProducts,
} from "@/data/logic";
import { useNames, useStore } from "@/data/store";
import type { Bon, Day, Form } from "@/data/types";
import {
  addDays,
  crates,
  cratesGone,
  dayLong,
  dayShort,
  dh,
  isDay,
  n1,
  parse0,
  perUnit,
  plural,
  qty,
  signed,
  toText,
} from "@/lib/format";
import { cn } from "@/lib/utils";

/** "Aujourd'hui", "Hier", or the full date. */
function dayTitle(day: string, today: string) {
  if (day === today) return `Aujourd'hui · ${dayShort(day)}`;
  if (day === addDays(today, -1)) return `Hier · ${dayShort(day)}`;
  return dayLong(day);
}

export function PurchasesPage() {
  const { state, today } = useStore();
  const [tab, setTab] = useState<"all" | "open" | "done">("all");
  const [limit, setLimit] = useState(12);
  const [params, setParams] = useSearchParams();
  const dates = (params.get("dates") ?? "")
    .split(",")
    .filter((d): d is Day => isDay(d));
  const setDates = (days: Day[]) =>
    setParams(days.length ? { dates: days.join(",") } : {}, { replace: true });
  const list = [...state.bons]
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.number.localeCompare(a.number),
    )
    .filter((b) => dates.length === 0 || dates.includes(b.date))
    .filter(
      (b) => tab === "all" || bonStats(state, b).complete === (tab === "done"),
    );
  const shown = dates.length ? list : list.slice(0, limit);
  const days = [...new Set(shown.map((b) => b.date))];
  const open = state.bons.filter((b) => !bonStats(state, b).complete).length;
  return (
    <div className="animate-fade-up space-y-5">
      <PageTitle
        title="Achats"
        subtitle="Un bon par arrivage. Il reste « à compléter » jusqu'à ce que son poisson soit envoyé, vendu et ses frais saisis."
        action={
          <Link to="/achats/nouveau" className={buttonClasses("accent")}>
            <Plus aria-hidden />
            Bon d'achat
          </Link>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <DateFilter
          value={dates}
          onChange={setDates}
          today={today}
          marked={new Set(state.bons.map((b) => b.date))}
        />
        <Tabs
          label="Filtrer les achats"
          value={tab}
          onChange={setTab}
          options={[
            { id: "all", label: "Tous" },
            { id: "open", label: `À compléter (${open})` },
            { id: "done", label: "Terminés" },
          ]}
        />
      </div>
      {list.length === 0 && (
        <Empty
          icon={ShoppingBasket}
          title={
            dates.length
              ? dates.length === 1
                ? `Aucun achat le ${dayShort(dates[0]!)}`
                : "Aucun achat à ces dates"
              : "Aucun achat ici"
          }
          action={
            dates.length > 0 && (
              <Button variant="secondary" onClick={() => setDates([])}>
                Voir toutes les dates
              </Button>
            )
          }
        />
      )}
      {days.map((day) => {
        const bons = shown.filter((b) => b.date === day);
        const total = bons.reduce((a, b) => a + bonStats(state, b).amount, 0);
        return (
          <section key={day} className="space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-border/70 pb-1.5">
              <h2 className="text-[15px] font-semibold text-ink first-letter:uppercase">
                {dayTitle(day, today)}
              </h2>
              <p className="text-[13px] text-ink-soft">
                {plural(bons.length, "bon")} ·{" "}
                <span className="font-semibold text-ink tabular">
                  {dh(total)}
                </span>
              </p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {bons.map((b) => (
                <BonRow key={b.id} bon={b} />
              ))}
            </div>
          </section>
        );
      })}
      {!dates.length && list.length > limit && (
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => setLimit(limit + 12)}
        >
          Voir plus ({list.length - limit})
        </Button>
      )}
    </div>
  );
}

/* ───────────── Form ───────────── */

const NEW = "new";
type LineState = {
  key: number;
  id?: string;
  productId: string;
  newName: string;
  newForm: Form;
  qty: string;
  price: string;
  crates: string;
};
const blank = (key: number): LineState => ({
  key,
  productId: "",
  newName: "",
  newForm: "crate",
  qty: "",
  price: "",
  crates: "",
});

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
  const [date, setDate] = useState(
    bon?.date ?? (isDay(asked) && asked <= today ? asked : today),
  );
  const [supplierId, setSupplier] = useState(bon?.supplierId ?? "");
  const [errors, setErrors] = useState<string[]>([]);
  const [lines, setLines] = useState<LineState[]>(() =>
    bon
      ? bon.lots.map((l, i) => ({
          key: i,
          id: l.id,
          productId: l.productId,
          newName: "",
          newForm: l.form,
          qty: toText(l.qty),
          price: toText(l.price),
          crates: toText(l.crates),
        }))
      : [blank(0)],
  );

  const formOf = (l: LineState): Form | null =>
    l.productId === NEW
      ? l.newForm
      : (state.products.find((p) => p.id === l.productId)?.form ?? null);
  const info = (l: LineState) => {
    const form = formOf(l);
    const q = parse0(l.qty);
    const price = parse0(l.price);
    const ok = q > 0;
    return {
      form,
      amount: ok && price > 0 ? lotAmount({ qty: q, price }) : 0,
      crates:
        form === "crate" ? (ok ? realCrates(q) : 0) : parse0(l.crates) || 0,
    };
  };
  const all = lines.map(info);
  const total = all.reduce((a, x) => a + x.amount, 0);
  const totalCrates = all.reduce((a, x) => a + x.crates, 0);
  const update = (key: number, patch: Partial<LineState>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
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
    if (res.errors.length === 0)
      navigate(`/achats/${res.id}`, { replace: Boolean(bon) });
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      className="mx-auto max-w-3xl animate-fade-up space-y-5"
    >
      <PageTitle
        title={bon ? `Modifier ${bon.number}` : "Nouveau bon d'achat"}
        subtitle="1. Le fournisseur et la date · 2. Le poisson acheté · 3. Enregistrer."
        back={{ to: back, label: "Retour" }}
      />

      <Section title="1. Fournisseur et date">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Fournisseur"
            hint={
              <Link to="/listes" className="font-medium text-sea-700 underline">
                Ajouter un fournisseur dans Listes
              </Link>
            }
          >
            <Select
              value={supplierId}
              onChange={(e) => setSupplier(e.target.value)}
            >
              <option value="">Choisir…</option>
              {state.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Date d'achat"
            hint="Le gain de ce poisson sera compté à cette date."
          >
            <Input
              type="date"
              value={date}
              max={today}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
        </div>
      </Section>

      <Section
        title="2. Le poisson acheté"
        subtitle="Une ligne par produit. Le prix se calcule tout seul."
      >
        <ol className="space-y-3">
          {lines.map((l, i) => {
            const { form, amount, crates: real } = all[i]!;
            const lot = bon?.lots.find((x) => x.id === l.id);
            const loaded = lot ? lotStock(state, lot).sent > 0 : false;
            return (
              <li
                key={l.key}
                className="rounded-xl border border-border bg-mist-50/50 p-3.5"
              >
                <div className="mb-2 flex min-h-9 items-center gap-2">
                  <span className="text-xs font-semibold text-ink-soft">
                    Produit {i + 1}
                  </span>
                  {form && <FormBadge form={form} />}
                  {lines.length > 1 && !loaded && (
                    <button
                      type="button"
                      aria-label={`Retirer la ligne ${i + 1}`}
                      onClick={() =>
                        setLines((ls) => ls.filter((x) => x.key !== l.key))
                      }
                      className="ml-auto grid size-10 place-items-center rounded-lg text-mist-600 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
                {loaded && (
                  <Note className="mb-3">
                    Ce poisson est déjà dans un camion : gardez au moins la
                    quantité partie.
                  </Note>
                )}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <Field label="Produit" className="col-span-2 sm:col-span-3">
                    <Select
                      value={l.productId}
                      disabled={loaded}
                      onChange={(e) =>
                        update(l.key, {
                          productId: e.target.value,
                          qty: "",
                          crates: "",
                        })
                      }
                    >
                      <option value="">Choisir…</option>
                      {[...state.products]
                        .sort((a, b) => a.name.localeCompare(b.name, "fr"))
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ·{" "}
                            {p.form === "kg" ? "au kilo" : "à la caisse"}
                          </option>
                        ))}
                      <option value={NEW}>
                        + Nouveau produit (pas dans la liste)
                      </option>
                    </Select>
                  </Field>
                  {l.productId === NEW && (
                    <>
                      <Field
                        label="Nom du produit"
                        hint="Il sera aussi ajouté à votre liste."
                        className="col-span-2"
                      >
                        <Input
                          value={l.newName}
                          maxLength={60}
                          placeholder="Ex. Espadon (P)"
                          onChange={(e) =>
                            update(l.key, { newName: e.target.value })
                          }
                        />
                      </Field>
                      <Field label="Acheté et vendu">
                        <Select
                          value={l.newForm}
                          onChange={(e) =>
                            update(l.key, {
                              newForm: e.target.value as Form,
                              qty: "",
                              crates: "",
                            })
                          }
                        >
                          <option value="crate">À la caisse</option>
                          <option value="kg">Au kilo</option>
                        </Select>
                      </Field>
                    </>
                  )}
                  {form && (
                    <>
                      <Field
                        label={form === "kg" ? "Poids" : "Nombre de caisses"}
                        hint={
                          form === "crate" ? "Une demi-caisse : 3,5" : undefined
                        }
                      >
                        <NumInput
                          unit={form === "kg" ? "kg" : "caisses"}
                          value={l.qty}
                          onChange={(v) => update(l.key, { qty: v })}
                        />
                      </Field>
                      <Field
                        label={
                          form === "kg" ? "Prix du kilo" : "Prix d'une caisse"
                        }
                      >
                        <NumInput
                          unit={form === "kg" ? "DH/kg" : "DH/caisse"}
                          className={form === "crate" ? "pr-20" : undefined}
                          value={l.price}
                          onChange={(v) => update(l.key, { price: v })}
                        />
                      </Field>
                      {form === "kg" && (
                        <Field
                          label="Nombre de caisses"
                          hint="Combien de caisses pour ce poids"
                          className="col-span-2 sm:col-span-1"
                        >
                          <NumInput
                            unit="caisses"
                            inputMode="numeric"
                            value={l.crates}
                            onChange={(v) => update(l.key, { crates: v })}
                          />
                        </Field>
                      )}
                      <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sea-50 px-3 py-2 text-sm text-sea-900 sm:col-span-3">
                        <span className="flex items-center gap-1.5">
                          <Package className="size-4" aria-hidden />
                          {form === "crate" &&
                          parse0(l.qty) > 0 &&
                          parse0(l.qty) !== real
                            ? `${crates(real)} à ranger (${n1(parse0(l.qty))} arrondi au-dessus)`
                            : crates(real)}
                        </span>
                        <span>
                          {amount > 0 && (
                            <span className="text-sea-800">
                              {qty(parse0(l.qty), form)} ×{" "}
                              {perUnit(parse0(l.price), form)} ={" "}
                            </span>
                          )}
                          <b className="font-semibold tabular">{dh(amount)}</b>
                        </span>
                      </div>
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
          onClick={() =>
            setLines((ls) => [
              ...ls,
              blank(Math.max(0, ...ls.map((x) => x.key)) + 1),
            ])
          }
        >
          <Plus />
          Ajouter un autre produit
        </Button>
      </Section>

      <Errors list={errors} />

      <div className="sticky bottom-[4.5rem] z-10 rounded-2xl border border-border bg-surface/95 p-3.5 shadow-lift backdrop-blur lg:bottom-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-6">
            <p className="text-xs text-ink-muted">
              Total achat
              <span className="block text-xl font-semibold text-ink tabular">
                {dh(total)}
              </span>
            </p>
            <p className="text-xs text-ink-muted">
              Total caisses
              <span className="block text-xl font-semibold text-ink tabular">
                {n1(totalCrates)}
              </span>
            </p>
          </div>
          <Button
            type="submit"
            variant="accent"
            size="lg"
            className="w-full sm:w-auto"
          >
            <Check />
            Enregistrer le bon
          </Button>
        </div>
      </div>
    </form>
  );
}

/* ───────────── One bon and its result ───────────── */

/** Where a purchase stands, as steps: bought → sent → money → costs → profit. */
function Progress({ st }: { st: ReturnType<typeof bonStats> }) {
  const sent = st.crates - st.cratesLeft;
  const gone = st.shares.length > 0;
  const steps = [
    { label: "Acheté", short: "Acheté", detail: dh(st.amount), done: true },
    {
      label: "Envoyé",
      short: "Envoyé",
      detail: `${n1(sent)} / ${crates(st.crates)}`,
      done: st.stock.length === 0,
    },
    {
      label: "Ventes saisies",
      short: "Ventes",
      detail: !gone
        ? "après l'envoi"
        : st.moneyDone
          ? dh(st.revenue)
          : "à saisir",
      done: gone && st.moneyDone,
    },
    {
      label: "Frais saisis",
      short: "Frais",
      detail: !gone
        ? "après l'envoi"
        : st.costsDone
          ? dh(st.costs)
          : "à saisir",
      done: gone && st.costsDone,
    },
    {
      label: "Gain",
      short: "Gain",
      detail: st.gain === null ? "quand tout est saisi" : signed(st.gain),
      done: st.complete,
    },
  ];
  const current = steps.findIndex((x) => !x.done);
  return (
    <ol
      className="grid grid-cols-5 gap-1.5 sm:gap-2"
      aria-label="Où en est cet achat"
    >
      {steps.map((x, i) => (
        <li
          key={x.label}
          className={cn(
            "flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-center ring-1 ring-inset sm:items-start sm:gap-1.5 sm:px-3 sm:py-2.5 sm:text-left",
            x.done
              ? "bg-emerald-50/70 ring-emerald-100"
              : i === current
                ? "bg-amber-50 ring-amber-200"
                : "bg-mist-50 ring-border/70",
          )}
        >
          <span
            className={cn(
              "grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold",
              x.done
                ? "bg-emerald-600 text-white"
                : i === current
                  ? "bg-amber-500 text-white"
                  : "bg-mist-200 text-mist-600",
            )}
          >
            {x.done ? <Check className="size-4" aria-hidden /> : i + 1}
          </span>
          <span className="min-w-0">
            <span className="block text-[11px] font-semibold text-ink sm:hidden">
              {x.short}
            </span>
            <span className="hidden text-sm font-semibold text-ink sm:block">
              {x.label}
              {i === current && (
                <span className="ml-1.5 text-xs font-medium text-amber-800">
                  · à faire
                </span>
              )}
            </span>
            <span
              className={cn(
                "hidden text-[13px] tabular sm:block",
                x.done ? "text-ink-soft" : "text-ink-muted",
              )}
            >
              {x.detail}
            </span>
            <span className="sr-only sm:hidden">
              {x.done ? "fait" : i === current ? "à faire" : "plus tard"} :{" "}
              {x.detail}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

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
  const next = bonNext(st);
  const waiting = st.shares.find(
    (x) =>
      (!st.moneyDone && x.money === null) || (st.moneyDone && x.costs === null),
  )?.truck;
  const nextLink =
    st.cratesLeft > 0
      ? { to: `/camions/nouveau?d=${today}`, label: "Charger un camion" }
      : waiting
        ? {
            to: `/camions/${waiting.id}`,
            label: `Ouvrir le camion ${waiting.city} (${names.seller(waiting.sellerId)})`,
          }
        : null;
  const effects = st.effects && [
    {
      key: "price",
      label: "Prix de vente",
      hint: "vendu plus cher ou moins cher que l'achat",
      value: st.effects.price,
      icon: Wallet,
    },
    {
      key: "lost",
      label: "Poisson jeté",
      hint: "déjà payé à l'achat",
      value: st.effects.lost,
      icon: TrendingDown,
    },
    {
      key: "costs",
      label: "Frais des camions",
      hint: "gasoil, location, glace…",
      value: st.effects.costs,
      icon: Truck,
    },
  ];

  return (
    <div className="animate-fade-up space-y-5">
      <PageTitle
        back={{ to: "/achats", label: "Achats" }}
        title={
          <span className="flex flex-wrap items-center gap-2.5">
            {bon.number}
            <StatusBadge done={st.complete} />
          </span>
        }
        subtitle={
          <>
            <Link
              to={`/comptes/fournisseur/${bon.supplierId}`}
              className="font-medium text-ink underline decoration-mist-300 underline-offset-2"
            >
              {names.supplier(bon.supplierId)}
            </Link>{" "}
            · acheté le{" "}
            <Link
              to={`/jour?d=${bon.date}`}
              className="underline decoration-mist-300 underline-offset-2"
            >
              {dayLong(bon.date)}
            </Link>
          </>
        }
        action={
          !locked && (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/achats/${bon.id}/modifier`}
                className={buttonClasses("secondary", "sm")}
              >
                <Pencil aria-hidden />
                Modifier
              </Link>
              {st.shares.length === 0 && (
                <ConfirmButton
                  label={
                    <>
                      <Trash2 /> Supprimer
                    </>
                  }
                  confirm="Oui, supprimer"
                  onConfirm={() => {
                    const res = run((s) => deleteBon(s, bon.id));
                    setErrors(res.errors);
                    if (res.errors.length === 0)
                      navigate("/achats", { replace: true });
                  }}
                />
              )}
            </div>
          )
        }
      />
      <Errors list={errors} />
      {locked && (
        <Note>
          Le compte de ce fournisseur est clôturé pour cette date : le bon ne
          peut plus changer.
        </Note>
      )}

      <Progress st={st} />
      {next && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-start gap-2 text-sm text-amber-950">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden />
            <span>
              <b className="font-semibold">Prochaine étape :</b> {next}.
            </span>
          </p>
          {nextLink && (
            <Link to={nextLink.to} className={buttonClasses("primary", "lg", "w-full shrink-0 sm:w-auto")}>
              <Truck aria-hidden />
              {nextLink.label}
            </Link>
          )}
        </div>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[1.25fr_1fr]">
        <div className="space-y-5">
          <Section title="1. Ce qui a été acheté">
            <ul className="divide-y divide-border/70">
              {bon.lots.map((l) => {
                const s = lotStock(state, l);
                return (
                  <li key={l.id} className="py-3 first:pt-0">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-medium text-ink">
                        {names.product(l.productId)}
                      </p>
                      <p className="font-semibold text-ink tabular">
                        {dh(lotAmount(l))}
                      </p>
                    </div>
                    <p className="mt-0.5 text-[13px] text-ink-soft">
                      {qty(l.qty, l.form)} × {perUnit(l.price, l.form)}
                      {(l.form === "kg" || l.crates !== l.qty) && (
                        <> · rangé dans {crates(l.crates)}</>
                      )}
                    </p>
                    {s.left > 0 && (
                      <p className="mt-1 text-xs font-medium text-sea-800">
                        Pas encore envoyé : {qty(s.left, l.form)}
                        {l.form === "kg" ? ` (${crates(s.cratesLeft)})` : ""}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="mt-1 flex items-center justify-between border-t-2 border-border pt-3 font-semibold text-ink">
              <span>Total · {crates(st.crates)}</span>
              <span className="tabular">{dh(st.amount)}</span>
            </div>
          </Section>

          <OrdersSection bon={bon} />

          <Section title="2. Où est parti ce poisson ?">
            {departures.length === 0 ? (
              <Empty
                icon={Truck}
                title="Pas encore envoyé"
                body="Ce poisson attend dans le mini-stock."
                action={
                  <Link to={`/camions/nouveau?d=${today}`} className={buttonClasses("primary")}>
                    <Truck aria-hidden />
                    Charger un camion
                  </Link>
                }
              />
            ) : (
              <ul className="space-y-3">
                {departures.map(({ truck, crates: n }) => {
                  const mine = st.shares.filter((x) => x.truck.id === truck.id);
                  const money = mine.every((x) => x.money !== null)
                    ? mine.reduce((a, x) => a + (x.money ?? 0), 0)
                    : null;
                  const shared = truckProducts(state, truck).some((p) =>
                    p.sources.some((x) => x.bon.id !== bon.id),
                  );
                  return (
                    <li key={truck.id}>
                      <Link
                        to={`/camions/${truck.id}`}
                        className="block rounded-xl border border-border p-3.5 hover:bg-mist-50"
                      >
                        <p className="flex items-center gap-2 font-medium text-ink">
                          <Truck className="size-4 text-ink-soft" aria-hidden />
                          {truck.city} · {names.seller(truck.sellerId)}
                        </p>
                        <p className="mt-0.5 text-[13px] text-ink-soft">
                          {cratesGone(n)} le {dayShort(truck.date)}
                          {shared
                            ? " · camion partagé avec un autre achat"
                            : ""}
                        </p>
                        <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-soft">
                          <span>
                            Ventes{" "}
                            <b
                              className={cn(
                                "font-semibold tabular",
                                money === null ? "text-amber-800" : "text-ink",
                              )}
                            >
                              {money === null ? "à saisir" : dh(money)}
                            </b>
                          </span>
                          <span>
                            Frais{" "}
                            <b
                              className={cn(
                                "font-semibold tabular",
                                truck.costsDone ? "text-ink" : "text-amber-800",
                              )}
                            >
                              {truck.costsDone
                                ? dh(
                                    mine.reduce(
                                      (a, x) => a + (x.costs ?? 0),
                                      0,
                                    ),
                                  )
                                : "à saisir"}
                            </b>
                          </span>
                        </p>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {departures.length > 0 && st.cratesLeft > 0 && (
              <p className="mt-3 text-[13px] text-sea-800">
                Il reste {crates(st.cratesLeft)} dans le mini-stock.
              </p>
            )}
          </Section>
        </div>

        <Section
          title="3. Gain de cet achat"
          action={st.complete && st.estimated ? <EstimatedBadge /> : undefined}
        >
          <Line label={st.complete ? "Ventes" : "Ventes saisies jusqu'ici"}>
            {dh(st.revenue)}
          </Line>
          <Line label="− Prix d'achat">{signed(-st.amount)}</Line>
          <Line
            label={
              st.costsEstimated
                ? "− Part des frais des camions"
                : "− Frais des camions"
            }
          >
            {signed(-st.costs)}
          </Line>
          <div className="mt-2 flex items-center justify-between gap-3 rounded-xl bg-mist-50 px-3 py-3">
            <span className="font-semibold text-ink">
              = {st.estimated ? "Gain estimé" : "Gain"}
            </span>
            <Gain value={st.gain} className="text-xl" />
          </div>
          {!st.complete && (
            <p className="mt-3 text-[13px] text-ink-soft">
              Le gain s'affiche quand tout le poisson est parti et que l'argent
              et les frais des camions sont saisis. Le poisson en stock n'est
              pas une perte.
            </p>
          )}
          {st.estimated && (
            <Note className="mt-3">
              {st.moneyEstimated
                ? "Le même produit de plusieurs achats est dans un camion : l'argent et les pertes sont partagés selon les quantités, et les frais selon les caisses."
                : "Un camion contient aussi d'autres achats : ses frais sont partagés selon les caisses."}
            </Note>
          )}
          {effects && (
            <details className="group mt-4 border-t border-border/70 pt-3">
              <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-ink">
                Pourquoi ce gain ?
                <ChevronDown
                  className="size-4 transition-transform group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <p className="mt-1 text-[13px] text-ink-muted">
                Les trois raisons additionnées donnent le gain.
              </p>
              <ul className="mt-2 space-y-2">
                {effects.map((e) => (
                  <li
                    key={e.key}
                    className="flex items-start justify-between gap-3 rounded-xl bg-mist-50 px-3 py-2.5"
                  >
                    <span className="flex gap-2.5">
                      <e.icon
                        className="mt-0.5 size-4 shrink-0 text-ink-soft"
                        aria-hidden
                      />
                      <span>
                        <span className="block text-sm font-medium text-ink">
                          {e.label}
                        </span>
                        <span className="block text-xs text-ink-muted">
                          {e.hint}
                        </span>
                      </span>
                    </span>
                    <span
                      className={cn(
                        "font-semibold tabular",
                        e.value < 0 ? "text-rose-700" : "text-emerald-700",
                      )}
                    >
                      {signed(e.value)}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Section>
      </div>
    </div>
  );
}
