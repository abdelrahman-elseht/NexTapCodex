import { createContext, useContext, type ReactNode } from "react";
import type { SessionIdentity } from "./types";

export interface AuthContextValue {
  identity: SessionIdentity | null;
  status: "loading" | "authenticated" | "unauthenticated";
  signOut?: () => void | Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ value, children }: { value: AuthContextValue; children: ReactNode }) {
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}
