import { ReactElement } from "react";
import { Navigate, useParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { NAV, Role, homePath } from "../../types/roles";
import { sectionAllowed } from "../auth/ProtectedRoute";
import Dashboard from "./Dashboard";
import UsersPage from "../users/UsersPage";
import ProgramsPage from "../academic/ProgramsPage";
import GroupsPage from "../academic/GroupsPage";
import StudentsPage from "../academic/StudentsPage";
import StudentDetail from "../academic/StudentDetail";
import PlanPage from "../academic/PlanPage";
import AttendancePage from "../academic/AttendancePage";
import MyStudent from "../academic/MyStudent";
import ReportsTeacher from "../reports/ReportsTeacher";
import ReportsReview from "../reports/ReportsReview";
import ReportsFamily from "../reports/ReportsFamily";
import ComunicadosPage from "../comms/ComunicadosPage";
import PaymentsPage from "../finance/PaymentsPage";
import ExpensesPage from "../finance/ExpensesPage";
import FinanceHub from "../finance/FinanceHub";
import HandoffTeacherPage from "../finance/HandoffTeacherPage";
import ReceptionPage from "../finance/ReceptionPage";
import DistributionHub from "../finance/DistributionHub";
import AccountantReports from "../finance/AccountantReports";
import SiteEditor from "../settings/SiteEditor";
import BooksHub from "../settings/BooksHub";
import BookShop from "../settings/BookShop";
import AdsPage from "../settings/AdsPage";
import StoreAdminPage from "../store/StoreAdminPage";
import { MyAgenda, StaffAgenda } from "../academic/TeacherAgenda";
import CashClosingsPage from "../finance/CashClosingsPage";
import TeacherPaymentsPage from "../finance/TeacherPaymentsPage";
import OperatingExpensesPage from "../finance/OperatingExpensesPage";
import ConfigHub from "../settings/ConfigHub";
import CatchUpPage from "../academic/CatchUpPage";

// Módulos ya construidos. Cada uno declara qué roles pueden entrar (además del menú).
const BUILT: Record<string, { roles: Role[]; el: (id?: string, role?: Role) => ReactElement }> = {
  dashboard: { roles: ["admin","directora","maestro","contador","padre"], el: () => <Dashboard /> },
  "mi-dashboard": { roles: ["alumno"], el: () => <Dashboard /> },
  usuarios: { roles: ["admin"], el: () => <UsersPage /> },
  maestros: { roles: ["admin","directora"], el: () => <UsersPage fixedRole="maestro" /> },
  academico: { roles: ["admin"], el: () => <ProgramsPage /> },
  "plan-academico": { roles: ["directora"], el: () => <ProgramsPage /> },
  grupos: { roles: ["admin","directora"], el: () => <GroupsPage /> },
  "mis-grupos": { roles: ["maestro"], el: () => <GroupsPage /> },
  alumnos: { roles: ["admin","directora"], el: id => id ? <StudentDetail id={id} key={id} /> : <StudentsPage /> },
  "mis-alumnos": { roles: ["maestro"], el: id => id ? <StudentDetail id={id} key={id} /> : <StudentsPage /> },
  "mis-hijos": { roles: ["padre"], el: id => id ? <StudentDetail id={id} key={id} /> : <StudentsPage /> },
  calendario: { roles: ["maestro"], el: () => <PlanPage /> },
  "poner-al-dia": { roles: ["maestro"], el: () => <CatchUpPage /> },
  asistencia: { roles: ["maestro"], el: () => <AttendancePage /> },
  evaluaciones: { roles: ["directora","maestro","padre"], el: (id, r) => r === "padre" ? <MyStudent tab={3} /> : id ? <StudentDetail id={id} key={id} /> : <StudentsPage tab={3} noCreate title="Evaluaciones" /> },
  progreso: { roles: ["padre"], el: () => <MyStudent tab={4} /> },
  "mi-calendario": { roles: ["alumno"], el: () => <MyStudent tab={1} /> },
  "mis-clases": { roles: ["alumno"], el: () => <MyStudent tab={1} /> },
  "mi-progreso": { roles: ["alumno"], el: () => <MyStudent tab={4} /> },
  calificaciones: { roles: ["alumno"], el: () => <MyStudent tab={3} /> },
  reportes: { roles: ["admin","directora","maestro","padre","alumno","contador"], el: (_id, r) => r === "maestro" ? <ReportsTeacher /> : r === "contador" ? <AccountantReports /> : r === "admin" || r === "directora" ? <ReportsReview /> : <ReportsFamily /> },
  "mi-horario": { roles: ["maestro"], el: () => <MyAgenda /> },
  horarios: { roles: ["admin","directora"], el: () => <StaffAgenda /> },
  libros: { roles: ["admin","padre","alumno"], el: (_id, r) => r === "admin" ? <BooksHub /> : <BookShop /> },
  anuncios: { roles: ["admin"], el: () => <AdsPage /> },
  "tienda-en-linea": { roles: ["admin"], el: () => <StoreAdminPage /> },
  "pagina-publica": { roles: ["admin","directora"], el: () => <SiteEditor /> },
  comunicados: { roles: ["admin","directora","maestro","alumno","padre"], el: () => <ComunicadosPage /> },
  pagos: { roles: ["maestro","padre"], el: (_id, r) => r === "padre" ? <MyStudent tab={6} /> : <PaymentsPage mode="teacher" /> },
  gastos: { roles: ["maestro","contador"], el: (_id, r) => r === "contador" ? <OperatingExpensesPage /> : <ExpensesPage /> },
  "pago-a-maestros": { roles: ["contador"], el: () => <TeacherPaymentsPage /> },
  cobranza: { roles: ["contador"], el: () => <PaymentsPage mode="view" /> },
  finanzas: { roles: ["admin","directora"], el: () => <FinanceHub /> },
  "entrega-de-dinero": { roles: ["maestro"], el: () => <HandoffTeacherPage /> },
  "recepcion-de-dinero": { roles: ["contador"], el: () => <ReceptionPage /> },
  distribucion: { roles: ["contador"], el: () => <DistributionHub canEditRules={false} readonly={false} /> },
  cortes: { roles: ["contador"], el: () => <CashClosingsPage /> },
  configuracion: { roles: ["admin"], el: () => <ConfigHub /> },
};

export default function Section() {
  const { section = "", id } = useParams(); const { role } = useAuth();
  if (!role) return null;
  // Cambiar la URL a una sección ajena al rol redirige al inicio del rol.
  if (!sectionAllowed(role, section)) return <Navigate to={homePath(role)} replace />;
  const built = BUILT[section];
  if (built && built.roles.includes(role)) return built.el(id, role);
  const item = NAV[role].find(n => n.path === section)!;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand">{item.label}</h1>
      <div className="card text-sm text-slate-600">Este módulo se construye en un bloque posterior.</div>
    </div>
  );
}
