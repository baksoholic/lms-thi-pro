import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";

const FALLBACK_POSITIONS = [
  "Guru",
  "Kepala Sekolah",
  "Wakil Kepala Sekolah",
  "Staff Tata Usaha",
  "Staff Keuangan",
  "Bendahara Unit",
];

export function usePositions(): string[] {
  const { data } = useQuery({
    queryKey: ["positions"],
    queryFn: () => apiGet<string[]>("/positions"),
    staleTime: 5 * 60_000,
  });
  return data?.length ? data : FALLBACK_POSITIONS;
}
