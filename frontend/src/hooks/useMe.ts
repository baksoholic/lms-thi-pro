import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import type { User } from "@/lib/types";

export const meQueryKey = ["me"] as const;

export function useMeQuery() {
  return useQuery({ queryKey: meQueryKey, queryFn: () => apiGet<User>("/auth/me"), retry: false, staleTime: 60_000 });
}

/** Only call inside AppShell children — the shell renders them once `me` has loaded. */
export function useMe(): User {
  const { data } = useMeQuery();
  return data as User;
}
