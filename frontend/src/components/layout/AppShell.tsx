import { useState } from "react";
import { Navigate, NavLink, Outlet } from "react-router-dom";
import {
  LayoutDashboard, BookOpen, ClipboardList, Award, Settings2, Inbox, LogOut, Menu, GraduationCap, Plug, SlidersHorizontal, Users, ShieldCheck, History, Database, Building2,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { ThemeToggle, Skeleton } from "@/components/common";
import { OnlineUsersBar } from "@/components/layout/OnlineUsersBar";
import { useMeQuery } from "@/hooks/useMe";
import { useBranding } from "@/hooks/useBranding";
import { useUnitCodes } from "@/hooks/useUnits";
import { ApiError } from "@/lib/api";
import { endSession } from "@/lib/session";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { User } from "@/lib/types";

const NAV_GURU = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, id: "dashboard" },
  { to: "/courses", label: "Kursus Saya", icon: BookOpen, id: "courses" },
  { to: "/assignments", label: "Tugas Saya", icon: ClipboardList, id: "assignments" },
  { to: "/certificates", label: "Sertifikat", icon: Award, id: "certificates" },
  { to: "/account", label: "Keamanan Akun", icon: ShieldCheck, id: "account" },
];
const NAV_VIEWER = [
  { to: "/dashboard", label: "Analitik Yayasan", icon: LayoutDashboard, id: "dashboard" },
  { to: "/courses", label: "Katalog Kursus", icon: BookOpen, id: "courses" },
  { to: "/account", label: "Keamanan Akun", icon: ShieldCheck, id: "account" },
];
const NAV_FASILITATOR = [
  { to: "/dashboard", label: "Analitik Kursus Saya", icon: LayoutDashboard, id: "dashboard" },
  { to: "/admin/courses", label: "Kelola Kursus", icon: Settings2, id: "admin-courses" },
  { to: "/admin/review", label: "Review Tugas", icon: Inbox, id: "admin-review" },
  { to: "/courses", label: "Katalog Kursus", icon: BookOpen, id: "courses" },
  { to: "/account", label: "Keamanan Akun", icon: ShieldCheck, id: "account" },
];
const NAV_ADMIN = [
  { to: "/dashboard", label: "Analitik", icon: LayoutDashboard, id: "dashboard" },
  { to: "/admin/courses", label: "Kelola Kursus", icon: Settings2, id: "admin-courses" },
  { to: "/admin/review", label: "Review Tugas", icon: Inbox, id: "admin-review" },
  { to: "/admin/offline-trainings", label: "Pelatihan Offline", icon: Award, id: "admin-offline" },
  { to: "/courses", label: "Katalog Kursus", icon: BookOpen, id: "courses" },
  { to: "/admin/settings", label: "Pengaturan", icon: SlidersHorizontal, id: "admin-settings" },
  { to: "/account", label: "Keamanan Akun", icon: ShieldCheck, id: "account" },
];
const NAV_SUPERADMIN = [
  ...NAV_ADMIN.slice(0, -1),
  { to: "/admin/users", label: "Kelola Pengguna", icon: Users, id: "admin-users" },
  { to: "/admin/units", label: "Master Unit", icon: Building2, id: "admin-units" },
  { to: "/admin/logs", label: "Log Pengguna", icon: History, id: "admin-logs" },
  { to: "/admin/database", label: "Backup & Restore", icon: Database, id: "admin-database" },
  { to: "/admin/integrations", label: "Integrasi", icon: Plug, id: "admin-integrations" },
  { to: "/account", label: "Keamanan Akun", icon: ShieldCheck, id: "account" },
];

export function Brand({ compact = false }: { compact?: boolean }) {
  const { data: branding } = useBranding();
  const appName = branding?.app_name || "THI Learning Ecosystem";
  const subtitle = branding?.app_subtitle || "YPI Tunas Harapan Ilahi";
  const parts = appName.trim().split(/\s+/);
  const firstWord = parts[0] || "THI";
  const restWords = parts.slice(1).join(" ");

  return (
    <div className="flex items-center gap-3">
      {branding?.has_logo && branding.logo_url ? (
        <div className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-white/90 p-1 shadow-lg ring-1 ring-white/40 dark:bg-white/95">
          <img src={branding.logo_url} alt={appName} className="size-full object-contain" />
        </div>
      ) : (
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#005929] to-[#107c41] text-white shadow-lg ring-1 ring-white/30">
          <GraduationCap className="size-5" />
        </div>
      )}
      {!compact && (
        <div className="min-w-0 leading-tight">
          <p className="truncate text-base font-extrabold tracking-tight">
            {firstWord} {restWords ? <span className="text-gold">{restWords}</span> : null}
          </p>
          <p className="truncate text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">{subtitle}</p>
        </div>
      )}
    </div>
  );
}

