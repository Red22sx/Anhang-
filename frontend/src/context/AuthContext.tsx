import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { api, TOKEN_KEY } from "../services/api";

const USER_KEY = "anhanga.adminUser";

interface AuthValue {
  isAdmin: boolean;
  username: string | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  // O token fica só em sessionStorage: some ao fechar a aba.
  const [username, setUsername] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(TOKEN_KEY) ? sessionStorage.getItem(USER_KEY) : null;
    } catch {
      return null;
    }
  });

  const login = useCallback(async (user: string, password: string) => {
    const res = await api.login(user, password);
    sessionStorage.setItem(TOKEN_KEY, res.token);
    sessionStorage.setItem(USER_KEY, res.username);
    setUsername(res.username);
  }, []);

  const logout = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    setUsername(null);
  }, []);

  const value = useMemo(() => ({ isAdmin: username !== null, username, login, logout }), [username, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth deve ser usado dentro de AuthProvider");
  return ctx;
}
