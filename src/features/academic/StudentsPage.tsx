import { FormEvent, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { addDoc, collection, doc, serverTimestamp, setDoc, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatMXN } from "../../lib/money";
import { useAuth } from "../auth/AuthContext";
import { Slot, weeklyCost } from "../../lib/calc";
import { DAYS, writeIndividualPlan } from "./individual";
import { Group, MOD, Program, STATUS, Student, addMonths, age, isoDate, list, showDate } from "./data";

interface T { id: string; displayName: string }
type Kind = "grupo" | "individual";
const blankSlots = (): Slot[] => [{ weekday: 6, type: "F", time: "" }, { weekday: 3, type: "S", time: "" }];

export default function StudentsPage({ tab, noCreate, title: ttl }: { tab?: number; noCreate?: boolean; title?: string } = {}) {
  const { section = "" } = useParams(); const { role, user } = useAuth();
  const canCreate = !noCreate && (role === "admin" || role === "directora" || role === "maestro"), staff = role === "admin" || role === "directora";
  const [rows, setRows] = useState<Student[]>([]); const [groups, setGroups] = useState<Group[]>([]); const [programs, setPrograms] = useState<Program[]>([]); const [teachers, setTeachers] = useState<T[]>([]);
  const [loading, setLoading] = useState(true); const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState(""); const [status, setStatus] = useState("");
  const [kind] = useState<Kind>("individual"); /* ya no se crean grupos: cada alumno tiene su propio horario */ const [slots, setSlots] = useState<Slot[]>(blankSlots());
  const [f, setF] = useState({ fullName: "", birthDate: "", phone: "", groupId: "", programId: "", teacherId: "", enrollmentDate: isoDate(new Date()), notes: "" });

  const load = async () => {
    setLoading(true);
    try {
      // Cada rol consulta solo lo que las reglas le permiten ver.
      const q = role === "maestro" ? [where("teacherId", "==", user!.uid)] : role === "padre" ? [where("guardianUids", "array-contains", user!.uid)] : role === "alumno" ? [where("userId", "==", user!.uid)] : [];
      const [s, g, p] = await Promise.all([list<Student>("students", ...q), list<Group>("groups"), list<Program>("programs")]);
      setRows(s.sort((a, b) => a.fullName.localeCompare(b.fullName))); setGroups(g); setPrograms(p.filter(x => x.active));
      if (staff) setTeachers(await list<T>("users", where("role", "==", "maestro"), where("active", "==", true)));
    } catch { setErr("No se pudo cargar la lista de alumnos."); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const myGroups = groups.filter(g => g.active && !g.individual && (role !== "maestro" || g.teacherId === user?.uid));
  const gName = (id: string) => groups.find(g => g.id === id)?.name ?? "—";
  const prog = programs.find(p => p.id === f.programId);
  const weekly = prog ? weeklyCost(slots, { S: prog.weeklyCents.S / 2, F: prog.weeklyCents.F / 2 }) : null;
  const setSlot = (i: number, patch: Partial<Slot>) => setSlots(slots.map((s, j) => j === i ? { ...s, ...patch } : s));

  async function create(e: FormEvent) {
    e.preventDefault(); setErr(""); setOk("");
    if (f.fullName.trim().length < 3) return setErr("Escribe el nombre completo del alumno.");
    if (!f.birthDate || new Date(f.birthDate) > new Date()) return setErr("Escribe una fecha de nacimiento válida.");
    const base = { code: "FU-" + Math.random().toString(36).slice(2, 8).toUpperCase(), fullName: f.fullName.trim(), birthDate: f.birthDate, phone: f.phone.trim(), enrollmentDate: f.enrollmentDate,
      status: "activo", notes: f.notes.trim(), guardianUids: [], branchId: "principal", createdBy: user!.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
    if (kind === "grupo") {
      const g = groups.find(x => x.id === f.groupId), p = programs.find(x => x.id === g?.programId);
      if (!g || !p) return setErr("Elige un grupo. Si no hay ninguno, crea uno primero en Grupos.");
      setBusy(true);
      try { await addDoc(collection(db, "students"), { ...base, programId: p.id, modality: g.modality, groupId: g.id, teacherId: g.teacherId, estimatedEndDate: addMonths(f.enrollmentDate, p.durationMonths) });
        setF({ ...f, fullName: "", birthDate: "", phone: "", notes: "" }); setOk("Alumno registrado."); await load(); }
      catch { setErr("No se pudo registrar al alumno."); } finally { setBusy(false); }
      return;
    }
    // Alumno individual: horario propio, con clases de fin de semana y/o entre semana
    const teacherId = role === "maestro" ? user!.uid : f.teacherId;
    if (!prog) return setErr("Elige el programa."); if (!teacherId) return setErr("Elige el maestro."); if (slots.length === 0) return setErr("Agrega al menos una clase por semana.");
    const clean = slots.map(s => ({ weekday: s.weekday, type: s.type, ...(s.time?.trim() ? { time: s.time.trim() } : {}) }));
    const modality = clean.every(s => s.type === "S") ? "S" : clean.every(s => s.type === "F") ? "F" : "M";
    const sref = doc(collection(db, "students")), gid = `ind_${sref.id}`;
    const summary = clean.map(s => `${DAYS[s.weekday].slice(0, 3)}${s.time ? " " + s.time : ""} (${s.type === "S" ? "sem" : "fin"})`).join(" · ");
    setBusy(true);
    try {
      await setDoc(doc(db, "groups", gid), { name: `Individual · ${f.fullName.trim()}`, programId: prog.id, modality, teacherId, schedule: summary, active: true, individual: true, studentId: sref.id, createdBy: user!.uid, createdAt: serverTimestamp() });
      await setDoc(sref, { ...base, programId: prog.id, modality, groupId: gid, teacherId, individual: true, schedule: clean, estimatedEndDate: addMonths(f.enrollmentDate, prog.durationMonths) });
      try { const n = await writeIndividualPlan({ groupId: gid, teacherId, slots: clean, start: f.enrollmentDate, months: prog.durationMonths, kind: prog.planKind ?? "ingles" }); setOk(`Alumno individual registrado con su calendario anual (${n} clases).`); }
      catch { setErr("El alumno se registró, pero no se pudo generar su calendario. Genéralo desde «Calendario»."); }
      setF({ ...f, fullName: "", birthDate: "", phone: "", notes: "" }); await load();
    } catch { setErr("No se pudo registrar al alumno."); } finally { setBusy(false); }
  }
  const shown = rows.filter(s => (s.fullName + s.code).toLowerCase().includes(search.toLowerCase()) && (!status || s.status === status));
  const title = ttl ?? (role === "padre" ? "Mis hijos" : role === "maestro" ? "Mis alumnos" : "Alumnos");

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand">{title}</h1>
      {canCreate && <form onSubmit={create} className="card grid gap-3 md:grid-cols-3">
        <input className="input" placeholder="Nombre completo" value={f.fullName} onChange={e => setF({ ...f, fullName: e.target.value })} />
        <label className="text-xs text-slate-500">Fecha de nacimiento<input className="input mt-1" type="date" value={f.birthDate} onChange={e => setF({ ...f, birthDate: e.target.value })} /></label>
        <input className="input" placeholder="Teléfono de contacto" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} />
        {kind === "grupo" ? <select className="input" value={f.groupId} onChange={e => setF({ ...f, groupId: e.target.value })}><option value="">Grupo…</option>{myGroups.map(g => <option key={g.id} value={g.id}>{g.name} · {MOD[g.modality]}</option>)}</select>
          : <select className="input" value={f.programId} onChange={e => setF({ ...f, programId: e.target.value })}><option value="">Programa…</option>{programs.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
        {kind === "individual" && staff && <select className="input" value={f.teacherId} onChange={e => setF({ ...f, teacherId: e.target.value })}><option value="">Maestro…</option>{teachers.map(t => <option key={t.id} value={t.id}>{t.displayName}</option>)}</select>}
        <label className="text-xs text-slate-500">{kind === "grupo" ? "Fecha de inscripción" : "Fecha de la primera clase"}<input className="input mt-1" type="date" value={f.enrollmentDate} onChange={e => setF({ ...f, enrollmentDate: e.target.value })} /></label>
        {kind === "individual" && <div className="space-y-2 rounded-lg border border-slate-200 p-3 md:col-span-3">
          <div className="text-sm font-semibold text-brand">Clases por semana ({slots.length}) · elige el día, el tipo (entre semana o fin de semana) y la hora de cada una</div>
          {slots.map((s, i) => <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
            <select className="input" value={s.weekday} onChange={e => setSlot(i, { weekday: +e.target.value })} aria-label="Día">{DAYS.map((d, k) => <option key={d} value={k}>{d}</option>)}</select>
            <select className="input" value={s.type} onChange={e => setSlot(i, { type: e.target.value as "S" | "F" })} aria-label="Tipo de clase"><option value="F">Fin de semana</option><option value="S">Entre semana</option></select>
            <input className="input" placeholder="Hora (ej. 10:00)" value={s.time ?? ""} onChange={e => setSlot(i, { time: e.target.value })} />
            <button type="button" className="text-red-700 underline" onClick={() => setSlots(slots.filter((_, j) => j !== i))}>Quitar</button></div>)}
          {slots.length < 7 && <button type="button" className="text-sm text-brand underline" onClick={() => setSlots([...slots, { weekday: 6, type: "F", time: "" }])}>+ Agregar clase semanal</button>}
          {weekly !== null && <p className="text-sm text-slate-700">Costo por semana: <b>{formatMXN(weekly)}</b> · 4 semanas: <b>{formatMXN(weekly * 4)}</b> <span className="text-xs text-slate-500">(cada clase cuesta según su tipo)</span></p>}</div>}
        <input className="input md:col-span-2" placeholder="Observaciones" value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} />
        <button className="btn-primary" disabled={busy}>{busy ? "Registrando…" : "Registrar alumno"}</button>
        <p className="text-xs text-slate-500 md:col-span-3">{kind === "grupo" ? "El programa, la modalidad y el maestro se toman del grupo." : "Se genera el calendario anual del alumno con su horario y el tipo de cada clase."} La fecha de finalización se calcula con la duración del programa. El padre se vincula desde el expediente.</p>
      </form>}
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}{ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      <div className="flex gap-3"><input className="input max-w-xs" placeholder="Buscar por nombre o ID" value={search} onChange={e => setSearch(e.target.value)} />
        <select className="input max-w-[11rem]" value={status} onChange={e => setStatus(e.target.value)}><option value="">Todos los estados</option>{STATUS.map(s => <option key={s} value={s}>{s}</option>)}</select></div>
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm">
        <thead className="bg-mist text-slate-600"><tr><th className="p-3">ID</th><th>Nombre</th><th>Edad</th><th>Grupo</th><th>Inscripción</th><th>Estado</th><th></th></tr></thead>
        <tbody>
          {loading && <tr><td className="p-4" colSpan={7}>Cargando…</td></tr>}
          {!loading && shown.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={7}>{rows.length ? "Ningún alumno coincide con la búsqueda." : "Aún no hay alumnos registrados."}</td></tr>}
          {shown.map(s => <tr key={s.id} className="border-t"><td className="p-3">{s.code}</td><td>{s.fullName}</td><td>{age(s.birthDate)}</td><td>{s.individual ? "Individual" : gName(s.groupId)}</td><td>{showDate(s.enrollmentDate)}</td><td>{s.status}</td>
            <td className="pr-3 text-right"><Link className="text-brand underline" to={`/app/${section}/${s.id}${tab !== undefined ? `?tab=${tab}` : ""}`}>Abrir expediente</Link></td></tr>)}
        </tbody></table></div>
    </div>
  );
}
