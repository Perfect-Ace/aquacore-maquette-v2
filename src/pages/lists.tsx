import { useState } from "react";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button, ConfirmButton, Errors, Field, FormBadge, Input, Note, PageTitle, Section, Select, Tabs } from "@/components/ui";
import { addCustomer, addParty, addProduct, isUsed, removeItem } from "@/data/logic";
import { useStore } from "@/data/store";
import type { Form, Kind } from "@/data/types";

type Tab = "products" | Kind | "customer";

/** The separate screen where he creates products, suppliers, sellers and customers. */
export function ListsPage() {
  const { state, run, reset } = useStore();
  const [tab, setTab] = useState<Tab>("products");
  const [name, setName] = useState("");
  const [extra, setExtra] = useState("");
  const [form, setForm] = useState<Form>("crate");
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState("");

  const text = {
    products: { title: "Nouveau produit", name: "Nom du produit", placeholder: "Ex. Merlan (G)", extra: "" },
    supplier: { title: "Nouveau fournisseur", name: "Nom du fournisseur", placeholder: "Ex. Mareyeur Ben Salah", extra: "Ville (facultatif)" },
    seller: { title: "Nouveau chauffeur-vendeur", name: "Nom", placeholder: "Ex. Youssef", extra: "Matricule du camion (facultatif)" },
    customer: { title: "Nouveau client", name: "Nom du client", placeholder: "Ex. Poissonnerie Atlas", extra: "Ville (facultatif)" },
  }[tab];

  const items: { id: string; name: string; detail?: string; form?: Form }[] = (
    tab === "products"
      ? state.products.map((p) => ({ id: p.id, name: p.name, form: p.form }))
      : tab === "supplier"
        ? state.suppliers.map((p) => ({ id: p.id, name: p.name, detail: p.city }))
        : tab === "seller"
          ? state.sellers.map((p) => ({ id: p.id, name: p.name, detail: p.plate }))
          : state.customers.map((p) => ({ id: p.id, name: p.name, detail: p.city }))
  ).sort((a, b) => a.name.localeCompare(b.name, "fr"));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = run((s) =>
      tab === "products" ? addProduct(s, name, form) : tab === "customer" ? addCustomer(s, name, extra) : addParty(s, tab, name, extra),
    );
    setErrors(res.errors);
    setSaved(res.errors.length ? "" : `« ${name.trim()} » ajouté.`);
    if (res.errors.length === 0) {
      setName("");
      setExtra("");
    }
  };

  return (
    <div className="animate-fade-up space-y-5">
      <PageTitle title="Listes" subtitle="Vos produits, fournisseurs, vendeurs et clients." />
      <Tabs
        label="Choisir une liste"
        value={tab}
        onChange={(t) => {
          setTab(t);
          setErrors([]);
          setSaved("");
          setName("");
          setExtra("");
        }}
        options={[
          { id: "products", label: "Produits" },
          { id: "supplier", label: "Fournisseurs" },
          { id: "seller", label: "Vendeurs" },
          { id: "customer", label: "Clients" },
        ]}
      />

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Section title={text.title}>
          <form onSubmit={submit} noValidate className="space-y-3">
            <Field label={text.name}>
              <Input value={name} maxLength={60} placeholder={text.placeholder} onChange={(e) => setName(e.target.value)} />
            </Field>
            {tab === "products" ? (
              <Field label="Acheté et vendu" hint="Le même produit est vendu comme il est acheté.">
                <Select value={form} onChange={(e) => setForm(e.target.value as Form)}>
                  <option value="crate">À la caisse</option>
                  <option value="kg">Au kilo</option>
                </Select>
              </Field>
            ) : (
              <Field label={text.extra}>
                <Input value={extra} maxLength={60} onChange={(e) => setExtra(e.target.value)} />
              </Field>
            )}
            <Errors list={errors} />
            {saved && <Note tone="success">{saved}</Note>}
            <Button type="submit" variant="accent" className="w-full">
              <Plus />
              Ajouter
            </Button>
          </form>
        </Section>

        <Section title={`${items.length} dans la liste`}>
          <ul className="divide-y divide-border/70">
            {items.map((it) => (
              <li key={it.id} className="flex min-h-14 flex-wrap items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <p className="font-medium break-words text-ink">{it.name}</p>
                  {it.detail && <p className="text-xs text-ink-muted">{it.detail}</p>}
                </div>
                {it.form && <FormBadge form={it.form} />}
                {!isUsed(state, it.id) && (
                  <ConfirmButton
                    label={<Trash2 aria-label={`Supprimer ${it.name}`} />}
                    confirm="Supprimer"
                    onConfirm={() => {
                      setSaved("");
                      setErrors(run((s) => removeItem(s, it.id)).errors);
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        </Section>
      </div>

      <Section title="Données de la maquette" subtitle="Tout est gardé dans ce navigateur, sur cet appareil. Rien n'est envoyé en ligne.">
        <ConfirmButton
          label={<><RotateCcw /> Réinitialiser les données d'exemple</>}
          confirm="Oui, tout effacer et recommencer"
          onConfirm={() => {
            reset();
            setErrors([]);
            setSaved("");
          }}
        />
      </Section>
    </div>
  );
}
