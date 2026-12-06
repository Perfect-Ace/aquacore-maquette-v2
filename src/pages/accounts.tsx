import { useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router";
import { Anchor, Check, ChevronRight, HandCoins, Lock, Package, PackageCheck, PackageX, Plus, Trash2, Truck, Undo2, Wallet } from "lucide-react";
import {
  Badge, Button, Card, ConfirmButton, buttonClasses, Empty, Errors, Field, Input, Line, Note, NumInput, PageTitle, Section, Select, Tabs, Tile,
} from "@/components/ui";
import {
  type Entry, addCrateReturn, addPayment, closeAccount, closingErrors, crateTracker, deleteEntry, entries, isLocked, lastClosing,
  partyClosings, type Season, type SeasonPart, seasons, summarize, undoClosing,
} from "@/data/logic";
import { useStore } from "@/data/store";
import type { Day, Kind, Method, State, Summary } from "@/data/types";
import { addDays, crates, dayLong, dayShort, dh, parse0, signed } from "@/lib/format";
import { cn } from "@/lib/utils";

/** What is still owed, in words (an overpayment is an advance, not a debt). */
function moneyText(kind: Kind, money: number) {
  if (money === 0) return "Compte à jour";
  if (money < 0) return kind === "supplier" ? "Avance chez lui" : "Reçu en trop";
  return kind === "supplier" ? "Reste à payer" : "Reste à recevoir";
}

/* ───────────── All accounts ───────────── */

const SLUG = { supplier: "fournisseurs", seller: "vendeurs" } as const;
const TITLE = { supplier: "Fournisseurs", seller: "Vendeurs" } as const;

/** First day of a season: the day after the previous closing, else its first operation. */
const startOf = (x: Season) => (x.from ? addDays(x.from, 1) : x.first);

function period(start: Day | null, end: Day | null) {
  if (!start) return end ? `Jusqu'au ${dayShort(end)}` : "Aucune opération";
  return end ? `Du ${dayShort(start)} au ${dayShort(end)}` : `Depuis le ${dayShort(start)}`;
}

/** Totals of a season, for some of its accounts. */
function totals(parts: SeasonPart[]) {
  const add = (f: (x: Summary) => number) => parts.reduce((a, p) => a + f(p.summary), 0);
  return {
    money: add((x) => x.money),
    crates: add((x) => x.crates),
    moneyIn: add((x) => x.moneyIn),
    moneyOut: add((x) => x.moneyOut),
    openingMoney: add((x) => x.openingMoney),
    openingCrates: add((x) => x.openingCrates),
  };
}

/** The two figures that matter, always shown the same way: money and crates. */
function Figures({ kind, money, crateCount, size = "md" }: { kind: Kind; money: number; crateCount: number; size?: "md" | "lg" }) {
  const supplier = kind === "supplier";
  const big = size === "lg";
  const value = big ? "text-xl sm:text-2xl lg:text-xl xl:text-2xl" : "text-base sm:text-lg lg:text-base xl:text-lg";
  return (
    <div className="grid grid-cols-2 gap-2 [&>div]:min-w-0">
      <div className={cn("rounded-xl bg-navy-50 ring-1 ring-navy-100 ring-inset", big ? "px-3.5 py-3" : "px-3 py-2")}>
        <p className="flex items-center gap-1.5 text-xs text-navy-800">
          <Wallet className="size-3.5 shrink-0" aria-hidden />
          {moneyText(kind, money)}
        </p>
        <p className={cn("font-bold tracking-tight text-navy-950 tabular", value)}>{dh(Math.abs(money))}</p>
      </div>
      <div className={cn("rounded-xl bg-sea-50 ring-1 ring-sea-100 ring-inset", big ? "px-3.5 py-3" : "px-3 py-2")}>
        <p className="flex items-center gap-1.5 text-xs text-sea-800">
          <Package className="size-3.5 shrink-0" aria-hidden />
          {supplier ? "Caisses à rendre" : "Caisses pas revenues"}
        </p>
        <p className={cn("font-bold tracking-tight text-sea-900 tabular", value)}>{crates(crateCount)}</p>
      </div>
    </div>
  );
}

function KindIcon({ kind, className }: { kind: Kind; className?: string }) {
  return (
    <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl text-white", kind === "supplier" ? "bg-navy-900" : "bg-sea-600", className)}>
      {kind === "supplier" ? <Anchor className="size-[18px]" aria-hidden /> : <Truck className="size-[18px]" aria-hidden />}
    </span>
  );
}

/** Every season, in progress first: suppliers and sellers closed on the same day share one season. */
function seasonOptions(state: State) {
  const all = [...seasons(state, "supplier"), ...seasons(state, "seller")];
  const ends = [...new Set(all.filter((x) => x.end).map((x) => x.end!))].sort().reverse();
  const label = (end: Day | null) => {
    const starts = all.filter((x) => x.end === end).map(startOf).filter((d): d is Day => d !== null).sort();
    return end ? period(starts[0] ?? null, end) : `En cours · ${period(starts[0] ?? null, null).toLowerCase()}`;
  };
  return [{ end: null as Day | null, label: label(null) }, ...ends.map((end) => ({ end: end as Day | null, label: label(end) }))];
}

/** "Saison : [▾]" — pick a season, the page shows that one. */
function SeasonPicker({ value, onChange }: { value: Day | null; onChange: (end: Day | null) => void }) {
  const { state } = useStore();
  const options = seasonOptions(state);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <label htmlFor="saison" className="text-sm font-semibold text-ink">
        Saison
      </label>
      <Select id="saison" className="min-w-64 font-medium" value={value ?? ""} onChange={(e) => onChange((e.target.value || null) as Day | null)}>
        {options.map((o) => (
          <option key={o.end ?? "now"} value={o.end ?? ""}>
            {o.end ? `${o.label} · clôturée` : o.label}
          </option>
        ))}
      </Select>
      {value ? (
        <Badge>
          <Lock aria-hidden />
          Clôturée le {dayShort(value)}
        </Badge>
      ) : (
        <Badge tone="success">
          <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
          Pas encore clôturée
        </Badge>
      )}
    </div>
  );
}

