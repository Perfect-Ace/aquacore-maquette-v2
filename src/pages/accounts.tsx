import { useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router";
import { Anchor, Check, ChevronRight, HandCoins, Lock, Package, PackageCheck, PackageX, Plus, Trash2, Truck, Undo2, Wallet } from "lucide-react";
import {
  Badge, Button, ConfirmButton, Empty, Errors, Field, Input, Line, Note, NumInput, PageTitle, Section, Select, Tabs, Tile,
} from "@/components/ui";
import {
  type Entry, addCrateReturn, addPayment, closeAccount, closingErrors, crateTracker, deleteEntry, entries, isLocked, lastClosing,
  partyClosings, summarize, undoClosing,
} from "@/data/logic";
import { useStore } from "@/data/store";
import type { Kind, Method, Summary } from "@/data/types";
import { crates, dayShort, dh, parse0, signed } from "@/lib/format";
import { cn } from "@/lib/utils";

/** What is still owed, in words (an overpayment is an advance, not a debt). */
function moneyText(kind: Kind, money: number) {
  if (money === 0) return "Compte à jour";
  if (money < 0) return kind === "supplier" ? "Avance chez lui" : "Reçu en trop";
  return kind === "supplier" ? "Reste à payer" : "Reste à recevoir";
}

/* ───────────── All accounts ───────────── */

export function AccountsPage() {
  const { state } = useStore();
  const [params, setParams] = useSearchParams();
  const kind: Kind = params.get("type") === "vendeurs" ? "seller" : "supplier";
  const parties = kind === "supplier" ? state.suppliers : state.sellers;
  const rows = parties
    .map((p) => ({ ...p, sum: summarize(state, kind, p.id, null, null), last: lastClosing(state, kind, p.id) }))
    .sort((a, b) => b.sum.money - a.sum.money);
  const total = rows.reduce((a, r) => a + r.sum.money, 0);
  const c = crateTracker(state);

  return (
    <div className="animate-fade-up space-y-5">
      <PageTitle title="Comptes" subtitle="Ce qui reste à payer ou à recevoir. Un paiement ne change jamais le gain." />
      <Tabs
        label="Type de compte"
        value={kind}
        onChange={(k) => setParams(k === "seller" ? { type: "vendeurs" } : {}, { replace: true })}
        options={[
          { id: "supplier", label: "Fournisseurs" },
          { id: "seller", label: "Vendeurs" },
        ]}
      />

      <Section
        title={kind === "supplier" ? "Total à payer aux fournisseurs" : "Total à recevoir des vendeurs"}
        subtitle={kind === "seller" ? "Seulement les ventes dont l'argent est déjà saisi" : undefined}
      >
        <p className="text-3xl font-bold tracking-tight text-ink tabular">{dh(total)}</p>
      </Section>

      <div className="grid gap-3 md:grid-cols-2">
        {rows.map((r) => (
          <Link
            key={r.id}
            to={`/comptes/${kind === "supplier" ? "fournisseur" : "vendeur"}/${r.id}`}
            className="rounded-card border border-border/80 bg-surface p-4 shadow-card transition-shadow hover:shadow-lift"
          >
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sea-50 font-semibold text-sea-800 ring-1 ring-sea-100 ring-inset">
                {r.name.slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink">{r.name}</p>
                <p className="text-xs text-ink-muted">{r.last ? `Dernière clôture : ${dayShort(r.last.date)}` : "Jamais clôturé"}</p>
              </div>
              <ChevronRight className="size-4 text-mist-400" aria-hidden />
            </div>
            <div className="mt-3 flex flex-wrap items-end justify-between gap-2 border-t border-border/70 pt-3 text-xs text-ink-muted">
              <span>
                {moneyText(kind, r.sum.money)}
                <span className="block text-lg font-semibold text-ink tabular">{dh(Math.abs(r.sum.money))}</span>
              </span>
              <span className="text-right">
                {kind === "supplier" ? "À rendre" : "Pas revenues"}
                <span className="block text-lg font-semibold text-ink tabular">{crates(r.sum.crates)}</span>
              </span>
            </div>
          </Link>
        ))}
      </div>
      {rows.length === 0 && (
        <Empty
          icon={Wallet}
          title="Aucun compte"
          action={
            <Link to="/listes" className="font-medium text-sea-700 underline">
              Ajouter dans Listes
            </Link>
          }
        />
      )}

      <Section title="Où sont les caisses ?" subtitle={`${crates(c.owed)} à rendre aux fournisseurs, tous comptes confondus`}>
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
        back={{ to: supplier ? "/comptes" : "/comptes?type=vendeurs", label: supplier ? "Fournisseurs" : "Vendeurs" }}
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