function NavList({ user, onNavigate }: { user: User; onNavigate?: () => void }) {
  const items =
    user.role === "superadmin"
      ? NAV_SUPERADMIN
      : user.role === "admin"
        ? NAV_ADMIN
        : user.role === "fasilitator"
          ? NAV_FASILITATOR
          : user.role === "viewer"
            ? NAV_VIEWER
            : NAV_GURU;
  return (
    <nav className="flex flex-col gap-1">
      {items.map(({ to, label, icon: Icon, id }) => (
        <NavLink
          key={to}
          to={to}
          end={to === "/dashboard"}
          onClick={onNavigate}
          data-testid={`nav-${id}`}
          className={({ isActive }) => cn(
            "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors duration-150",
            isActive
              ? "bg-primary text-primary-foreground shadow-md"
              : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground",
          )}
        >
          <Icon className="size-4.5" />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

function UserBlock({ user }: { user: User }) {
  return (
    <div className="rounded-2xl border border-sidebar-border bg-white/40 p-3 dark:bg-white/5" data-testid="sidebar-user-card">
      <div className="flex items-center gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#d97706] to-[#f59e0b] text-sm font-bold text-white">
          {initials(user.full_name)}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold" data-testid="sidebar-user-name">{user.full_name}</p>
          <p className="truncate text-xs text-muted-foreground">{user.position}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-brand" data-testid="sidebar-user-unit">{user.unit}</span>
        <span className="rounded-full bg-gold-soft px-2 py-0.5 text-amber-800 dark:text-gold" data-testid="sidebar-user-role">
          {user.role === "superadmin"
            ? "Super Admin"
            : user.role === "admin"
              ? "Admin"
              : user.role === "fasilitator"
                ? "Fasilitator"
                : user.role === "viewer"
                  ? "Pengurus Yayasan"
                  : "Pegawai / Peserta"}
        </span>
        <span className="font-mono text-muted-foreground">{user.employee_id}</span>
      </div>
      <button
        type="button"
        onClick={() => endSession("/login")}
        data-testid="logout-btn"
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-sidebar-border py-2 text-xs font-semibold transition-colors hover:bg-rose-500/10 hover:text-rose-600 active:scale-95"
      >
        <LogOut className="size-3.5" /> Keluar
      </button>
    </div>
  );
}

export default function AppShell() {
  const me = useMeQuery();
  const { data: branding } = useBranding();
  const unitCodes = useUnitCodes();
  const [open, setOpen] = useState(false);

  if (me.error instanceof ApiError && (me.error.status === 401 || me.error.status === 403)) {
    return <Navigate to="/login" replace />;
  }
  const user = me.data;

  return (
    <div className="mesh-bg min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-68 flex-col gap-6 border-r border-sidebar-border bg-sidebar p-5 backdrop-blur-2xl lg:flex">
        <Brand />
        {user && <NavList user={user} />}
        <div className="mt-auto">{user && <UserBlock user={user} />}</div>
      </aside>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72 gap-6 bg-sidebar p-5 backdrop-blur-2xl">
          <SheetTitle className="sr-only">Navigasi</SheetTitle>
          <Brand />
          {user && <NavList user={user} onNavigate={() => setOpen(false)} />}
          <div className="mt-auto">{user && <UserBlock user={user} />}</div>
        </SheetContent>
      </Sheet>

      <div className="lg:pl-68">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-white/60 px-4 backdrop-blur-xl sm:px-6 dark:bg-[#06130b]/60">
          <button
            type="button" className="glass grid size-10 place-items-center rounded-xl lg:hidden"
            onClick={() => setOpen(true)} aria-label="Buka menu" data-testid="mobile-menu-btn"
          >
            <Menu className="size-5" />
          </button>
          <div className="lg:hidden"><Brand compact /></div>
          <div className="hidden min-w-0 lg:block">
            <p className="truncate text-sm font-semibold">{branding?.app_name || "THI Learning Ecosystem"}</p>
            <p className="truncate text-xs text-muted-foreground">{branding?.institution_name || "YPI Tunas Harapan Ilahi"} · {unitCodes.join(" · ")}</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {user && <OnlineUsersBar currentUser={user} />}
            <ThemeToggle />
            {user && (
              <div className="grid size-10 place-items-center rounded-full bg-gradient-to-br from-[#005929] to-[#107c41] text-xs font-bold text-white" title={user.full_name} data-testid="topbar-avatar">
                {initials(user.full_name)}
              </div>
            )}
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {user ? (
            <Outlet />
          ) : me.isError ? (
            <div className="glass rounded-2xl p-6" data-testid="backend-offline">Layanan LMS sedang tidak dapat dihubungi. Coba muat ulang beberapa saat lagi.</div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div>
          )}
        </main>
      </div>
    </div>
  );
}