/** The chosen season from the address (?saison=…), the one in progress if absent or unknown. */
function useSeason() {
  const { state } = useStore();
  const [params, setParams] = useSearchParams();
  const asked = params.get("saison");
  const end = seasonOptions(state).some((o) => o.end === asked) ? (asked as Day) : null;
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) if (v) next.set(k, v); else next.delete(k);
    setParams(next, { replace: true });
  };
  return { end, params, set };
}

export function AccountsPage() {
  const c = crateTracker(useStore().state);
  const { end, set } = useSeason();
  return (
    <div className="animate-fade-up space-y-5">
      <PageTitle title="Comptes" subtitle="Choisissez une saison. Touchez Fournisseurs ou Vendeurs pour voir tout l'historique." />

      <Card className="p-4">
        <SeasonPicker value={end} onChange={(e) => set({ saison: e })} />
      </Card>

      <div className="grid divide-y-2 divide-mist-200 lg:grid-cols-2 lg:divide-x-2 lg:divide-y-0">
        <SeasonColumn kind="supplier" end={end} />
        <SeasonColumn kind="seller" end={end} />
      </div>

      <Section title="Où sont les caisses ?" subtitle={`Aujourd'hui · ${crates(c.owed)} à rendre aux fournisseurs, tous comptes confondus`}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile icon={Anchor} label="Pleines, en stock" value={c.inStock} />
          <Tile icon={Truck} label="Avec les vendeurs" value={c.withSellers} sub="retour pas encore saisi" />
          <Tile icon={PackageCheck} label="Vides, chez vous" value={c.empties} sub="prêtes à être rendues" />
          <Tile icon={PackageX} label="Manquantes" value={<span className={c.missing ? "text-amber-800" : undefined}>{c.missing}</span>} sub="pas revenues des camions" />
        </div>
      </Section>
    </div>
  );
}

