import { FormEvent, useEffect, useState } from "react";
import { doc, getDoc, serverTimestamp, updateDoc, where, writeBatch } from "firebase/firestore";
import { Slot } from "../../lib/calc";
import { writeIndividualPlan } from "./individual";
import { db } from "../../lib/firebase";
import { useAuth } from "../auth/AuthContext";
import { Group, LTYPE, LStatus, Lesson, Program, buildPlan, isoDate, list, progress, showDate } from "./data";

const DAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const FIELDS: [keyof Lesson, string][] = [["topic", "Tema"], ["objective", "Objetivo"], ["description", "Descripción"], ["activities", "Actividades"], ["deliverables", "Entregables"], ["materials", "Materiales"]];

export default function PlanPage() {
  const { user } = useAuth();
  const [groups, setGroups] = useState<Group[]>([]); const [programs, setPrograms] = useState<Program[]>([]); const [gid, setGid] = useState("");
  const [lessons, setLessons] = useState<Lesson[]>([]); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [gen, setGen] = useState({ start: isoDate(new Date()), d1: 6, d2: 0, time: "" });
  const [open, setOpen] = useState<Lesson | null>(null); const [month, setMonth] = useState(1);
  const group = groups.find(g => g.id === gid);

  useEffect(() => { Promise.all([list<Group>("groups", where("teacherId", "==", user!.uid)), list<Program>("programs")])
    .then(([g, p]) => { setGroups(g.filter(x => x.active)); setPrograms(p); }).catch(() => setErr("No se pudieron cargar tus grupos.")); }, []);
  const loadLessons = async (g: string) => { try { setLessons((await list<Lesson>("lessons", where("groupId", "==", g))).sort((a, b) => a.seq - b.seq)); } catch { setErr("No se pudo cargar el plan."); } };
  useEffect(() => { setLessons([]); setOpen(null); if (gid) { const g = groups.find(x => x.id === gid); if (g) setGen(v => ({ ...v, d1: g.modality === "F" ? 6 : 1, d2: g.modality === "F" ? 0 : 3 })); loadLessons(gid); } }, [gid]);

  async function generate(e: FormEvent) {
    e.preventDefault(); setErr("");
    const prog = programs.find(p => p.id === group?.programId);
    if (!group || !prog) return setErr("El grupo no tiene un programa válido.");
    if (gen.d1 === gen.d2) return setErr("Elige dos días distintos.");
    if (!window.confirm(`Se crearán ${prog.durationMonths * 8} clases para ${group.name}. ¿Continuar?`)) return;
    setBusy(true);
    try {
      const b = writeBatch(db);
      for (const it of buildPlan(gen.start, [gen.d1, gen.d2], prog.durationMonths, prog.planKind ?? "ingles")) {
        // ID fijo: generar dos veces no duplica clases.
        b.set(doc(db, "lessons", `${group.id}_${String(it.seq).padStart(3, "0")}`), { ...it, groupId: group.id, teacherId: group.teacherId, time: gen.time, topic: "", objective: "", description: "", activities: "", deliverables: "", materials: "", status: "programada", createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      b.update(doc(db, "groups", group.id), { planGenerated: true }); await b.commit(); await loadLessons(group.id);
    } catch { setErr("No se pudo generar el plan. Si ya existía, recarga la página."); } finally { setBusy(false); }
  }
  async function generateInd(e: FormEvent) {
    e.preventDefault(); setErr("");
    const prog = programs.find(p => p.id === group?.programId);
    if (!group || !prog || !group.studentId) return setErr("No se encontró al alumno de este grupo individual.");
    setBusy(true);
    try {
      const slots = ((await getDoc(doc(db, "students", group.studentId))).data()?.schedule ?? []) as Slot[]; if (!slots.length) throw new Error("sin horario");
      await writeIndividualPlan({ groupId: group.id, teacherId: group.teacherId, slots, start: gen.start, months: prog.durationMonths, kind: prog.planKind ?? "ingles" }); await loadLessons(group.id);
    } catch { setErr("No se pudo generar el calendario del alumno."); } finally { setBusy(false); }
  }
  async function saveLesson(e: FormEvent) {
    e.preventDefault(); if (!open) return; setBusy(true); setErr("");
    try {
      await updateDoc(doc(db, "lessons", open.id), { date: open.date, time: open.time, topic: open.topic.trim(), objective: open.objective.trim(), description: open.description.trim(), activities: open.activities.trim(), deliverables: open.deliverables.trim(), materials: open.materials.trim(), status: open.status, ...(open.status === "impartida" ? { completedAt: serverTimestamp() } : {}), updatedAt: serverTimestamp() });
      setOpen(null); await loadLessons(gid);
    } catch { setErr("No se pudo guardar la clase."); } finally { setBusy(false); }
  }
  const pr = progress(lessons); const shown = lessons.filter(l => l.monthIndex === month); const months = Math.max(0, ...lessons.map(l => l.monthIndex));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand">Calendario académico</h1>
      <select className="input max-w-xs" value={gid} onChange={e => setGid(e.target.value)}><option value="">Elige un alumno…</option>{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {groups.length === 0 && <p className="text-sm text-slate-500">Primero crea un grupo en «Mis Grupos».</p>}
      {gid && lessons.length === 0 && group?.individual && <form onSubmit={generateInd} className="card grid gap-3 md:grid-cols-3"><p className="text-sm text-slate-600 md:col-span-3">Alumno individual: el calendario se genera con su horario ({group.schedule}).</p>
        <label className="text-xs text-slate-500">Fecha de la primera clase<input className="input mt-1" type="date" value={gen.start} onChange={e => setGen({ ...gen, start: e.target.value })} required /></label><button className="btn-primary self-end" disabled={busy}>{busy ? "Generando…" : "Generar calendario del alumno"}</button></form>}
      {gid && lessons.length === 0 && !group?.individual && <form onSubmit={generate} className="card grid gap-3 md:grid-cols-4">
        <p className="text-sm text-slate-600 md:col-span-4">Este grupo aún no tiene plan. {(programs.find(p => p.id === group?.programId)?.planKind ?? "ingles") === "continuo" ? "Se generan 8 clases por mes: 7 normales y 1 de evaluación práctica al final del mes." : "Se generan 8 clases por mes: 4 normales, 2 culturales y 2 de evaluación (escrito y oral)."}</p>
        <label className="text-xs text-slate-500">Primera clase<input className="input mt-1" type="date" value={gen.start} onChange={e => setGen({ ...gen, start: e.target.value })} required /></label>
        <label className="text-xs text-slate-500">Día 1<select className="input mt-1" value={gen.d1} onChange={e => setGen({ ...gen, d1: +e.target.value })}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>
        <label className="text-xs text-slate-500">Día 2<select className="input mt-1" value={gen.d2} onChange={e => setGen({ ...gen, d2: +e.target.value })}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>
        <label className="text-xs text-slate-500">Hora<input className="input mt-1" placeholder="10:00" value={gen.time} onChange={e => setGen({ ...gen, time: e.target.value })} /></label>
        <button className="btn-primary md:col-span-4" disabled={busy}>{busy ? "Generando…" : "Generar plan anual"}</button></form>}
      {lessons.length > 0 && <>
        <div className="card"><div className="flex justify-between text-sm"><span>Avance del plan</span><b>{pr.pct}% ({pr.done} de {pr.planned} clases)</b></div>
          <div className="mt-2 h-3 rounded bg-mist"><div className="h-3 rounded bg-gold" style={{ width: `${pr.pct}%` }} /></div></div>
        <select className="input max-w-[10rem]" value={month} onChange={e => setMonth(+e.target.value)}>{Array.from({ length: months }, (_, i) => <option key={i} value={i + 1}>Mes {i + 1}</option>)}</select>
        <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">#</th><th>Fecha</th><th>Hora</th><th>Tipo</th><th>Tema</th><th>Estado</th><th></th></tr></thead><tbody>
          {shown.map(l => <tr key={l.id} className="border-t"><td className="p-3">{l.seq}</td><td>{showDate(l.date)}</td><td>{l.time || "—"}</td><td>{LTYPE[l.type]}{l.evalKind ? ` (${l.evalKind})` : ""}{l.modality ? (l.modality === "S" ? " · entre semana" : " · fin de semana") : ""}{l.makeupFor ? " · reposición" : ""}</td><td>{l.topic || <span className="text-slate-400">Sin tema</span>}</td><td>{l.status}</td>
            <td className="pr-3 text-right"><button className="text-brand underline" onClick={() => setOpen(l)}>Editar</button></td></tr>)}</tbody></table></div></>}
      {open && <form onSubmit={saveLesson} className="card grid gap-3 md:grid-cols-2">
        <h2 className="font-semibold text-brand md:col-span-2">Clase {open.seq} · {LTYPE[open.type]}{open.evalKind ? ` (${open.evalKind})` : ""}</h2>
        <label className="text-xs text-slate-500">Fecha<input className="input mt-1" type="date" value={open.date} onChange={e => setOpen({ ...open, date: e.target.value })} required /></label>
        <label className="text-xs text-slate-500">Hora<input className="input mt-1" value={open.time} onChange={e => setOpen({ ...open, time: e.target.value })} /></label>
        {FIELDS.map(([k, label]) => <label key={k} className="text-xs text-slate-500">{label}<textarea className="input mt-1" rows={2} value={String(open[k] ?? "")} onChange={e => setOpen({ ...open, [k]: e.target.value })} /></label>)}
        <label className="text-xs text-slate-500">Estado<select className="input mt-1" value={open.status} onChange={e => setOpen({ ...open, status: e.target.value as LStatus })}><option value="programada">Programada</option><option value="impartida">Impartida</option><option value="cancelada">Cancelada</option></select></label>
        <div className="flex gap-2 md:col-span-2"><button className="btn-primary" disabled={busy}>Guardar clase</button><button type="button" className="btn" onClick={() => setOpen(null)}>Cancelar</button></div></form>}
    </div>
  );
}
