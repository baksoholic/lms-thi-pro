import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CourseCard } from "@/components/courses/CourseCard";
import { EmptyState, PageHeader, SearchBox, Skeleton, UnitChips } from "@/components/common";
import { useMe } from "@/hooks/useMe";
import { apiGet } from "@/lib/api";
import type { CourseSummary } from "@/lib/types";

export default function Courses() {
  const me = useMe();
  const [q, setQ] = useState("");
  const [unit, setUnit] = useState("");
  const params = new URLSearchParams({ ...(q ? { q } : {}), ...(unit ? { unit } : {}) }).toString();
  const { data, isLoading } = useQuery({
    queryKey: ["courses", q, unit],
    queryFn: () => apiGet<CourseSummary[]>(`/courses${params ? `?${params}` : ""}`),
    placeholderData: (prev) => prev,
  });

  const isStaff = me.role === "fasilitator" || me.role === "viewer" || me.role === "admin" || me.role === "superadmin";

  return (
    <>
      <PageHeader
        overline={isStaff ? "Katalog" : `Kursus unit ${me.unit}`}
        title={isStaff ? "Katalog Kursus" : "Kursus Saya"}
        subtitle="Setiap kursus terdiri dari modul/pertemuan berisi video, materi, kuis, tugas, dan tes kelulusan."
        actions={<SearchBox value={q} onChange={setQ} placeholder="Cari judul kursus…" testId="courses-search-input" />}
      />
      {isStaff && <div className="mb-5"><UnitChips value={unit} onChange={setUnit} testPrefix="courses-unit-filter" /></div>}
      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-72" />)}</div>
      ) : data?.length ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" data-testid="courses-grid">
          {data.map((c, i) => <CourseCard key={c.id} course={c} index={i} />)}
        </div>
      ) : (
        <EmptyState title="Belum ada kursus" text="Kursus untuk filter ini belum tersedia." testId="courses-empty" />
      )}
    </>
  );
}
