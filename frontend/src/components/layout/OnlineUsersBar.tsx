import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { MapPin, Search, Users } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { apiPost } from "@/lib/api";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { OnlineUser, OnlineUsersResponse, Role, User } from "@/lib/types";

const HEARTBEAT_MS = 15_000;

const AVATAR_COLORS = [
  "from-emerald-600 to-teal-500 ring-emerald-400/50",
  "from-amber-500 to-orange-500 ring-amber-400/50",
  "from-sky-600 to-cyan-500 ring-sky-400/50",
  "from-violet-600 to-purple-500 ring-violet-400/50",
  "from-rose-600 to-pink-500 ring-rose-400/50",
  "from-indigo-600 to-blue-500 ring-indigo-400/50",
  "from-teal-600 to-emerald-500 ring-teal-400/50",
  "from-orange-600 to-amber-500 ring-orange-400/50",
];

function colorForUser(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function roleLabel(role: Role): string {
  if (role === "superadmin") return "Super Admin";
  if (role === "admin") return "Admin";
  if (role === "fasilitator") return "Fasilitator";
  if (role === "viewer") return "Pengurus Yayasan";
  return "Peserta";
}

function getPageLabel(pathname: string): string {
  if (pathname.startsWith("/dashboard")) return "Dashboard";
  if (pathname.startsWith("/courses/")) return "Detail Kursus";
  if (pathname.startsWith("/courses")) return "Katalog Kursus";
  if (pathname.startsWith("/assignments")) return "Tugas Saya";
  if (pathname.startsWith("/certificates")) return "Sertifikat";
  if (pathname.startsWith("/account")) return "Keamanan Akun";
  if (pathname.startsWith("/admin/courses")) return "Kelola Kursus";
  if (pathname.startsWith("/admin/review")) return "Review Tugas";
  if (pathname.startsWith("/admin/offline-trainings")) return "Pelatihan Offline";
  if (pathname.startsWith("/admin/settings")) return "Pengaturan";
  if (pathname.startsWith("/admin/users")) return "Kelola Pengguna";
  if (pathname.startsWith("/admin/units")) return "Master Unit";
  if (pathname.startsWith("/admin/logs")) return "Log Pengguna";
  if (pathname.startsWith("/admin/database")) return "Backup & Restore";
  if (pathname.startsWith("/admin/integrations")) return "Integrasi";
  return "THI Learning Ecosystem";
}

function formatRelativeSeconds(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 10) return "Baru saja";
  if (diffSec < 60) return `${diffSec} dtk lalu`;
  return `${Math.floor(diffSec / 60)} mnt lalu`;
}

