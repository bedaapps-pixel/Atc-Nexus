import { create } from "zustand";
import type { Theme } from "@/auth/types";

const KEY = "nexus-theme";
const media = () => window.matchMedia?.("(prefers-color-scheme: dark)");

function resolve(theme: Theme): "light" | "dark" {
  return theme === "system" ? (media()?.matches ? "dark" : "light") : theme;
}

function apply(theme: Theme) {
  document.documentElement.classList.toggle("dark", resolve(theme) === "dark");
}

interface UiState {
  theme: Theme;
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  paletteOpen: boolean;
  setTheme: (t: Theme) => void;
  setSidebarCollapsed: (v: boolean) => void;
  setMobileNavOpen: (v: boolean) => void;
  setPaletteOpen: (v: boolean) => void;
}

function stored(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

export const useUi = create<UiState>((set) => ({
  theme: stored(),
  sidebarCollapsed: false,
  mobileNavOpen: false,
  paletteOpen: false,
  setTheme: (theme) => {
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      /* ignore */
    }
    apply(theme);
    set({ theme });
  },
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
  setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
}));

/** Follow OS changes while the theme is "system". */
export function watchSystemTheme() {
  const m = media();
  if (!m) return () => {};
  const listener = () => {
    if (useUi.getState().theme === "system") apply("system");
  };
  m.addEventListener("change", listener);
  return () => m.removeEventListener("change", listener);
}
