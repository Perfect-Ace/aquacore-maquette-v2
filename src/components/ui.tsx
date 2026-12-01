import { useState } from "react";
import { Link } from "react-router";
import { AlertCircle, ArrowLeft, CheckCircle2, ChevronDown, Clock3, Info, Package, Weight } from "lucide-react";
import type { Form } from "@/data/types";
import { signed } from "@/lib/format";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("min-w-0 rounded-card border border-border/80 bg-surface shadow-card", className)} {...props} />;
}

const variants = {
  primary: "bg-primary text-white shadow-sm hover:bg-primary-hover active:bg-navy-950",
  accent: "bg-accent-strong text-white shadow-sm shadow-sea-900/10 hover:bg-sea-700 active:bg-sea-800",
  secondary: "border border-border bg-surface text-ink shadow-sm hover:border-mist-300 hover:bg-mist-50",
  ghost: "text-ink-soft hover:bg-mist-100 hover:text-ink",
  danger: "bg-rose-600 text-white hover:bg-rose-700",
} as const;
const sizes = {
  sm: "h-9 gap-1.5 rounded-lg px-3 text-[13px]",
  md: "h-11 gap-2 rounded-xl px-4 text-sm",
  lg: "h-12 gap-2 rounded-xl px-5 text-[15px]",
} as const;
type Variant = keyof typeof variants;
type Size = keyof typeof sizes;

export const buttonClasses = (variant: Variant = "primary", size: Size = "md", className?: string) =>
  cn(
    "inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition-colors select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
    variants[variant],
    sizes[size],
    className,
  );

export function Button({ variant, size, className, type = "button", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button type={type} className={buttonClasses(variant, size, className)} {...props} />;
}

/** Asks once more, in place, before something that removes data. */
export function ConfirmButton({ label, confirm, onConfirm, className }: { label: React.ReactNode; confirm: string; onConfirm: () => void; className?: string }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <Button variant="ghost" size="sm" className={cn("text-rose-700 hover:bg-rose-50 hover:text-rose-800", className)} onClick={() => setAsking(true)}>
        {label}
      </Button>
    );
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1.5", className)}>
      <Button variant="danger" size="sm" autoFocus onClick={() => { setAsking(false); onConfirm(); }}>
        {confirm}
      </Button>
      <Button variant="secondary" size="sm" onClick={() => setAsking(false)}>
        Non
      </Button>
    </span>
  );
}

const tones = {
  neutral: "bg-mist-100 text-mist-700 ring-mist-200",
  info: "bg-navy-50 text-navy-700 ring-navy-100",
  accent: "bg-sea-50 text-sea-800 ring-sea-100",
  success: "bg-emerald-50 text-emerald-800 ring-emerald-100",
  warning: "bg-amber-50 text-amber-900 ring-amber-200",
  danger: "bg-rose-50 text-rose-800 ring-rose-100",
} as const;
export type Tone = keyof typeof tones;

export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset [&_svg]:size-3.5 [&_svg]:shrink-0", tones[tone], className)}>
      {children}
    </span>
  );
}

/** Status: always an icon and a label, never color alone. */
export function StatusBadge({ done }: { done: boolean }) {
  return done ? (
    <Badge tone="success">
      <CheckCircle2 aria-hidden />
      Terminé
    </Badge>
  ) : (
    <Badge tone="warning">
      <Clock3 aria-hidden />
      En cours
    </Badge>
  );
}

export function FormBadge({ form }: { form: Form }) {
  return (
    <Badge tone={form === "kg" ? "info" : "accent"}>
      {form === "kg" ? <Weight aria-hidden /> : <Package aria-hidden />}
      {form === "kg" ? "Au kilo" : "À la caisse"}
    </Badge>
  );
}

export function EstimatedBadge() {
  return (
    <Badge tone="info">
      <Info aria-hidden />
      Estimé
    </Badge>
  );
}

/** A profit, or "En cours" while something is missing (never a misleading number). */
export function Gain({ value, estimated, className }: { value: number | null; estimated?: boolean; className?: string }) {
  if (value === null) return <span className={cn("font-semibold text-amber-800", className)}>En cours</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className={cn("font-bold tabular", value < 0 ? "text-rose-700" : "text-emerald-700", className)}>{signed(value)}</span>
      {estimated && <EstimatedBadge />}
    </span>
  );
}

