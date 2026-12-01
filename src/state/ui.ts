import { create } from "zustand";
import { persist } from "zustand/middleware";

// App/UI state lives in Zustand (ephemeral UI + device-local preferences),
// while finance data lives in Dexie and is read via live queries.

export type ThemeMode = "light" | "dark" | "system";
export type Accent = "default" | "blue" | "green" | "purple" | "rose";

interface UIState {
  baseCurrency: string | null; // null = auto (first account's currency)
  theme: ThemeMode;
  accent: Accent;
  setBaseCurrency: (currency: string | null) => void;
  setTheme: (theme: ThemeMode) => void;
  setAccent: (accent: Accent) => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      baseCurrency: null,
      theme: "system",
      accent: "default",
      setBaseCurrency: (currency) => set({ baseCurrency: currency }),
      setTheme: (theme) => set({ theme }),
      setAccent: (accent) => set({ accent }),
    }),
    { name: "finance-tracker-ui" }
  )
);
