import { ReactNode } from "react";
import { Link } from "react-router-dom";
import Logo from "../../components/Logo";
import { useSettings } from "../settings/useSettings";

export default function StoreLayout({ children }: { children: ReactNode }) {
  const s = useSettings();
  return (
    <div className="flex min-h-screen flex-col bg-mist">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-brand-dark/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3"><a href="/"><Logo /></a>
          <nav className="flex items-center gap-4 text-sm text-white/80 sm:gap-6" aria-label="Principal">
            <a href="/" className="hidden transition hover:text-gold sm:inline">Inicio</a><Link to="/tienda" className="font-semibold text-gold">Tienda</Link>
            <a href="/#contacto" className="hidden transition hover:text-gold sm:inline">Contacto</a><Link to="/login" className="btn-gold whitespace-nowrap">Iniciar sesión</Link></nav></div>
      </header>
      <div className="flex-1">{children}</div>
      <footer className="bg-brand-dark px-4 py-8 text-sm text-white/70"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4"><Logo /><span>© {new Date().getFullYear()} {s.academyName}</span><a href="/" className="hover:text-gold">Volver al sitio</a></div></footer>
    </div>
  );
}
