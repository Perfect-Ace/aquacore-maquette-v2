import { useEffect } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { BarChart3, CalendarDays, ListChecks, ShoppingBasket, Truck, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo, LogoMark } from "./logo";

const NAV = [
  { to: "/calendrier", label: "Calendrier", icon: CalendarDays },
  { to: "/achats", label: "Achats", icon: ShoppingBasket },
  { to: "/camions", label: "Camions", icon: Truck },
  { to: "/comptes", label: "Comptes", icon: Wallet },
  { to: "/analyse", label: "Analyse", icon: BarChart3 },
  { to: "/listes", label: "Listes", icon: ListChecks },
];

export function Shell() {
  const { pathname } = useLocation();
  useEffect(() => {
    // Braces matter: some browsers return a Promise here, which React would take for a cleanup function.
    window.scrollTo(0, 0);
  }, [pathname]);
  // A full day is opened from the calendar, so the calendar stays lit there.
  const active = (to: string, isActive: boolean) => isActive || (to === "/calendrier" && pathname === "/jour");

  return (
    <div className="min-h-dvh">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 flex-col bg-navy-950 text-white lg:flex">
        <div className="px-5 pt-5 pb-6">
          <Logo tone="light" />
        </div>
        <nav aria-label="Menu" className="flex-1 space-y-1 px-3">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  "flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
                  active(to, isActive) ? "bg-white/10 text-white" : "text-mist-300 hover:bg-white/5 hover:text-white",
                )
              }
            >
              <Icon className="size-[18px]" aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
        <p className="border-t border-white/10 px-5 py-4 text-xs text-mist-300">
          Maquette : données d'exemple, gardées dans ce navigateur.
        </p>
      </aside>

      <div className="lg:pl-56">
        <header className="sticky top-0 z-20 border-b border-border/70 bg-background/90 backdrop-blur-lg">
          <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
            <Link to="/calendrier" className="flex items-center gap-2 lg:hidden">
              <LogoMark className="size-8" />
              <span className="font-semibold tracking-tight">AquaCore</span>
            </Link>
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 ring-1 ring-amber-200">Maquette</span>
            <span
              title="Anas Fizazi"
              className="ml-auto grid size-9 place-items-center rounded-full bg-gradient-to-br from-sea-600 to-sea-800 text-[13px] font-semibold text-white"
            >
              AF
            </span>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 pt-5 pb-28 sm:px-6 lg:pb-12">
          <Outlet />
        </main>
      </div>

      <nav aria-label="Menu" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-safe backdrop-blur lg:hidden">
        <div className="mx-auto grid h-16 max-w-lg grid-cols-6">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn("flex min-w-0 flex-col items-center justify-center gap-1 text-[11px] font-medium", active(to, isActive) ? "text-sea-700" : "text-ink-muted")
              }
            >
              <Icon className="size-5" aria-hidden />
              {label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