export function OnlineUsersBar({ currentUser }: { currentUser: User }) {
  const location = useLocation();
  const [online, setOnline] = useState<OnlineUser[]>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const pageLabel = getPageLabel(location.pathname);

  useEffect(() => {
    let active = true;

    const sendHeartbeat = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const res = await apiPost<OnlineUsersResponse>("/presence/heartbeat", {
          page_path: location.pathname,
          page_label: pageLabel,
        });
        if (active) setOnline(res.users);
      } catch {
        // Ignore transient network errors; next heartbeat will recover.
      }
    };

    void sendHeartbeat();
    const timer = window.setInterval(() => void sendHeartbeat(), HEARTBEAT_MS);

    const onVisibility = () => {
      if (document.visibilityState === "visible") void sendHeartbeat();
    };
    const onPageHide = () => {
      if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/presence/offline");
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [location.pathname, pageLabel]);

  // Sort current user first, then others by most recently active.
  const sortedUsers = useMemo(() => {
    const list = online.length > 0 ? online : [{
      user_id: currentUser.id,
      full_name: currentUser.full_name,
      role: currentUser.role,
      unit: currentUser.unit,
      position: currentUser.position,
      page_path: location.pathname,
      page_label: pageLabel,
      last_seen_at: new Date().toISOString(),
    }];
    return list.toSorted((a, b) => {
      if (a.user_id === currentUser.id) return -1;
      if (b.user_id === currentUser.id) return 1;
      return new Date(b.last_seen_at).getTime() - new Date(a.last_seen_at).getTime();
    });
  }, [online, currentUser, location.pathname, pageLabel]);

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sortedUsers;
    return sortedUsers.filter((u) =>
      u.full_name.toLowerCase().includes(q)
      || u.unit.toLowerCase().includes(q)
      || u.position.toLowerCase().includes(q)
      || roleLabel(u.role).toLowerCase().includes(q)
      || u.page_label.toLowerCase().includes(q)
    );
  }, [sortedUsers, query]);

  const maxAvatars = 4;
  const visibleAvatars = sortedUsers.slice(0, maxAvatars);
  const overflowCount = Math.max(0, sortedUsers.length - maxAvatars);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        data-testid="online-users-trigger"
        title="Lihat pengguna yang sedang online"
        className="glass flex items-center gap-2 rounded-full px-2.5 py-1.5 text-xs font-semibold transition-all hover:scale-[1.02] active:scale-95"
      >
        {/* Google Sheets-style overlapping avatar stack */}
        <div className="flex items-center -space-x-2">
          {visibleAvatars.map((u) => (
            <Tooltip key={u.user_id}>
              <TooltipTrigger
                render={
                  <div
                    className={cn(
                      "relative grid size-7 place-items-center rounded-full bg-gradient-to-br text-[10px] font-bold text-white ring-2 ring-white dark:ring-[#06130b]",
                      colorForUser(u.user_id),
                    )}
                  >
                    {initials(u.full_name)}
                    <span className="absolute -right-0.5 -bottom-0.5 size-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#06130b]" />
                  </div>
                }
              />
              <TooltipContent side="bottom">
                <p className="font-semibold">{u.full_name}{u.user_id === currentUser.id ? " (Anda)" : ""}</p>
                <p className="text-[11px] opacity-80">{u.page_label || "LMS THI"}</p>
              </TooltipContent>
            </Tooltip>
          ))}
          {overflowCount > 0 && (
            <div className="grid size-7 place-items-center rounded-full bg-muted text-[10px] font-bold text-foreground ring-2 ring-white dark:ring-[#06130b]">
              +{overflowCount}
            </div>
          )}
        </div>

        <span className="hidden items-center gap-1.5 pr-1 sm:inline-flex">
          <span className="relative flex size-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
          </span>
          <span className="text-foreground/90">{sortedUsers.length} online</span>
        </span>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="glass-strong w-80 overflow-hidden rounded-2xl border border-glass-border p-0 shadow-xl sm:w-96"
        data-testid="online-users-popover"
      >
        <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="grid size-8 place-items-center rounded-xl bg-brand-soft text-brand">
              <Users className="size-4" />
            </div>
            <div>
              <p className="text-sm font-bold leading-tight">Pengguna Online</p>
              <p className="text-[11px] text-muted-foreground">Aktif dalam 45 detik terakhir</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            {sortedUsers.length} aktif
          </span>
        </div>

        {sortedUsers.length > 4 && (
          <div className="border-b border-border/60 px-3 py-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari nama, unit, atau halaman..."
                className="w-full rounded-xl border border-input bg-white/60 py-1.5 pr-3 pl-8 text-xs outline-none focus:ring-2 focus:ring-ring dark:bg-white/5"
              />
            </div>
          </div>
        )}

        <div className="max-h-80 divide-y divide-border/50 overflow-y-auto">
          {filteredUsers.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-muted-foreground">
              Tidak ada pengguna online yang cocok.
            </div>
          ) : (
            <AnimatePresence initial={false}>
              {filteredUsers.map((u) => {
                const isSelf = u.user_id === currentUser.id;
                return (
                  <motion.div
                    key={u.user_id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.15 }}
                    className={cn(
                      "flex items-start gap-3 px-4 py-2.5 transition-colors hover:bg-white/40 dark:hover:bg-white/5",
                      isSelf && "bg-brand-soft/40",
                    )}
                  >
                    <div
                      className={cn(
                        "relative mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br text-xs font-bold text-white",
                        colorForUser(u.user_id),
                      )}
                    >
                      {initials(u.full_name)}
                      <span className="absolute right-0 bottom-0 size-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#06130b]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-xs font-semibold">{u.full_name}</p>
                        {isSelf && (
                          <span className="shrink-0 rounded-full bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand">
                            Anda
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {roleLabel(u.role)}
                        {u.unit ? ` · ${u.unit}` : ""}
                        {u.position ? ` · ${u.position}` : ""}
                      </p>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1 truncate font-medium text-foreground/80">
                          <MapPin className="size-3 shrink-0 text-brand" />
                          <span className="truncate">{u.page_label || "LMS THI"}</span>
                        </span>
                        <span className="shrink-0">{formatRelativeSeconds(u.last_seen_at)}</span>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
