import { FormEvent, useCallback, useEffect, useState } from "react";
import { collection, getDocs, limit, orderBy, query, where, QueryConstraint } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { createUserFn, passwordLinkFn, setUserActiveFn, setUserRoleFn, errText } from "../../lib/api";
import CopyLink from "../../components/CopyLink";
import { Role } from "../../types/roles";
import { useAuth } from "../auth/AuthContext";

interface U { id: string; displayName: string; email: string; role: Role; active: boolean }
const LABEL: Record<Role, string> = { admin: "Administrador", directora: "Directora", maestro: "Maestro", contador: "Contador", alumno: "Alumno", padre: "Padre o tutor" };

// fixedRole: la sección «Maestros» solo muestra y crea maestros.
export default function UsersPage({ fixedRole }: { fixedRole?: Role }) {
  const { role: me, user } = useAuth();
  const creatable: Role[] = fixedRole ? [fixedRole] : me === "admin" ? ["admin","directora","maestro","contador","alumno","padre"] : ["maestro","contador","alumno","padre"];
  const [rows, setRows] = useState<U[]>([]); const [loading, setLoading] = useState(true); const [err, setErr] = useState("");
  const [filter, setFilter] = useState<Role | "">(fixedRole ?? ""); const [search, setSearch] = useState("");
  const [f, setF] = useState({ email: "", displayName: "", role: creatable[0] });
  const [busy, setBusy] = useState(false); const [link, setLink] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setErr("");
    try {
      const c: QueryConstraint[] = [];
      if (filter) c.push(where("role", "==", filter));
      const snap = await getDocs(query(collection(db, "users"), ...c, limit(200)));
      setRows(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<U, "id">) })).sort((a, b) => a.displayName.localeCompare(b.displayName)));
    } catch { setErr("No se pudo cargar la lista de usuarios."); } finally { setLoading(false); }
  }, [filter]);
  useEffect(() => { load(); }, [load]);

  async function create(e: FormEvent) {
    e.preventDefault(); setErr(""); setLink("");
    if (f.displayName.trim().length < 3) return setErr("Escribe el nombre completo.");
    setBusy(true);
    try { const r = await createUserFn(f); setLink(r.data.setPasswordLink); setF({ ...f, email: "", displayName: "" }); await load(); }
    catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  }
  async function toggle(u: U) {
    const verb = u.active ? "desactivar" : "reactivar";
    if (!window.confirm(`¿Seguro que quieres ${verb} a ${u.displayName}?`)) return;
    try { await setUserActiveFn({ uid: u.id, active: !u.active }); await load(); } catch (x) { setErr(errText(x)); }
  }
  async function passLink(u: U) { setErr(""); setLink(""); try { setLink((await passwordLinkFn({ uid: u.id })).data.setPasswordLink); } catch (x) { setErr(errText(x)); } }
  const STAFF: Role[] = ["admin", "directora", "maestro", "contador"];
  async function changeRole(u: U, r: Role) {
    if (r === u.role) return;
    const reason = window.prompt(`Vas a cambiar a ${u.displayName} de «${LABEL[u.role]}» a «${LABEL[r]}».\nEscribe el motivo (queda en la auditoría):`); if (!reason) return;
    try { await setUserRoleFn({ uid: u.id, role: r, reason }); await load(); } catch (x) { setErr(errText(x)); }
  }
  const shown = rows.filter(u => (u.displayName + u.email).toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand">{fixedRole ? "Maestros" : "Usuarios"}</h1>
      <form onSubmit={create} className="card grid gap-3 md:grid-cols-4">
        <input className="input" placeholder="Nombre completo" value={f.displayName} onChange={e => setF({ ...f, displayName: e.target.value })} required />
        <input className="input" type="email" placeholder="Correo" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} required />
        <select className="input" value={f.role} onChange={e => setF({ ...f, role: e.target.value as Role })} disabled={creatable.length === 1}>
          {creatable.map(r => <option key={r} value={r}>{LABEL[r]}</option>)}</select>
        <button className="btn-primary" disabled={busy}>{busy ? "Creando…" : "Crear usuario"}</button>
      </form>
      {link && <CopyLink title="Enlace listo." link={link} />}
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      <div className="flex gap-3">
        <input className="input max-w-xs" placeholder="Buscar por nombre o correo" value={search} onChange={e => setSearch(e.target.value)} />
        {!fixedRole && <select className="input max-w-[12rem]" value={filter} onChange={e => setFilter(e.target.value as Role | "")}>
          <option value="">Todos los roles</option>{Object.entries(LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {loading && <tr><td className="p-4" colSpan={5}>Cargando…</td></tr>}
            {!loading && shown.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={5}>No hay usuarios todavía. Usa el formulario de arriba para crear el primero.</td></tr>}
            {shown.map(u => (
              <tr key={u.id} className="border-t"><td className="p-3">{u.displayName}</td><td>{u.email}</td><td>{me === "admin" && !fixedRole && STAFF.includes(u.role) && u.id !== user?.uid ? <select className="input py-1" value={u.role} onChange={e => changeRole(u, e.target.value as Role)} aria-label={`Rol de ${u.displayName}`}>{STAFF.map(r => <option key={r} value={r}>{LABEL[r]}</option>)}</select> : LABEL[u.role]}</td>
                <td><span className={u.active ? "text-emerald-700" : "text-red-700"}>{u.active ? "Activo" : "Desactivado"}</span></td>
                <td className="pr-3 text-right">{(me === "admin" || me === "directora") && u.active && <button className="mr-3 text-brand underline" onClick={() => passLink(u)}>Enlace de contraseña</button>}{u.id !== user?.uid && <button className="text-brand underline" onClick={() => toggle(u)}>{u.active ? "Desactivar" : "Reactivar"}</button>}</td></tr>))}
          </tbody></table>
      </div>
    </div>
  );
}
