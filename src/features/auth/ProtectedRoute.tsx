import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { NAV, Role, homePath } from "../../types/roles";

// Exige sesión. Si se pasa `allow`, además exige uno de esos roles.
export default function ProtectedRoute({ allow }: { allow?: Role[] }) {
  const { user, role, loading } = useAuth();
  if (loading) return <div className="grid min-h-screen place-items-center text-brand">Cargando…</div>;
  if (!user || !role) return <Navigate to="/login" replace />;
  if (allow && !allow.includes(role)) return <Navigate to={homePath(role)} replace />;
  return <Outlet />;
}
// Solo permite secciones que existen en el menú del rol.
export const sectionAllowed = (role: Role, section: string) => NAV[role].some(n => n.path === section);
