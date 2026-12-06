import type { ReactNode } from "react";
import { AlertTriangle, Lightbulb, MapPin, Store, TrendingDown, TrendingUp } from "lucide-react";
import { Section } from "@/components/ui";
import { type cityGains, type productGains, type supplierGains, truckStats } from "@/data/logic";
import { useNames, useStore } from "@/data/store";
import type { Form, Truck } from "@/data/types";
import { dh0, n1, percent, plural, signed } from "@/lib/format";
import { cn } from "@/lib/utils";

type Products = ReturnType<typeof productGains>;
type Cities = ReturnType<typeof cityGains>;
type Suppliers = ReturnType<typeof supplierGains>;

const unit = (form: Form) => (form === "kg" ? "kg" : "caisse");
const perUnit = (v: number, form: Form) => `${signed(Math.round(v))} par ${unit(form)}`;
const B = ({ children }: { children: ReactNode }) => <b className="font-semibold text-ink">{children}</b>;

type Tone = "good" | "bad" | "warn" | "tip";
const TONES: Record<Tone, { icon: React.ElementType; box: string; label: string }> = {
  good: { icon: TrendingUp, box: "bg-emerald-50 text-emerald-700 ring-emerald-100", label: "Point fort" },
  bad: { icon: TrendingDown, box: "bg-rose-50 text-rose-700 ring-rose-100", label: "Perte" },
  warn: { icon: AlertTriangle, box: "bg-amber-50 text-amber-700 ring-amber-100", label: "À surveiller" },
  tip: { icon: Lightbulb, box: "bg-sea-50 text-sea-700 ring-sea-100", label: "À comparer" },
};

