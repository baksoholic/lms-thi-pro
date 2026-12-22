import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import { UNITS } from "@/lib/types";
import type { UnitItem } from "@/lib/types";

export function useUnitsQuery() {
  return useQuery({
    queryKey: ["units"],
    queryFn: () => apiGet<UnitItem[]>("/units"),
    staleTime: 5 * 60_000,
  });
}

export function useUnitCodes(): string[] {
  const { data } = useUnitsQuery();
  return data?.length ? data.map((u) => u.code) : UNITS;
}
