import { FormEvent, useEffect, useState } from "react";
import { addDoc, collection, doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatMXN, pesosToCents } from "../../lib/money";
import { Program, list } from "./data";

const empty = { name: "", months: "12", s: "150", f: "125", kind: "ingles" as "ingles" | "continuo" };

export default function ProgramsPage() {
  const [rows, setRows] = useState<Program[]>([]); const [f, setF] = useState(empty); const [editing, setEditing] = useState<string | null>(null);
  const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const load = () => list<Program>("programs").then(setRows).catch(() => setErr("No se pudieron cargar los programas."));
  useEffect(() => { load(); }, []);

  async function save(e: FormEvent) {
    e.preventDefault(); setErr(""); setOk("");
    const months = Number(f.months), s = Number(f.s), w = Number(f.f);
    if (f.name.trim().length < 3) return setErr("Escribe el nombre del programa.");
    if (!Number.isInteger(months) || months < 1 || months > 60) return setErr("La duración debe ser de 1 a 60 meses.");
    if (!(s > 0) || !(w > 0)) return setErr("El costo por clase debe ser mayor a cero.");
    const data = { name: f.name.trim(), durationMonths: months, classCents: { S: pesosToCents(s), F: pesosToCents(w) }, weeklyCents: { S: pesosToCents(s) * 2, F: pesosToCents(w) * 2 },   // weeklyCents (2 clases) se conserva para pagos y sitio público
       planKind: f.kind, updatedAt: serverTimestamp() };
    setBusy(true);
    try {
      if (editing) await updateDoc(doc(db, "programs", editing), data);
      else await addDoc(collection(db, "programs"), { ...data, active: true, published: false, createdAt: serverTimestamp() });
      setF(empty); setEditing(null); setOk("Programa guardado."); await load();
    } catch { setErr("No se pudo guardar el programa."); } finally { setBusy(false); }
  }
  const togglePub = async (p: Program) => { try { await updateDoc(doc(db, "programs", p.id), { published: !p.published }); await load(); } catch { setErr("No se pudo cambiar la publicación."); } };
  const edit = (p: Program) => { setEditing(p.id); setF({ name: p.name, months: String(p.durationMonths), s: String(p.weeklyCents.S / 200), f: String(p.weeklyCents.F / 200), kind: p.planKind ?? "ingles" }); };
  const toggle = async (p: Program) => { try { await updateDoc(doc(db, "programs", p.id), { active: !p.active }); await load(); } catch { setErr("No se pudo cambiar el estado."); } };

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand">Programas académicos</h1>
      <form onSubmit={save} className="card grid gap-3 md:grid-cols-5">
        <input className="input md:col-span-2" placeholder="Nombre (ej. Inglés anual)" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
        <input className="input" type="number" placeholder="Meses" value={f.months} onChange={e => setF({ ...f, months: e.target.value })} aria-label="Duración en meses" />
        <input className="input" type="number" placeholder="$ por clase entre semana" value={f.s} onChange={e => setF({ ...f, s: e.target.value })} aria-label="Costo por clase entre semana" />
        <input className="input" type="number" placeholder="$ por clase fin de semana" value={f.f} onChange={e => setF({ ...f, f: e.target.value })} aria-label="Costo por clase fin de semana" />
        <select className="input md:col-span-3" value={f.kind} onChange={e => setF({ ...f, kind: e.target.value as "ingles" | "continuo" })} aria-label="Estructura del mes"><option value="ingles">Estructura del mes: inglés (2 semanas de clase, 1 cultural, 1 de evaluación)</option><option value="continuo">Estructura del mes: computación (todas normales + 1 evaluación al mes)</option></select>
        <p className="text-xs text-slate-500 md:col-span-5">Captura lo que cuesta UNA clase de 1 hora, entre semana y en fin de semana. Cada alumno elige cuántas clases tiene por semana y puede combinar días entre semana y de fin de semana.</p>
        <div className="flex gap-2 md:col-span-5"><button className="btn-primary" disabled={busy}>{editing ? "Guardar cambios" : "Crear programa"}</button>
          {editing && <button type="button" className="btn" onClick={() => { setEditing(null); setF(empty); }}>Cancelar</button>}</div>
      </form>
      {ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm">
        <thead className="bg-mist text-slate-600"><tr><th className="p-3">Programa</th><th>Duración</th><th>Clase entre semana</th><th>Clase fin de semana</th><th>Estado</th><th>Página pública</th><th></th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={7}>Aún no hay programas. Crea el de inglés con el formulario de arriba.</td></tr>}
          {rows.map(p => <tr key={p.id} className="border-t"><td className="p-3">{p.name}<div className="text-xs text-slate-500">{p.planKind === "continuo" ? "Evaluación 1 vez al mes" : "Ciclo de inglés (cultural + evaluación)"}</div></td><td>{p.durationMonths} meses</td>
            <td>{formatMXN(p.weeklyCents.S / 2)} por clase</td><td>{formatMXN(p.weeklyCents.F / 2)} por clase</td>
            <td>{p.active ? "Activo" : "Inactivo"}</td><td>{p.published ? "Publicado" : "Oculto"}</td>
            <td className="space-x-3 pr-3 text-right"><button className="text-brand underline" onClick={() => edit(p)}>Editar</button><button className="text-brand underline" onClick={() => toggle(p)}>{p.active ? "Desactivar" : "Activar"}</button><button className="text-brand underline" onClick={() => togglePub(p)}>{p.published ? "Ocultar en el sitio" : "Publicar en el sitio"}</button></td></tr>)}
        </tbody></table></div>
    </div>
  );
}
