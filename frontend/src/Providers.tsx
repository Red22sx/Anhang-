import type { ReactNode } from "react";
import { AuthProvider } from "./context/AuthContext";
import { PreferencesProvider } from "./context/PreferencesContext";
import { StatusProvider } from "./context/StatusContext";
import { ThemeProvider } from "./context/ThemeContext";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <PreferencesProvider>
        <AuthProvider>
          <StatusProvider>{children}</StatusProvider>
        </AuthProvider>
      </PreferencesProvider>
    </ThemeProvider>
  );
}