function SeasonColumn({ kind, end }: { kind: Kind; end: Day | null }) {
  const { state } = useStore();
  const supplier = kind === "supplier";
  const parties = supplier ? state.suppliers : state.sellers;
  const season = seasons(state, kind).find((x) => x.end === end);
  const rows = (season?.parts ?? [])
    .map((p) => {
      const from = end ? (state.closings.find((c) => c.kind === kind && c.partyId === p.partyId && c.date === end)?.from ?? null) : (lastClosing(state, kind, p.partyId)?.date ?? null);
      return { ...p, name: parties.find((x) => x.id === p.partyId)?.name ?? "?", start: from ? addDays(from, 1) : (p.entries[0]?.date ?? null) };
    })
    .sort((a, b) => b.summary.money - a.summary.money);
  const t = totals(season?.parts ?? []);

  return (
    <section aria-labelledby={`col-${kind}`} className="min-w-0 space-y-3 py-5 first:pt-0 last:pb-0 lg:px-5 lg:py-0 lg:first:pl-0 lg:last:pr-0">
      <Link
        to={`/comptes/${SLUG[kind]}${end ? `?saison=${end}` : ""}`}
        className="-mx-2 flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors hover:bg-mist-100"
      >
        <KindIcon kind={kind} />
        <span className="min-w-0 flex-1">
          <span id={`col-${kind}`} className="block text-lg font-semibold tracking-tight text-ink">{TITLE[kind]}</span>
          <span className="block text-xs text-ink-muted">{supplier ? "Ce que vous leur devez" : "Ce qu'ils vous doivent"}</span>
        </span>
        <span className="flex items-center gap-0.5 text-sm font-medium text-sea-700">
          Historique
          <ChevronRight className="size-4" aria-hidden />
        </span>
      </Link>

      <Card className="p-4 sm:p-5">
        {!season ? (
          <Note>{TITLE[kind]} : pas clôturés ce jour-là.</Note>
        ) : (
          <>
            <Figures kind={kind} money={t.money} crateCount={t.crates} size="lg" />
            <p className="mt-2 text-xs text-ink-muted tabular">
              Reporté {dh(t.openingMoney)} · {supplier ? "achats" : "ventes"} {dh(t.moneyIn)} · {supplier ? "versé" : "reçu"} {dh(t.moneyOut)}
              {!supplier && !end && " · seulement l'argent des ventes déjà saisi"}
            </p>
            <ul className="mt-3 divide-y divide-border/70">
              {rows.map((r) => (
                <li key={r.partyId}>
                  <Link
                    to={`/comptes/${SLUG[kind]}?compte=${r.partyId}${end ? `&saison=${end}` : ""}`}
                    className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-mist-50"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-mist-100 font-semibold text-ink-soft">{r.name.slice(0, 1).toUpperCase()}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">{r.name}</span>
                      <span className="block text-xs text-ink-muted">{period(r.start, end)}</span>
                    </span>
                    <span className="text-right tabular">
                      <span className="block text-sm font-semibold text-navy-950">{dh(Math.abs(r.summary.money))}</span>
                      <span className="block text-xs font-medium text-sea-800">{crates(r.summary.crates)}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-mist-400" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
            {rows.length === 0 && (
              <Empty icon={Wallet} title="Aucun compte" action={<Link to="/listes" className="font-medium text-sea-700 underline">Ajouter dans Listes</Link>} />
            )}
          </>
        )}
      </Card>
    </section>
  );
}

/* ───────────── All suppliers, or all sellers: history of one season ───────────── */

export function KindPage({ kind }: { kind: Kind }) {
  const { state } = useStore();
  const { end, params, set } = useSeason();
  const parties = kind === "supplier" ? state.suppliers : state.sellers;
  const who = parties.some((p) => p.id === params.get("compte")) ? params.get("compte")! : "all";
  const season = seasons(state, kind).find((x) => x.end === end);
  const name = (id: string) => parties.find((p) => p.id === id)?.name ?? "?";

  return (
    <div className="animate-fade-up space-y-5">
      <PageTitle back={{ to: `/comptes${end ? `?saison=${end}` : ""}`, label: "Comptes" }} title={TITLE[kind]} subtitle="Choisissez une saison et un compte" />
      <Card className="space-y-3 p-4">
        <SeasonPicker value={end} onChange={(e) => set({ saison: e })} />
        {parties.length > 1 && (
          <Tabs
            label="Compte"
            value={who}
            onChange={(v) => set({ compte: v === "all" ? null : v })}
            options={[{ id: "all", label: "Tous" }, ...parties.map((p) => ({ id: p.id, label: p.name }))]}
          />
        )}
      </Card>
      {who !== "all" && (
        <Link to={`/comptes/${kind === "supplier" ? "fournisseur" : "vendeur"}/${who}`} className={buttonClasses("secondary", "md", "w-full sm:w-auto")}>
          <Wallet aria-hidden />
          Ouvrir le compte de {name(who)}
        </Link>
      )}
      {season ? (
        <SeasonCard
          key={`${season.end ?? "now"}-${who}`}
          kind={kind}
          season={season}
          parts={season.parts.filter((p) => who === "all" || p.partyId === who)}
          showNames={who === "all"}
          name={name}
        />
      ) : (
        <Note>{TITLE[kind]} : pas clôturés ce jour-là.</Note>
      )}
    </div>
  );
}

function SeasonCard({ kind, season, parts, showNames, name }: {
  kind: Kind;
  season: Season;
  parts: SeasonPart[];
  showNames: boolean;
  name: (id: string) => string;
}) {
  const supplier = kind === "supplier";
  const t = totals(parts);
  const slug = supplier ? "fournisseur" : "vendeur";
  const current = season.end === null;

  if (parts.length === 0) return <Note>Ce compte n'a pas été clôturé ce jour-là.</Note>;
  return (
    <>
      <Card className="p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold text-ink">{period(startOf(season), season.end)}</p>
          {current ? (
            <Badge tone="success">
              <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
              En cours
            </Badge>
          ) : (
            <Badge>
              <Lock aria-hidden />
              Clôturée le {dayShort(season.end!)}
            </Badge>
          )}
        </div>
        <Figures kind={kind} money={t.money} crateCount={t.crates} />
        <div className="mt-3 grid gap-x-8 sm:grid-cols-2">
          <div>
            <Line label="Reporté de la saison d'avant">{dh(t.openingMoney)}</Line>
            <Line label={supplier ? "Achats" : "Ventes"}>{signed(t.moneyIn)}</Line>
            <Line label={supplier ? "Argent versé" : "Argent reçu"}>{signed(-t.moneyOut)}</Line>
          </div>
          <div>
            <Line label="Caisses reportées">{t.openingCrates}</Line>
            <Line label={supplier ? "Caisses prises" : "Caisses parties"}>{sumCrates(parts, "in")}</Line>
            <Line label={supplier ? "Caisses rendues" : "Caisses revenues"}>{sumCrates(parts, "out")}</Line>
          </div>
        </div>
        {showNames && parts.length > 1 && (
          <ul className="mt-3 divide-y divide-border/70 border-t border-border/70">
            {parts.map((p) => (
              <li key={p.partyId}>
                <Link to={`/comptes/${slug}/${p.partyId}`} className="flex items-center justify-between gap-3 py-2 text-sm hover:underline">
                  <span className="min-w-0 truncate font-medium text-ink">{name(p.partyId)}</span>
                  <span className="text-right tabular">
                    <span className="font-semibold text-navy-950">{dh(Math.abs(p.summary.money))}</span>
                    <span className="ml-2 text-xs font-medium text-sea-800">{crates(p.summary.crates)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <History kind={kind} parts={parts} showNames={showNames} name={name} />
    </>
  );
}

const sumCrates = (parts: SeasonPart[], way: "in" | "out") => {
  const n = parts.reduce((a, p) => a + (way === "in" ? p.summary.cratesIn : p.summary.cratesOut), 0);
  return n ? `${way === "in" ? "+" : "−"}${n}` : 0;
};

/* ───────────── History: one clear line per operation ───────────── */

type OpType = Entry["type"];
type Filter = "all" | OpType;
/** What each kind of operation is called, and how it looks. Same words everywhere. */
const OPS: Record<Kind, { id: OpType; label: string; one: string; many: string }[]> = {
  supplier: [
    { id: "bon", label: "Achats", one: "achat", many: "achats" },
    { id: "payment", label: "Argent versé", one: "versement", many: "versements" },
    { id: "crates", label: "Caisses rendues", one: "retour de caisses", many: "retours de caisses" },
  ],
  seller: [
    { id: "truck", label: "Ventes", one: "vente", many: "ventes" },
    { id: "payment", label: "Argent reçu", one: "paiement reçu", many: "paiements reçus" },
  ],
};
const LOOK: Record<OpType, { icon: React.ElementType; box: string; amount: string }> = {
  bon: { icon: Anchor, box: "bg-navy-50 text-navy-800 ring-navy-100", amount: "text-navy-950" },
  truck: { icon: Truck, box: "bg-navy-50 text-navy-800 ring-navy-100", amount: "text-navy-950" },
  payment: { icon: HandCoins, box: "bg-emerald-50 text-emerald-800 ring-emerald-100", amount: "text-emerald-800" },
  crates: { icon: PackageCheck, box: "bg-sea-50 text-sea-800 ring-sea-100", amount: "text-sea-900" },
};

type Op = Entry & { partyId: string; seq: number };

function History({ kind, parts, showNames, name }: { kind: Kind; parts: SeasonPart[]; showNames: boolean; name: (id: string) => string }) {
  const [filter, setFilter] = useState<Filter>("all");
  const types = OPS[kind];

  // Newest on top; same-day operations keep their order, reversed.
  let seq = 0;
  const all: Op[] = parts.flatMap((p) => p.entries.map((e) => ({ ...e, partyId: p.partyId, seq: seq++ })));
  all.sort((a, b) => b.date.localeCompare(a.date) || b.seq - a.seq);
  const ops = filter === "all" ? all : all.filter((e) => e.type === filter);
  const days = [...new Set(ops.map((e) => e.date))];
  const count = (id: OpType) => all.filter((e) => e.type === id).length;
  const chosen = types.find((x) => x.id === filter);
  const total = chosen ? ops.reduce((a, e) => a + (e.type === "crates" ? e.cratesOut : e.moneyIn + e.moneyOut), 0) : 0;

  return (
    <Card className="p-4 sm:p-5">
      <h2 className="text-[15px] font-semibold tracking-tight text-ink">Historique</h2>
      <p className="mt-0.5 mb-3 text-[13px] text-ink-muted">Du plus récent au plus ancien. Choisissez ce que vous cherchez :</p>
      <div role="group" aria-label="Type d'opération" className="flex flex-wrap gap-2">
        {[{ id: "all" as Filter, label: "Tout", n: all.length }, ...types.map((x) => ({ id: x.id as Filter, label: x.label, n: count(x.id) }))].map((o) => {
          const Icon = o.id === "all" ? null : LOOK[o.id as OpType].icon;
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={filter === o.id}
              onClick={() => setFilter(o.id)}
              className={cn(
                "inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors",
                filter === o.id ? "border-navy-900 bg-navy-900 text-white" : "border-border bg-surface text-ink-soft hover:bg-mist-50 hover:text-ink",
              )}
            >
              {Icon && <Icon className="size-4" aria-hidden />}
              {o.label}
              <span className={cn("rounded-full px-1.5 text-xs tabular", filter === o.id ? "bg-white/20" : "bg-mist-100")}>{o.n}</span>
            </button>
          );
        })}
      </div>

      {chosen && ops.length > 0 && (
        <p className="mt-3 rounded-xl bg-mist-50 px-3.5 py-2.5 text-sm text-ink-soft">
          {ops.length} {ops.length > 1 ? chosen.many : chosen.one} ·{" "}
          <b className="font-semibold text-ink tabular">{chosen.id === "crates" ? crates(total) : dh(total)}</b> au total
        </p>
      )}

      {ops.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">Rien de ce type dans cette saison.</p>
      ) : (
        <div className="mt-4 space-y-4">
          {days.map((d) => (
            <div key={d}>
              <p className="mb-1.5 text-[13px] font-semibold text-ink-soft first-letter:uppercase">{dayLong(d)}</p>
              <ul className="space-y-2">
                {ops
                  .filter((e) => e.date === d)
                  .map((e) => (
                    <OperationRow key={e.id} kind={kind} op={e} who={showNames ? name(e.partyId) : null} />
                  ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function OperationRow({ kind, op: e, who }: { kind: Kind; op: Op; who: string | null }) {
  const supplier = kind === "supplier";
  const look = LOOK[e.type];
  const to = e.type === "bon" ? `/achats/${e.id}` : e.type === "truck" ? `/camions/${e.id}` : null;
  const noMoney = e.type === "truck" && e.detail === "Argent à saisir";

  // In plain words: what happened, and what it did to the account.
  const title =
    e.type === "bon" ? `Achat ${e.label}` : e.type === "truck" ? `Vente ${e.label}` : e.type === "payment" ? (supplier ? "Argent versé" : "Argent reçu") : "Caisses rendues";
  const detail =
    e.type === "bon" ? `${crates(e.cratesIn)} prises`
    : e.type === "truck" ? `${crates(e.cratesIn)} parties${e.cratesOut ? ` · ${e.cratesOut} revenues` : " · retour à saisir"}`
    : e.type === "payment" ? e.detail
    : e.detail;
  const amount = e.type === "crates" ? crates(e.cratesOut) : noMoney ? "À saisir" : dh(e.moneyIn + e.moneyOut);
  const effect =
    e.type === "bon" ? "à payer en plus"
    : e.type === "truck" ? (noMoney ? "argent pas encore saisi" : "à recevoir en plus")
    : e.type === "payment" ? (supplier ? "payé, la dette baisse" : "reçu, la dette baisse")
    : "rendues au fournisseur";
  const Icon = look.icon;

  return (
    <li className="rounded-xl border border-border/80 bg-surface">
      <div className="flex items-start gap-3 p-3">
        <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl ring-1 ring-inset", look.box)}>
          <Icon className="size-[18px]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          {to ? (
            <Link to={to} className="text-sm font-semibold text-ink underline decoration-mist-300 underline-offset-2">
              {title}
            </Link>
          ) : (
            <p className="text-sm font-semibold text-ink">{title}</p>
          )}
          <p className="text-xs break-words text-ink-muted">{[who, detail].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className={cn("text-base font-bold tabular", noMoney ? "text-amber-800" : look.amount)}>{amount}</p>
          <p className="text-xs text-ink-muted">{effect}</p>
        </div>
      </div>
    </li>
  );
}

/* ───────────── One account ───────────── */

export function AccountPage({ kind }: { kind: Kind }) {
  const { id = "" } = useParams();
  const { state, run } = useStore();
  const [errors, setErrors] = useState<string[]>([]);
  const [limit, setLimit] = useState(12);
  const party = (kind === "supplier" ? state.suppliers : state.sellers).find((p) => p.id === id);
  if (!party) return <Navigate to="/comptes" replace />;

  const last = lastClosing(state, kind, id);
  const sum = summarize(state, kind, id, last?.date ?? null, null);
  const history = entries(state, kind, id).reverse();
  const closings = partyClosings(state, kind, id);
  const supplier = kind === "supplier";

  return (
    <div className="animate-fade-up space-y-5">
      <PageTitle
        back={{ to: `/comptes/${SLUG[kind]}?compte=${id}`, label: TITLE[kind] }}
        title={party.name}
        subtitle={supplier ? "Compte fournisseur" : "Compte vendeur"}
      />

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Section title="Compte aujourd'hui" subtitle={last ? `Depuis la clôture du ${dayShort(last.date)}` : "Depuis le début"}>
          <Recap kind={kind} sum={sum} />
        </Section>

        <div className="min-w-0 space-y-5">
          <PaymentForm kind={kind} partyId={id} />
          {supplier && <CratesForm supplierId={id} />}
        </div>
      </div>

      <ClosingForm kind={kind} partyId={id} />

      {closings.length > 0 && (
        <Section title="Clôtures passées">
          <div className="space-y-3">
            {closings.map((c, i) => (
              <details key={c.id} className="rounded-xl border border-border p-3.5">
                <summary className="flex min-h-9 cursor-pointer flex-wrap items-center justify-between gap-2 text-sm font-medium text-ink">
                  <span className="flex items-center gap-2">
                    <Lock className="size-4 text-sea-700" aria-hidden />
                    Clôture du {dayShort(c.date)}
                  </span>
                  <span className="tabular">{dh(c.summary.money)} reportés</span>
                </summary>
                <div className="mt-3 border-t border-border pt-3">
                  <Recap kind={kind} sum={c.summary} />
                  {i === 0 && (
                    <ConfirmButton
                      className="mt-3"
                      label={<><Undo2 /> Annuler cette clôture</>}
                      confirm="Oui, annuler la clôture"
                      onConfirm={() => setErrors(run((s) => undoClosing(s, c.id)).errors)}
                    />
                  )}
                </div>
              </details>
            ))}
          </div>
        </Section>
      )}

      <Section title="Historique" subtitle="Du plus récent au plus ancien">
        <Errors list={errors} />
        {history.length === 0 ? (
          <Empty icon={Wallet} title="Aucune opération" />
        ) : (
          <ul className="divide-y divide-border/70">
            {history.slice(0, limit).map((e) => (
              <HistoryRow
                key={e.id}
                entry={e}
                locked={isLocked(state, kind, id, e.date)}
                onDelete={() => setErrors(run((s) => deleteEntry(s, e.id)).errors)}
              />
            ))}
          </ul>
        )}
        {history.length > limit && (
          <Button variant="secondary" className="mt-3 w-full" onClick={() => setLimit(limit + 20)}>
            Voir plus ({history.length - limit})
          </Button>
        )}
      </Section>
    </div>
  );
}

function Recap({ kind, sum }: { kind: Kind; sum: Summary }) {
  const supplier = kind === "supplier";
  return (
    <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
      <div>
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
          <Wallet className="size-4 text-sea-700" aria-hidden />
          Argent
        </p>
        <Line label="Reporté">{dh(sum.openingMoney)}</Line>
        <Line label={supplier ? "Achats" : "Ventes"}>{signed(sum.moneyIn)}</Line>
        <Line label={supplier ? "Versements" : "Argent reçu"}>{signed(-sum.moneyOut)}</Line>
        <Line label={moneyText(kind, sum.money)} strong>
          <span className="text-base">{dh(Math.abs(sum.money))}</span>
        </Line>
      </div>
      <div>
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
          <Package className="size-4 text-sea-700" aria-hidden />
          Caisses
        </p>
        <Line label="Reportées">{sum.openingCrates}</Line>
        <Line label={supplier ? "Prises" : "Parties"}>{sum.cratesIn ? `+${sum.cratesIn}` : 0}</Line>
        <Line label={supplier ? "Rendues" : "Revenues"}>{sum.cratesOut ? `−${sum.cratesOut}` : 0}</Line>
        <Line label={supplier ? "Reste à rendre" : "Pas revenues"} strong>
          <span className="text-base">{sum.crates}</span>
        </Line>
      </div>
    </div>
  );
}

function HistoryRow({ entry: e, locked, onDelete }: { entry: Entry; locked: boolean; onDelete: () => void }) {
  const to = e.type === "bon" ? `/achats/${e.id}` : e.type === "truck" ? `/camions/${e.id}` : null;
  const Icon = e.type === "bon" ? Anchor : e.type === "truck" ? Truck : e.type === "crates" ? PackageCheck : HandCoins;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", to ? "bg-mist-100 text-ink-soft" : "bg-sea-50 text-sea-800")}>
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        {to ? (
          <Link to={to} className="font-medium text-ink underline decoration-mist-300 underline-offset-2">
            {e.label}
          </Link>
        ) : (
          <span className="font-medium text-ink">{e.label}</span>
        )}
        <p className="text-xs break-words text-ink-muted">
          {dayShort(e.date)}
          {e.detail ? ` · ${e.detail}` : ""}
        </p>
      </div>
      <div className="text-right text-sm tabular">
        {e.type !== "crates" && <p className="font-semibold text-ink">{signed(e.moneyIn - e.moneyOut)}</p>}
        {e.cratesIn + e.cratesOut > 0 && (
          <p className="text-xs text-ink-muted">
            {[e.cratesIn && `+${e.cratesIn}`, e.cratesOut && `−${e.cratesOut}`].filter(Boolean).join(" / ")} caisses
          </p>
        )}
      </div>
      {!to &&
        (locked ? (
          <Badge>
            <Lock aria-hidden />
            Clôturé
          </Badge>
        ) : (
          <ConfirmButton label={<Trash2 aria-label={`Supprimer : ${e.label} du ${dayShort(e.date)}`} />} confirm="Supprimer" onConfirm={onDelete} />
        ))}
    </li>
  );
}

function PaymentForm({ kind, partyId }: { kind: Kind; partyId: string }) {
  const { today, run } = useStore();
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<Method>(kind === "supplier" ? "virement" : "especes");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = parse0(amount);
    const res = run((s) => addPayment(s, { kind, partyId, date, amount: value, method, note: note.trim() }, today));
    setErrors(res.errors);
    setSaved(res.errors.length ? "" : `${dh(value)} enregistrés.`);
    if (res.errors.length === 0) {
      setAmount("");
      setNote("");
    }
  };

  return (
    <Section title={kind === "supplier" ? "Ajouter un versement" : "Ajouter de l'argent reçu"}>
      <form onSubmit={submit} noValidate className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Montant">
            <NumInput unit="DH" value={amount} onChange={setAmount} />
          </Field>
          <Field label="Date">
            <Input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Moyen">
            <Select value={method} onChange={(e) => setMethod(e.target.value as Method)}>
              <option value="virement">Virement</option>
              <option value="especes">Espèces</option>
            </Select>
          </Field>
          <Field label="Remarque (facultatif)">
            <Input value={note} maxLength={80} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
        <Errors list={errors} />
        {saved && <Note tone="success">{saved}</Note>}
        <Button type="submit" variant="accent" className="w-full">
          <Plus />
          Enregistrer
        </Button>
      </form>
    </Section>
  );
}

function CratesForm({ supplierId }: { supplierId: string }) {
  const { state, today, run } = useStore();
  const [date, setDate] = useState(today);
  const [count, setCount] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = parse0(count);
    const res = run((s) => addCrateReturn(s, { supplierId, date, crates: n, note: "" }, today));
    setErrors(res.errors);
    setSaved(res.errors.length ? "" : `${crates(n)} rendues.`);
    if (res.errors.length === 0) setCount("");
  };

  return (
    <Section title="Rendre des caisses vides" subtitle={`${crates(crateTracker(state).empties)} vides chez vous`}>
      <form onSubmit={submit} noValidate className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nombre">
            <NumInput unit="caisses" inputMode="numeric" value={count} onChange={setCount} />
          </Field>
          <Field label="Date">
            <Input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <Errors list={errors} />
        {saved && <Note tone="success">{saved}</Note>}
        <Button type="submit" variant="secondary" className="w-full">
          <PackageCheck />
          Enregistrer le retour
        </Button>
      </form>
    </Section>
  );
}

function ClosingForm({ kind, partyId }: { kind: Kind; partyId: string }) {
  const { state, today, run } = useStore();
  const [date, setDate] = useState(today);
  const [closedId, setClosedId] = useState("");
  const last = lastClosing(state, kind, partyId);
  const from = last?.date ?? null;
  const done = closedId !== "" && last?.id === closedId;
  const blocked = closingErrors(state, kind, partyId, date, today);
  const sum = blocked.length === 0 ? summarize(state, kind, partyId, from, date) : null;

  return (
    <Section
      title={
        <span className="flex items-center gap-2">
          <Lock className="size-4 text-sea-700" aria-hidden />
          Clôturer le compte
        </span>
      }
      subtitle="Vérifiez le récapitulatif, puis clôturez. Ce qui reste est reporté sur la période suivante."
    >
      <div className="space-y-4">
        <Field label={from ? `Du lendemain du ${dayShort(from)} jusqu'au` : "Depuis le début jusqu'au"} className="sm:max-w-xs">
          <Input
            type="date"
            value={date}
            max={today}
            onChange={(e) => {
              setClosedId("");
              setDate(e.target.value);
            }}
          />
        </Field>
        {done ? (
          <Note tone="success">Compte clôturé au {dayShort(date)}</Note>
        ) : sum ? (
          <>
            <Recap kind={kind} sum={sum} />
            <Note>
              Après la clôture, les opérations jusqu'à cette date ne pourront plus changer. Vous pourrez annuler la dernière clôture.
            </Note>
            <Button
              size="lg"
              className="w-full sm:w-auto"
              onClick={() => {
                const res = run((s) => closeAccount(s, kind, partyId, date, today));
                if (res.errors.length === 0) setClosedId(res.id);
              }}
            >
              <Check />
              Clôturer au {dayShort(date)}
            </Button>
          </>
        ) : (
          <Note tone="warning">
            {blocked.map((b) => (
              <p key={b}>{b}</p>
            ))}
            {kind === "seller" && blocked.some((b) => b.includes("à saisir")) && (
              <p className="mt-1">Saisissez ces retours, ou choisissez une date plus ancienne.</p>
            )}
          </Note>
        )}
      </div>
    </Section>
  );
}
