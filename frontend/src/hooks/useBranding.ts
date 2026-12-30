import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import type { BrandingOut } from "@/lib/types";

export const brandingQueryKey = ["branding"] as const;

export function useBranding() {
  return useQuery({
    queryKey: brandingQueryKey,
    queryFn: () => apiGet<BrandingOut>("/branding"),
    staleTime: 60_000,
  });
}
