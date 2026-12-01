import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Navigate, RouterProvider, createBrowserRouter } from "react-router";
import "./index.css";
import { Shell } from "@/components/shell";
import { StoreProvider } from "@/data/store";
import { AccountPage, AccountsPage } from "@/pages/accounts";
import { AnalysisPage } from "@/pages/analysis";
import { DayPage } from "@/pages/day";
import { ListsPage } from "@/pages/lists";
import { PurchaseFormPage, PurchasePage, PurchasesPage } from "@/pages/purchases";
import { TruckFormPage, TruckPage, TrucksPage } from "@/pages/trucks";

const router = createBrowserRouter([
  {
    element: <Shell />,
    children: [
      { path: "/jour", element: <DayPage /> },
      { path: "/achats", element: <PurchasesPage /> },
      { path: "/achats/nouveau", element: <PurchaseFormPage /> },
      { path: "/achats/:id", element: <PurchasePage /> },
      { path: "/achats/:id/modifier", element: <PurchaseFormPage /> },
      { path: "/camions", element: <TrucksPage /> },
      { path: "/camions/nouveau", element: <TruckFormPage /> },
      { path: "/camions/:id", element: <TruckPage /> },
      { path: "/camions/:id/modifier", element: <TruckFormPage /> },
      { path: "/comptes", element: <AccountsPage /> },
      { path: "/comptes/fournisseur/:id", element: <AccountPage key="supplier" kind="supplier" /> },
      { path: "/comptes/vendeur/:id", element: <AccountPage key="seller" kind="seller" /> },
      { path: "/analyse", element: <AnalysisPage /> },
      { path: "/listes", element: <ListsPage /> },
      { path: "*", element: <Navigate to="/jour" replace /> },
    ],
  },
], { basename: import.meta.env.BASE_URL });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <StoreProvider>
      <RouterProvider router={router} />
    </StoreProvider>
  </StrictMode>,
);
