import { useEffect } from "react";
import { Link, useParams } from "react-router";
import { ArrowLeft, Printer } from "lucide-react";
import { LogoMark } from "@/components/logo";
import { Button, buttonClasses } from "@/components/ui";
import { orderTotal } from "@/data/logic";
import { useStore } from "@/data/store";
import { dayLong, dh, n1 } from "@/lib/format";

/**
 * The customer's quote (devis), alone on its own page, laid out for A4.
 * "Enregistrer en PDF" uses the browser's print window (Save as PDF), on phone and computer.
 */
export function QuotePage() {
  const { id } = useParams();
  const { state } = useStore();
  const order = state.orders.find((o) => o.id === id);
  const truck = order && state.trucks.find((t) => t.id === order.truckId);
  const customer = order && state.customers.find((c) => c.id === order.customerId);
  const seller = truck && state.sellers.find((v) => v.id === truck.sellerId);

  // The PDF file takes its name from the page title.
  useEffect(() => {
    if (order && customer) document.title = `Devis ${order.number} - ${customer.name}`;
    return () => {
      document.title = "AquaCore · Maquette v2";
    };
  }, [order, customer]);

  if (!order || !customer)
    return (
      <main className="grid min-h-dvh place-items-center p-6 text-center">
        <div>
          <p className="font-semibold text-ink">Ce devis n'existe plus.</p>
          <Link to="/camions" className="mt-2 inline-block text-sm text-sea-700 underline">
            Retour aux camions
          </Link>
        </div>
      </main>
    );

  const product = (pid: string) => state.products.find((p) => p.id === pid);
  const total = orderTotal(order);

  return (
    <div className="min-h-dvh bg-mist-100 px-3 py-4 sm:py-8 print:bg-white print:p-0">
      <style>{"@page { size: A4; margin: 14mm; }"}</style>

      <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2 print:hidden">
        <Link to={truck ? `/camions/${truck.id}` : `/achats/${order.bonId}`} className={buttonClasses("ghost", "md")}>
          <ArrowLeft aria-hidden />
          {truck ? `Camion ${truck.number}` : `Achat ${state.bons.find((b) => b.id === order.bonId)?.number ?? ""}`}
        </Link>
        <Button variant="primary" onClick={() => window.print()}>
          <Printer />
          Enregistrer en PDF / Imprimer
        </Button>
        <p className="w-full text-right text-xs text-ink-muted">
          Dans la fenêtre qui s'ouvre, choisissez « Enregistrer en PDF », puis envoyez le fichier au client (WhatsApp, e-mail…).
        </p>
      </div>

      <article className="mx-auto max-w-[210mm] rounded-2xl bg-white p-6 text-ink shadow-lift sm:p-12 print:max-w-none print:rounded-none print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-6 border-b-2 border-navy-900 pb-6">
          <div className="flex items-center gap-3">
            <LogoMark className="size-12" />
            <div>
              <p className="text-xl font-bold tracking-tight">AquaCore</p>
              <p className="text-sm text-ink-soft">Poisson frais · Port d'Agadir</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-3xl font-bold tracking-tight text-navy-900">DEVIS</p>
            <p className="mt-1 text-sm text-ink-soft">
              N° <b className="font-semibold text-ink">{order.number}</b>
            </p>
            <p className="text-sm text-ink-soft first-letter:uppercase">{dayLong(truck ? truck.date : order.date)}</p>
          </div>
        </header>

        <section className="mt-6 grid gap-4 sm:grid-cols-2 print:grid-cols-2">
          <div className="rounded-xl bg-mist-50 p-4 print:border print:border-mist-200 print:bg-white">
            <p className="text-xs font-semibold tracking-wide text-ink-muted uppercase">Client</p>
            <p className="mt-1 text-lg font-semibold">{customer.name}</p>
            {customer.city && <p className="text-sm text-ink-soft">{customer.city}</p>}
          </div>
          <div className="rounded-xl bg-mist-50 p-4 print:border print:border-mist-200 print:bg-white">
            <p className="text-xs font-semibold tracking-wide text-ink-muted uppercase">Livraison</p>
            {truck ? (
              <>
                <p className="mt-1 font-semibold">{truck.city}</p>
                <p className="text-sm text-ink-soft">
                  Camion {truck.number} · {seller?.name}
                  {seller?.plate ? ` (${seller.plate})` : ""}
                </p>
              </>
            ) : (
              <>
                <p className="mt-1 font-semibold">Par camion</p>
                <p className="text-sm text-ink-soft">Date et chauffeur confirmés au départ</p>
              </>
            )}
          </div>
        </section>

        <table className="mt-8 w-full text-sm">
          <thead>
            <tr className="border-b border-mist-300 text-left text-xs tracking-wide text-ink-muted uppercase">
              <th className="py-2 pr-2 font-semibold">Produit</th>
              <th className="px-2 py-2 text-right font-semibold">Quantité</th>
              <th className="px-2 py-2 text-right font-semibold">Prix unitaire</th>
              <th className="py-2 pl-2 text-right font-semibold">Total</th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((l) => {
              const p = product(l.productId);
              const kg = p?.form === "kg";
              return (
                <tr key={l.productId} className="border-b border-mist-200">
                  <td className="py-3 pr-2 font-medium">{p?.name}</td>
                  <td className="px-2 py-3 text-right tabular">
                    {n1(l.qty)} {kg ? "kg" : l.qty >= 2 ? "caisses" : "caisse"}
                  </td>
                  <td className="px-2 py-3 text-right tabular">
                    {dh(l.price)} / {kg ? "kg" : "caisse"}
                  </td>
                  <td className="py-3 pl-2 text-right font-semibold tabular">{dh(l.qty * l.price)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="mt-4 flex justify-end">
          <div className="w-full max-w-xs rounded-xl bg-navy-900 px-4 py-3 text-white print:border-2 print:border-navy-900 print:bg-white print:text-navy-900">
            <p className="flex items-baseline justify-between gap-4">
              <span className="text-sm">Total à payer</span>
              <span className="text-2xl font-bold tabular">{dh(total)}</span>
            </p>
          </div>
        </div>

        {order.note && (
          <p className="mt-6 rounded-xl border border-mist-200 p-3 text-sm">
            <b className="font-semibold">Remarque :</b> {order.note}
          </p>
        )}

        <footer className="mt-10 border-t border-mist-200 pt-4 text-xs text-ink-muted">
          <p>Paiement à la livraison, au vendeur du camion. Prix en dirhams (DH).</p>
          <p>Quantités : caisses ou kilos, selon le produit. Le poids réel peut varier légèrement.</p>
        </footer>
      </article>
    </div>
  );
}
