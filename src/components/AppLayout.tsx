import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../features/auth/AuthContext";
import Logo from "./Logo";
import Icon, { navIcon } from "./Icon";
import { NAV } from "../types/roles";

const ROLE_LABEL = { admin: "Administrador", directora: "Directora", maestro: "Maestro", contador: "Contador", alumno: "Alumno", padre: "Padre o tutor" } as const;

export default function AppLayout() {
  const { role, user, logout } = useAuth(); const [open, setOpen] = useState(false); const { pathname } = useLocation();
  if (!role) return null;
  const items = NAV[role];
  const current = items.find(n => pathname === `/app/${n.path}` || pathname.startsWith(`/app/${n.path}/`))?.label ?? "";
  const email = user?.email ?? "";
  return (
    <div className="min-h-screen md:flex">
      {open && <div className="fixed inset-0 z-20 bg-slate-900/50 md:hidden" onClick={() => setOpen(false)} aria-hidden="true" />}
      <aside className={`fixed inset-y-0 left-0 z-30 flex w-64 flex-col bg-gradient-to-b from-brand to-brand-dark text-white transition-transform md:sticky md:top-0 md:h-screen md:translate-x-0 ${open ? "" : "-translate-x-full"}`}>
        <div className="border-b border-white/10 px-5 py-5"><Logo /></div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4" onClick={() => setOpen(false)} aria-label="Menú principal">
          {items.map(n => (
            <NavLink key={n.path} to={`/app/${n.path}`}
              className={({ isActive }) => `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${isActive ? "bg-white/10 font-semibold text-white" : "text-white/70 hover:bg-white/5 hover:text-white"}`}>
              {({ isActive }) => (<>
                {isActive && <span className="absolute inset-y-2 left-0 w-1 rounded-full bg-gold" />}
                <Icon name={navIcon(n.label)} className={`h-[18px] w-[18px] ${isActive ? "text-gold" : "text-white/50 group-hover:text-gold"}`} />
                {n.label}
              </>)}
            </NavLink>))}
        </nav>
        <div className="border-t border-white/10 p-3">
          <button onClick={logout} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-white/70 transition hover:bg-white/5 hover:text-white">
            <Icon name="logout" className="h-[18px] w-[18px] text-white/50" />Cerrar sesión</button>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-slate-200/70 bg-white/85 px-4 py-3 backdrop-blur md:px-8">
          <button className="rounded-lg p-2 text-brand ring-1 ring-slate-200 md:hidden" onClick={() => setOpen(true)} aria-label="Abrir menú"><Icon name="menu" /></button>
          <h2 className="text-base font-semibold text-brand">{current}</h2>
          <div className="ml-auto flex items-center gap-3">
            <div className="hidden text-right leading-tight sm:block"><div className="max-w-[16rem] truncate text-sm font-medium text-slate-700">{email}</div><div className="text-xs text-slate-500">{ROLE_LABEL[role]}</div></div>
            <div className="grid h-9 w-9 place-items-center rounded-full bg-brand font-semibold text-gold ring-2 ring-gold/60" aria-hidden="true">{(email[0] ?? "?").toUpperCase()}</div>
          </div>
        </header>
        <main className="mx-auto max-w-7xl p-4 md:p-8"><Outlet /></main>
      </div>
    </div>
  );
}