/** The few conclusions worth acting on, written as sentences. */
export function Insights({ products, cities, suppliers, trucks }: { products: Products; cities: Cities; suppliers: Suppliers; trucks: Truck[] }) {
  const { state } = useStore();
  const names = useNames();
  const items: { tone: Tone; text: ReactNode; action: string }[] = [];

  const best = products[0];
  if (best && best.gain > 0)
    items.push({
      tone: "good",
      text: (
        <>
          <B>{names.product(best.productId)}</B> rapporte le plus : <B>{signed(Math.round(best.gain))}</B> sur la période, soit{" "}
          <B>{perUnit(best.perUnit, best.form)}</B> après les frais.
        </>
      ),
      action: "C'est le produit à acheter en priorité quand son prix d'achat reste le même.",
    });

  const worst = products.at(-1);
  if (worst && worst !== best && worst.gain < 0)
    items.push({
      tone: "bad",
      text: (
        <>
          <B>{names.product(worst.productId)}</B> fait perdre de l'argent : <B>{signed(Math.round(worst.gain))}</B>, soit{" "}
          <B>{perUnit(worst.perUnit, worst.form)}</B> après les frais.
        </>
      ),
      action: "Négociez son prix d'achat, vendez-le plus cher, ou achetez-en moins.",
    });
  else if (worst && worst !== best)
    items.push({
      tone: "tip",
      text: (
        <>
          <B>{names.product(worst.productId)}</B> rapporte le moins : <B>{perUnit(worst.perUnit, worst.form)}</B> après les frais.
        </>
      ),
      action: "Il gagne encore de l'argent, mais c'est le premier à réduire si la place manque dans les camions.",
    });

  // A city where one trip doesn't carry enough to pay its own costs.
  const short = cities
    .filter((c) => c.breakEven === null || c.breakEven > c.avgCrates)
    .sort((a, b) => a.gain - b.gain)[0];
  if (short)
    items.push({
      tone: "bad",
      text:
        short.breakEven === null ? (
          <>
            À <B>{short.city}</B>, le poisson se vend en dessous de son prix d'achat : même sans les frais, le voyage perd.
          </>
        ) : (
          <>
            À <B>{short.city}</B>, un camion doit vendre <B>{Math.ceil(short.breakEven)} caisses</B> pour payer ses frais (
            {dh0(short.costPerTrip)}), mais il en emporte <B>{n1(short.avgCrates)}</B> en moyenne.
          </>
        ),
      action: short.breakEven === null ? "Revoyez les prix de vente dans cette ville." : "Chargez plus par voyage, ou combinez cette ville avec une autre sur le même trajet.",
    });
  else if (cities.length > 1) {
    const top = [...cities].sort((a, b) => b.gain / b.trips - a.gain / a.trips)[0]!;
    items.push({
      tone: "good",
      text: (
        <>
          <B>{top.city}</B> est la ville la plus rentable : <B>{signed(Math.round(top.gain / top.trips))} par voyage</B>. Les{" "}
          {Math.ceil(top.breakEven ?? 0)} premières caisses paient les frais, le reste est du gain.
        </>
      ),
      action: "Toutes les villes paient leurs frais. Envoyez les voyages en plus vers celle-ci en premier.",
    });
  }

  // Where the most fish is thrown away (one product in one city, at least 2 trips).
  const spots = new Map<string, { productId: string; city: string; trips: number; sent: number; lost: number; form: Form }>();
  for (const t of trucks)
    for (const p of truckStats(state, t).products) {
      const key = `${p.productId}|${t.city}`;
      const x = spots.get(key) ?? { productId: p.productId, city: t.city, trips: 0, sent: 0, lost: 0, form: p.form };
      x.trips += 1;
      x.sent += p.qty;
      x.lost += p.lost;
      spots.set(key, x);
    }
  const spot = [...spots.values()].filter((x) => x.trips >= 2 && x.sent > 0).sort((a, b) => b.lost / b.sent - a.lost / a.sent)[0];
  if (spot && spot.lost / spot.sent >= 0.08)
    items.push({
      tone: "warn",
      text: (
        <>
          <B>{names.product(spot.productId)}</B> à <B>{spot.city}</B> : <B>{percent(spot.lost / spot.sent)}</B> jeté (
          {n1(spot.lost / spot.trips)} {unit(spot.form)}
          {spot.form === "crate" && spot.lost / spot.trips >= 2 ? "s" : ""} par voyage).
        </>
      ),
      action: "Envoyez-en un peu moins dans cette ville : le poisson jeté est déjà payé.",
    });

  if (suppliers.length > 1) {
    const [hi, lo] = [suppliers[0]!, suppliers.at(-1)!];
    items.push({
      tone: "tip",
      text: (
        <>
          Chez <B>{names.supplier(hi.supplierId)}</B>, 100 DH achetés rapportent <B>{signed(Math.round(hi.perHundred))}</B>,{" "}
          {lo.perHundred < 0 ? (
            <>
              alors que chez <B>{names.supplier(lo.supplierId)}</B> ils font perdre <B>{dh0(-lo.perHundred)}</B>.
            </>
          ) : (
            <>
              contre <B>{signed(Math.round(lo.perHundred))}</B> chez <B>{names.supplier(lo.supplierId)}</B>.
            </>
          )}
        </>
      ),
      action:
        hi.lostRate < lo.lostRate
          ? `Son poisson se jette moins (${percent(hi.lostRate)} contre ${percent(lo.lostRate)}) : à privilégier quand les prix sont proches.`
          : "À privilégier quand les prix sont proches.",
    });
  }

  if (!items.length) return null;
  return (
    <Section title="À retenir" subtitle="Calculé sur la période choisie : des pistes pour décider, pas des règles.">
      <ul className="divide-y divide-border">
        {items.map((it, i) => {
          const tone = TONES[it.tone];
          return (
            <li key={i} className="flex gap-3 py-3 first:pt-0 last:pb-0">
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl ring-1 ring-inset", tone.box)}>
                <tone.icon className="size-[18px]" aria-hidden />
              </span>
              <div className="min-w-0 text-sm text-ink-soft">
                <p className="text-[11px] font-semibold tracking-wide text-ink-muted uppercase">{tone.label}</p>
                <p className="mt-0.5 leading-snug">{it.text}</p>
                <p className="mt-1 text-[13px] text-ink-muted">→ {it.action}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** Products ranked by what they really leave, after the fish, thrown-away fish and their share of the costs. */
export function ProductRanking({ products }: { products: Products }) {
  const names = useNames();
  const max = Math.max(1, ...products.map((p) => Math.abs(p.gain)));
  return (
    <Section
      title="Ce que rapporte chaque produit"
      subtitle="Après le prix d'achat, le poisson jeté et sa part des frais du camion (partagés par caisse)."
    >
      <ul className="space-y-3.5">
        {products.map((p) => (
          <li key={p.productId}>
            <div className="flex items-start justify-between gap-3 text-sm">
              <span className="min-w-0">
                <b className="font-semibold text-ink">{names.product(p.productId)}</b>
                <span className="block text-xs text-ink-muted">
                  {perUnit(p.perUnit, p.form)} · {percent(p.lostRate)} jeté · {plural(p.trips, "voyage")}
                </span>
              </span>
              <span className={cn("shrink-0 font-semibold tabular", p.gain < 0 ? "text-rose-700" : "text-emerald-700")}>{signed(Math.round(p.gain))}</span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-mist-100" aria-hidden>
              <div className={cn("h-2 rounded-full", p.gain < 0 ? "bg-loss" : "bg-sales")} style={{ width: `${(Math.abs(p.gain) / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Each supplier: what 100 DH bought from him really brought back. */
export function SupplierCards({ suppliers }: { suppliers: Suppliers }) {
  const names = useNames();
  if (!suppliers.length) return null;
  return (
    <Section title="Par fournisseur" subtitle="Achats terminés : ce que rapportent 100 DH achetés chez lui, après tout.">
      <div className="grid gap-3 sm:grid-cols-2">
        {suppliers.map((x) => (
          <div key={x.supplierId} className="rounded-xl border border-border p-3.5">
            <p className="flex items-center gap-1.5 font-semibold text-ink">
              <Store className="size-4 text-sea-700" aria-hidden />
              <span className="truncate">{names.supplier(x.supplierId)}</span>
            </p>
            <p className="mt-2 text-xs text-ink-muted">Pour 100 DH achetés</p>
            <p className={cn("text-xl font-semibold tabular", x.perHundred < 0 ? "text-rose-700" : "text-ink")}>
              {x.perHundred < 0 ? dh0(-x.perHundred) : signed(Math.round(x.perHundred))}{" "}
              <span className="text-sm font-normal text-ink-soft">{x.perHundred < 0 ? "perdus" : "gagnés"}</span>
            </p>
            <div className="mt-2 space-y-1 text-[13px] text-ink-soft">
              <p>
                {plural(x.bons, "achat")} · <B>{dh0(x.amount)}</B> achetés · gain <B>{signed(Math.round(x.gain))}</B>
              </p>
              <p>
                Poisson jeté : <B>{percent(x.lostRate)}</B> de la valeur achetée
              </p>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

/** How many of a trip's crates go to paying its costs, and how many make the gain. */
export function BreakEven({ c }: { c: Cities[number] }) {
  if (c.breakEven === null)
    return (
      <p className="mt-2.5 flex items-start gap-1.5 border-t border-border pt-2.5 text-[13px] font-medium text-rose-800">
        <TrendingDown className="mt-0.5 size-4 shrink-0" aria-hidden />
        Le poisson se vend sous son prix d'achat : les frais ne sont jamais payés.
      </p>
    );
  const need = Math.ceil(c.breakEven);
  const losing = c.breakEven > c.avgCrates;
  const part = Math.min(1, c.breakEven / c.avgCrates);
  return (
    <div className="mt-2.5 border-t border-border pt-2.5 text-[13px]">
      <p className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-ink-muted uppercase">
        <MapPin className="size-3.5" aria-hidden />
        Un voyage
      </p>
      <div className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-mist-100" aria-hidden>
        {losing ? (
          <div className="w-full bg-loss" />
        ) : (
          <>
            <div className="bg-amber-400" style={{ width: `${part * 100}%` }} />
            <div className="flex-1 bg-sales" />
          </>
        )}
      </div>
      <p className={cn("mt-1.5 leading-snug", losing ? "font-medium text-rose-800" : "text-ink-soft")}>
        {losing ? (
          <>
            Il faut vendre <B>{need} caisses</B> pour payer les frais ({dh0(c.costPerTrip)}), le camion en emporte {n1(c.avgCrates)}.
          </>
        ) : (
          <>
            Sur <B>{n1(c.avgCrates)} caisses</B>, les <B>{need}</B> premières paient les frais ({dh0(c.costPerTrip)}), le reste fait le gain.
          </>
        )}
      </p>
    </div>
  );
}
