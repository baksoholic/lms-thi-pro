import { useSyncExternalStore } from "react";

const KEY = "lms-thi-theme";

function subscribe(cb: () => void) {
  const obs = new MutationObserver(cb);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) document.documentElement.classList.toggle("dark", e.newValue === "dark");
  };
  window.addEventListener("storage", onStorage); // keeps other open tabs in sync
  return () => {
    obs.disconnect();
    window.removeEventListener("storage", onStorage);
  };
}

const isDark = () => document.documentElement.classList.contains("dark");

export function useTheme() {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  const toggle = () => {
    const next = !isDark();
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem(KEY, next ? "dark" : "light");
  };
  return { dark, toggle };
}
