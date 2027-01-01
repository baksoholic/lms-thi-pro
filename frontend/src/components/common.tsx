import type { ReactNode } from "react";
import { motion } from "motion/react";
import { Moon, Sun, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTheme } from "@/lib/theme";
import { STATUS_META, GRAD_META } from "@/lib/format";
import { useUnitCodes } from "@/hooks/useUnits";
import type { GraduationStatus, SubmissionStatus } from "@/lib/types";

export const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#005929] to-[#107c41] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_8px_24px_rgba(0,89,41,0.25)] transition-[transform,opacity] duration-150 hover:-translate-y-0.5 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 dark:from-emerald-500 dark:to-emerald-400 dark:text-emerald-950";
export const btnGold =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#d97706] to-[#f59e0b] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_8px_24px_rgba(217,119,6,0.25)] transition-[transform,opacity] duration-150 hover:-translate-y-0.5 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50";
export const btnGhost =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-white/50 px-4 py-2.5 text-sm font-semibold transition-colors duration-150 hover:bg-white/90 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 dark:bg-white/5 dark:hover:bg-white/10";
export const inputCls =
  "w-full rounded-xl border border-input bg-white/60 px-3 py-2 text-sm outline-none transition-shadow focus:ring-2 focus:ring-ring dark:bg-white/5";

export function GlassCard({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("glass rounded-2xl", className)} {...rest}>
      {children}
    </div>
  );
}

export function ThemeToggle({ className }: { className?: string }) {
  const { dark, toggle } = useTheme();
  return (
    <button
      type="button"
      onClick={toggle}
      data-testid="theme-toggle-btn"
      aria-label={dark ? "Ganti ke Light Glass" : "Ganti ke Soft Dark Glass"}
      className={cn(
        "glass inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm font-medium transition-transform duration-150 hover:-translate-y-0.5 active:scale-95 focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      {dark ? <Sun className="size-4 text-gold" /> : <Moon className="size-4 text-brand" />}
      <span className="hidden sm:inline">{dark ? "Light Glass" : "Soft Dark"}</span>
    </button>
  );
}

export function KpiCard({ icon, label, value, hint, tone = "brand", testId }: {
  icon: ReactNode; label: string; value: ReactNode; hint?: string; tone?: "brand" | "gold" | "teal" | "rose"; testId: string;
}) {
  const tones = {
    brand: "from-[#005929] to-[#107c41] text-white",
    gold: "from-[#d97706] to-[#f59e0b] text-white",
    teal: "from-teal-600 to-emerald-500 text-white",
    rose: "from-rose-500 to-amber-500 text-white",
  };
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -2 }}
    >
      <GlassCard className="glass-hover p-5" data-testid={testId}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
            <p className="mt-2 text-3xl font-extrabold tracking-tight" data-testid={`${testId}-value`}>{value}</p>
            {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
          </div>
          <div className={cn("grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br shadow-lg", tones[tone])}>{icon}</div>
        </div>
      </GlassCard>
    </motion.div>
  );
}

export function ProgressBar({ value, className, testId }: { value: number; className?: string; testId?: string }) {
  return (
    <div
      className={cn("h-2 w-full overflow-hidden rounded-full bg-emerald-900/10 dark:bg-white/10", className)}
      role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} data-testid={testId}
    >
      <motion.div
        className="h-full rounded-full bg-gradient-to-r from-[#005929] via-[#107c41] to-[#d97706]"
        initial={{ width: 0 }}
        animate={{ width: `${value}%` }}
        transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
}

export function StatusBadge({ status, testId }: { status: SubmissionStatus | "belum"; testId?: string }) {
  const m = STATUS_META[status];
  return <span data-testid={testId} className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold", m.cls)}>{m.label}</span>;
}

export function GradBadge({ status, testId }: { status: GraduationStatus; testId?: string }) {
  const m = GRAD_META[status];
  return <span data-testid={testId} className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", m.cls)}>{m.label}</span>;
}

export function UnitChips({ value, onChange, testPrefix = "unit-filter" }: { value: string; onChange: (v: string) => void; testPrefix?: string }) {
  const unitCodes = useUnitCodes();
  const items = ["", ...unitCodes];
  return (
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter unit">
      {items.map((u) => {
        const active = value === u;
        return (
          <button
            key={u || "all"}
            type="button"
            onClick={() => onChange(u)}
            data-testid={`${testPrefix}-${(u || "semua").toLowerCase()}`}
            aria-pressed={active}
            className={cn(
              "relative rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors duration-150 active:scale-95",
              active
                ? "border-transparent text-primary-foreground shadow-md"
                : "border-border bg-white/50 text-foreground hover:bg-white/80 dark:bg-white/5 dark:hover:bg-white/10",
            )}
          >
            {active && (
              <motion.span
                layoutId={`${testPrefix}-active-pill`}
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 -z-10 rounded-full bg-primary"
              />
            )}
            {u || "Semua Unit"}
          </button>
        );
      })}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder, testId }: { value: string; onChange: (v: string) => void; placeholder: string; testId: string }) {
  return (
    <label className="glass flex h-10 w-full items-center gap-2 rounded-full px-4 sm:max-w-xs focus-within:ring-2 focus-within:ring-ring">
      <Search className="size-4 text-muted-foreground" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        data-testid={testId}
        className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
      />
    </label>
  );
}

export function EmptyState({ title, text, testId }: { title: string; text?: string; testId?: string }) {
  return (
    <div data-testid={testId} className="rounded-2xl border border-dashed border-border p-8 text-left">
      <p className="font-semibold">{title}</p>
      {text && <p className="mt-1 text-sm text-muted-foreground">{text}</p>}
    </div>
  );
}

export function PageHeader({ overline, title, subtitle, actions }: { overline: string; title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between animate-rise">
      <div>
        <p className="overline">{overline}</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl" data-testid="page-title">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-2xl bg-emerald-900/5 dark:bg-white/5", className)} />;
}
