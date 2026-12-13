import { FormEvent, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { homePath } from "../../types/roles";
import Logo from "../../components/Logo";
import Icon from "../../components/Icon";

const msg = (code: string) => ({
  "auth/invalid-credential": "Correo o contraseña incorrectos.",
  "auth/too-many-requests": "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.",
  "auth/invalid-email": "Escribe un correo válido.",
} as Record<string, string>)[code] ?? "No se pudo iniciar sesión. Inténtalo de nuevo.";

export default function LoginPage() {
  const { login, resetPassword, user, role } = useAuth();
  const [email, setEmail] = useState(""); const [pass, setPass] = useState("");
  const [err, setErr] = useState(""); const [info, setInfo] = useState(""); const [busy, setBusy] = useState(false);
  if (user && role) return <Navigate to={homePath(role)} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(""); setInfo(""); setBusy(true);
    try { await login(email.trim(), pass); } catch (x: any) { setErr(msg(x.code)); } finally { setBusy(false); }
  }
  async function forgot() {
    setErr(""); setInfo("");
    if (!email.trim()) return setErr("Escribe tu correo y vuelve a pulsar «Olvidé mi contraseña».");
    try { await resetPassword(email.trim()); } catch (x: any) {
      // Un correo no registrado no se revela; cualquier otro fallo (red, configuración, límite de envíos) sí se muestra.
      if (x?.code !== "auth/user-not-found") return setErr(({ "auth/invalid-email": "Escribe un correo válido.", "auth/too-many-requests": "Demasiados intentos. Espera unos minutos.", "auth/network-request-failed": "Sin conexión. Revisa tu internet." } as Record<string, string>)[x?.code] ?? "No se pudo enviar el correo. Inténtalo en unos minutos o pide al administrador un enlace de contraseña.");
    }
    setInfo("Si el correo está registrado, recibirás un enlace para crear una contraseña nueva.");
  }
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-brand p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-gold/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-brand-light blur-3xl" />
        <Logo size="lg" className="relative" />
        <div className="relative max-w-md">
          <h2 className="font-display text-4xl font-semibold leading-tight !text-white">Tu seguimiento académico, en un solo lugar.</h2>
          <p className="mt-4 text-white/75">Consulta clases, evaluaciones, reportes y pagos desde cualquier dispositivo.</p>
        </div>
        <Link to="/" className="relative inline-flex items-center gap-2 text-sm text-white/70 hover:text-gold"><Icon name="arrow" className="h-4 w-4 rotate-180" />Volver al sitio</Link>
      </aside>
      <main className="grid place-items-center bg-white p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5">
          <Logo variant="dark" className="lg:hidden" />
          <div><h1 className="font-display text-3xl font-semibold">Inicia sesión</h1><p className="mt-1 text-sm text-slate-500">Entra con el correo que registró la academia.</p></div>
          <label className="block text-sm font-medium text-slate-700">Correo electrónico
            <input className="input mt-1.5" type="email" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} /></label>
          <label className="block text-sm font-medium text-slate-700">Contraseña
            <input className="input mt-1.5" type="password" required autoComplete="current-password" value={pass} onChange={e => setPass(e.target.value)} /></label>
          {err && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{err}</p>}
          {info && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{info}</p>}
          <button className="btn-primary w-full py-3" disabled={busy}>{busy ? "Entrando…" : "Iniciar sesión"}</button>
<div className="flex justify-between text-sm"><button
    type="button"
    onClick={forgot}
    className="font-medium text-brand hover:underline"
  >
    Olvidé mi contraseña
  </button>

  <Link
    to="/"
    className="text-slate-500 hover:underline lg:hidden"
  >
    Volver al sitio
  </Link>
</div>
        </form>
      </main>
    </div>
  );
}
