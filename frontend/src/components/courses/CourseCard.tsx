import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { Layers, CalendarDays } from "lucide-react";
import { GlassCard, GradBadge, ProgressBar } from "@/components/common";
import { fmtDate } from "@/lib/format";
import type { CourseSummary } from "@/lib/types";

export function CourseCard({ course, index = 0 }: { course: CourseSummary; index?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.04, 0.24), ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -3 }}
    >
      <Link to={`/courses/${course.id}`} data-testid={`course-card-${course.id}`} className="group block h-full">
        <GlassCard className="glass-hover h-full overflow-hidden">
        <div className="relative h-36 overflow-hidden">
          {course.thumbnail ? (
            <img src={course.thumbnail} alt={course.title} className="size-full object-cover transition-transform duration-500 group-hover:scale-105" loading="lazy" />
          ) : (
            <div className="size-full bg-gradient-to-br from-[#005929] to-[#d97706]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
          <div className="absolute left-3 top-3 flex flex-wrap gap-1">
            {course.units.map((u) => (
              <span key={u} className="rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-bold text-[#005929] backdrop-blur">{u}</span>
            ))}
          </div>
          <div className="absolute bottom-3 left-3"><GradBadge status={course.graduation_status} testId={`course-status-${course.id}`} /></div>
          {!course.is_active && <span className="absolute right-3 top-3 rounded-full bg-slate-900/80 px-2 py-0.5 text-[10px] font-bold text-white">Diarsipkan</span>}
        </div>
        <div className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-gold">
            {course.category}
            {(course.target_positions?.length ?? 0) > 0 && ` · ${course.target_positions!.join(", ")}`}
          </p>
          <h3 className="mt-1 line-clamp-2 font-bold leading-snug">{course.title}</h3>
          <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><Layers className="size-3.5" /> {course.completed_modules}/{course.module_count} modul</span>
            {course.deadline && <span className="inline-flex items-center gap-1"><CalendarDays className="size-3.5" /> {fmtDate(course.deadline)}</span>}
          </div>
          <div className="mt-3 flex items-center gap-3">
            <ProgressBar value={course.progress} testId={`course-progress-${course.id}`} />
            <span className="text-xs font-bold">{course.progress}%</span>
          </div>
        </div>
      </GlassCard>
      </Link>
    </motion.div>
  );
}
