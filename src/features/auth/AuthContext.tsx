import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail, User } from "firebase/auth";
import { auth } from "../../lib/firebase";
import { Role, isRole } from "../../types/roles";

interface Ctx {
  user: User | null; role: Role | null; loading: boolean;
  login: (email: string, pass: string) => Promise<void>;
  logout: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
}
const AuthCtx = createContext<Ctx>(null as never);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => onAuthStateChanged(auth, async (u) => {
    if (!u) { setUser(null); setRole(null); setLoading(false); return; }
    // El rol viene de custom claims (asignados solo por Cloud Functions).
    const tok = await u.getIdTokenResult(true);
    if (tok.claims.active !== true || !isRole(tok.claims.role)) {
      await signOut(auth); setUser(null); setRole(null); setLoading(false); return;
    }
    setUser(u); setRole(tok.claims.role); setLoading(false);
  }), []);

  const value: Ctx = {
    user, role, loading,
    login: async (e, p) => { await signInWithEmailAndPassword(auth, e, p); },
    logout: () => signOut(auth),
    resetPassword: (e) => sendPasswordResetEmail(auth, e),
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
