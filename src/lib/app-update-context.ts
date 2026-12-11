import { createContext, useContext } from "react";

export type AppUpdateContextValue = {
  appVersion: string;
  updateAvailable: boolean;
  updateVersion: string | null;
  openUpdate: () => void;
  startUpdate: () => Promise<void>;
};

export const AppUpdateContext = createContext<AppUpdateContextValue | null>(null);

export function useAppUpdate() {
  const context = useContext(AppUpdateContext);
  if (!context) throw new Error("useAppUpdate must be used inside UpdateManager");
  return context;
}
