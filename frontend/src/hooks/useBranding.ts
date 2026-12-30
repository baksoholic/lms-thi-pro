import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import type { BrandingOut } from "@/lib/types";

export const brandingQueryKey = ["branding"] as const;

export function useBranding() {
  const q = useQuery({
    queryKey: brandingQueryKey,
    queryFn: () => apiGet<BrandingOut>("/branding"),
    staleTime: 60_000,
  });

  useEffect(() => {
    if (q.data?.app_name) {
      document.title = q.data.app_name;
    }
  }, [q.data?.app_name]);

  return q;
}