export function PageTitle({ title, subtitle, back, action }: { title: React.ReactNode; subtitle?: React.ReactNode; back?: { to: string; label: string }; action?: React.ReactNode }) {
  return (
    <div>
      {back && (
        <Link to={back.to} className="mb-1 -ml-2 inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-sm text-ink-soft hover:bg-mist-100">
          <ArrowLeft className="size-4" aria-hidden />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight break-words sm:text-[28px]">{title}</h1>
          {subtitle && <div className="mt-1 text-[15px] text-ink-soft">{subtitle}</div>}
        </div>
        {action}
      </div>
    </div>
  );
}

export function Section({ title, subtitle, action, children, className }: { title: React.ReactNode; subtitle?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Card className={cn("p-4 sm:p-5", className)}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-tight text-ink">{title}</h2>
          {subtitle && <p className="mt-0.5 text-[13px] text-ink-muted">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

export function Tile({ icon: Icon, label, value, sub, color }: { icon?: React.ElementType; label: string; value: React.ReactNode; sub?: React.ReactNode; color?: string }) {
  return (
    <Card className="p-3.5 sm:p-4">
      <p className="flex items-center gap-2 text-[13px] text-ink-muted">
        {Icon && (
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-sea-50 text-sea-700">
            <Icon className="size-4" aria-hidden />
          </span>
        )}
        {color && <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />}
        {label}
      </p>
      <div className="mt-1.5 text-lg font-semibold tracking-tight text-ink tabular sm:text-xl">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-ink-muted">{sub}</div>}
    </Card>
  );
}

export function Errors({ list }: { list: string[] }) {
  if (list.length === 0) return null;
  return (
    <div role="alert" className="space-y-1 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-800">
      {list.map((e) => (
        <p key={e} className="flex items-start gap-2">
          <AlertCircle className="mt-px size-4 shrink-0 text-rose-600" aria-hidden />
          {e}
        </p>
      ))}
    </div>
  );
}

export function Note({ tone = "info", children, className }: { tone?: "info" | "warning" | "success"; children: React.ReactNode; className?: string }) {
  const Icon = tone === "success" ? CheckCircle2 : tone === "warning" ? AlertCircle : Info;
  return (
    <div
      role={tone === "success" ? "status" : undefined}
      className={cn(
        "flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-[13px]",
        tone === "info" && "border-navy-100 bg-navy-50 text-navy-800",
        tone === "warning" && "border-amber-200 bg-amber-50 text-amber-900",
        tone === "success" && "border-emerald-200 bg-emerald-50 text-emerald-900",
        className,
      )}
    >
      <Icon className="mt-px size-4 shrink-0" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Empty({ icon: Icon, title, body, action }: { icon: React.ElementType; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-mist-300 bg-surface px-5 py-8 text-center">
      <Icon className="mx-auto size-8 text-mist-400" aria-hidden />
      <p className="mt-2 font-semibold text-ink">{title}</p>
      {body && <p className="mt-0.5 text-sm text-ink-soft">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

const control =
  "h-11 w-full min-w-0 rounded-xl border border-border bg-surface px-3 text-base text-ink outline-none hover:border-mist-300 focus:border-sea-500 focus:ring-4 focus:ring-sea-400/20 disabled:bg-mist-50 disabled:text-ink-soft sm:text-[15px]";

export function Field({ label, hint, children, className }: { label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="text-[13px] font-medium text-mist-700">{label}</span>
      <span className="mt-1 block">{children}</span>
      {hint && <span className="mt-1 block text-xs text-ink-muted">{hint}</span>}
    </label>
  );
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input autoComplete="off" className={cn(control, className)} {...props} />;
}

/** Number typed with a comma or a dot, with its unit on the right. */
export function NumInput({ value, onChange, unit, className, ...props }: Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> & { value: string; onChange: (v: string) => void; unit?: string }) {
  return (
    <span className="relative block">
      <input
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(control, "tabular", unit && (unit.length > 4 ? "pr-[4.5rem]" : "pr-12"), className)}
        {...props}
      />
      {unit && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-ink-muted">{unit}</span>}
    </span>
  );
}

export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="relative block">
      <select className={cn(control, "appearance-none pr-9", className)} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-mist-500" aria-hidden />
    </span>
  );
}

export function Tabs<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { id: T; label: string }[] }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-xl bg-mist-100 p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn("h-9 rounded-lg px-3.5 text-sm font-medium whitespace-nowrap", value === o.id ? "bg-surface text-ink shadow-sm" : "text-ink-soft hover:text-ink")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** "label ........ value" lines. */
export function Line({ label, children, strong, className }: { label: React.ReactNode; children: React.ReactNode; strong?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3 py-1.5 text-sm", strong && "border-t border-border pt-2.5 font-semibold", className)}>
      <span className={cn("min-w-0", strong ? "text-ink" : "text-ink-soft")}>{label}</span>
      <span className="text-right font-medium text-ink tabular">{children}</span>
    </div>
  );
}
