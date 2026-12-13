import { FormEvent, useEffect, useState } from "react";
import { addDoc, collection, doc, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../auth/AuthContext";
import { Group, MOD, Modality, Program, list } from "./data";

interface T { id: string; displayName: string }

export default function GroupsPage() {
  const { role, user } = useAuth(); const isTeacher = role === "maestro";
  const [groups, setGroups] = useState<Group[]>([]); const [programs, setPrograms] = useState<Program[]>([]); const [teachers, setTeachers] = useState<T[]>([]);
  const [f, setF] = useState({ name: "", programId: "", modality: "F" as Modality, teacherId: "", schedule: "" });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const [g, p] = await Promise.all([
        isTeacher ? list<Group>("groups", where("teacherId", "==", user!.uid)) : list<Group>("groups"), list<Program>("programs")]);
      setGroups(g); setPrograms(p.filter(x => x.active));
      if (!isTeacher) setTeachers(await list<T>("users", where("role", "==", "maestro"), where("active", "==", true)));
    } catch { setErr("No se pudieron cargar los grupos."); }
  };
  useEffect(() => { load(); }, []);
  const tName = (id: string) => (id === user?.uid ? "Tú" : teachers.find(t => t.id === id)?.displayName ?? "—");
  const pName = (id: string) => programs.find(p => p.id === id)?.name ?? "—";

  async function create(e: FormEvent) {
    e.preventDefault(); setErr("");
    const teacherId = isTeacher ? user!.uid : f.teacherId;
    if (f.name.trim().length < 2) return setErr("Escribe el nombre del grupo.");
    if (!f.programId) return setErr("Elige un programa. Si no hay ninguno, pide a la directora que lo cree.");
    if (!teacherId) return setErr("Elige el maestro responsable.");
    setBusy(true);
    try {
      await addDoc(collection(db, "groups"), { name: f.name.trim(), programId: f.programId, modality: f.modality, teacherId, schedule: f.schedule.trim(), active: true, createdBy: user!.uid, createdAt: serverTimestamp() });
      setF({ ...f, name: "", schedule: "" }); await load();
    } catch { setErr("No se pudo crear el grupo."); } finally { setBusy(false); }
  }
  const setTeacher = async (g: Group, teacherId: string) => { try { await updateDoc(doc(db, "groups", g.id), { teacherId }); await load(); } catch { setErr("No se pudo cambiar el maestro."); } };
  const toggle = async (g: Group) => { try { await updateDoc(doc(db, "groups", g.id), { active: !g.active }); await load(); } catch { setErr("No se pudo cambiar el estado."); } };

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand">{isTeacher ? "Mis grupos" : "Grupos"}</h1>
      <form onSubmit={create} className="card grid gap-3 md:grid-cols-3">
        <input className="input" placeholder="Nombre del grupo" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
        <select className="input" value={f.programId} onChange={e => setF({ ...f, programId: e.target.value })}><option value="">Programa…</option>{programs.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <select className="input" value={f.modality} onChange={e => setF({ ...f, modality: e.target.value as Modality })}>{Object.entries(MOD).filter(([k]) => k !== "M").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        {!isTeacher && <select className="input" value={f.teacherId} onChange={e => setF({ ...f, teacherId: e.target.value })}><option value="">Maestro…</option>{teachers.map(t => <option key={t.id} value={t.id}>{t.displayName}</option>)}</select>}
        <input className="input" placeholder="Horario (ej. Sáb y Dom 10:00)" value={f.schedule} onChange={e => setF({ ...f, schedule: e.target.value })} />
        <button className="btn-primary" disabled={busy}>{busy ? "Creando…" : "Crear grupo"}</button>
      </form>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm">
        <thead className="bg-mist text-slate-600"><tr><th className="p-3">Grupo</th><th>Programa</th><th>Modalidad</th><th>Horario</th><th>Maestro</th><th>Estado</th><th></th></tr></thead>
        <tbody>
          {groups.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={7}>No hay grupos todavía. Crea el primero con el formulario de arriba.</td></tr>}
          {groups.map(g => <tr key={g.id} className="border-t"><td className="p-3">{g.name}</td><td>{pName(g.programId)}</td><td>{MOD[g.modality]}</td><td>{g.schedule || "—"}</td>
            <td>{isTeacher ? "Tú" : <select className="input py-1" value={g.teacherId} onChange={e => setTeacher(g, e.target.value)}>{!teachers.some(t => t.id === g.teacherId) && <option value={g.teacherId}>{tName(g.teacherId)}</option>}{teachers.map(t => <option key={t.id} value={t.id}>{t.displayName}</option>)}</select>}</td>
            <td>{g.active ? "Activo" : "Inactivo"}</td><td className="pr-3 text-right"><button className="text-brand underline" onClick={() => toggle(g)}>{g.active ? "Desactivar" : "Activar"}</button></td></tr>)}
        </tbody></table></div>
    </div>
  );
}
