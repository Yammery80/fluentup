export type Role = "admin" | "directora" | "maestro" | "contador" | "alumno" | "padre";
export interface NavItem { label: string; path: string }

function slug(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, "-");
}
const mk = (names: string[]): NavItem[] => names.map(n => ({ label: n, path: slug(n) }));

// Menú por rol (sección 23 del documento). El primer elemento es el dashboard.
export const NAV: Record<Role, NavItem[]> = {
  admin: mk(["Dashboard","Usuarios","Alumnos","Maestros","Horarios","Académico","Libros","Tienda en línea","Finanzas","Reportes","Comunicados","Anuncios","Configuración","Página Pública"]),
  directora: mk(["Dashboard","Maestros","Alumnos","Horarios","Plan Académico","Evaluaciones","Finanzas","Reportes","Comunicados","Página Pública"]),
  maestro: mk(["Dashboard","Mis Alumnos","Mi Horario","Calendario","Poner al Día","Asistencia","Evaluaciones","Reportes","Pagos","Gastos","Entrega de Dinero","Comunicados"]),
  contador: mk(["Dashboard","Recepción de Dinero","Cobranza","Pago a Maestros","Gastos","Distribución","Cortes","Reportes"]),
  alumno: mk(["Mi Dashboard","Mi Calendario","Mis Clases","Mi Progreso","Calificaciones","Reportes","Comunicados","Libros"]),
  padre: mk(["Dashboard","Mis Hijos","Progreso","Evaluaciones","Pagos","Reportes","Comunicados","Libros"]),
};
export const homePath = (r: Role) => "/app/" + NAV[r][0].path;
export const isRole = (v: unknown): v is Role => typeof v === "string" && v in NAV;
