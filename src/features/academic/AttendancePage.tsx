import { useEffect, useState } from "react";
import { doc, getDoc, serverTimestamp, where, writeBatch } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { completeMakeupFn } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";
import { ASTATUS, AStatus, Group, LTYPE, Lesson, Student, list, showDate } from "./data";

export default function AttendancePage() {
  const { user } = useAuth();
  const [groups, setGroups] = useState<Group[]>([]); const [students, setStudents] = useState<Student[]>([]);
  const [gid, setGid] = useState(""); const [lessons, setLessons] = useState<Lesson[]>([]); const [lid, setLid] = useState("");
  const [marks, setMarks] = useState<Record<string, AStatus>>({}); const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);

  useEffect(() => { Promise.all([list<Group>("groups", where("teacherId", "==", user!.uid)), list<Student>("students", where("teacherId", "==", user!.uid))])
    .then(([g, s]) => { setGroups(g.filter(x => x.active)); setStudents(s.filter(x => x.status === "activo")); }).catch(() => setErr("No se pudieron cargar tus grupos.")); }, []);
  useEffect(() => { setLid(""); setLessons([]); if (gid) list<Lesson>("lessons", where("groupId", "==", gid)).then(l => setLessons(l.filter(x => x.status !== "cancelada").sort((a, b) => a.seq - b.seq))).catch(() => setErr("No se pudo cargar el plan.")); }, [gid]);
  const curLesson = lessons.find(x => x.id === lid); const roster = students.filter(s => s.groupId === gid && (!curLesson?.forStudentId || s.id === curLesson.forStudentId));
  useEffect(() => { // carga la asistencia ya guardada de esa clase
    setOk(""); if (!lid) return setMarks({});
    Promise.all(roster.map(async s => { const d = await getDoc(doc(db, "students", s.id, "attendance", lid)); return [s.id, (d.exists() ? d.data().status : "presente") as AStatus] as const; }))
      .then(x => setMarks(Object.fromEntries(x))).catch(() => setErr("No se pudo cargar la asistencia."));
  }, [lid, students]);

  async function save() {
    const l = lessons.find(x => x.id === lid); if (!l) return; setBusy(true); setErr(""); setOk("");
    try {
      const b = writeBatch(db);
      roster.forEach(s => b.set(doc(db, "students", s.id, "attendance", lid), { lessonId: lid, groupId: gid, date: l.date, status: marks[s.id] ?? "presente", by: user!.uid, updatedAt: serverTimestamp() }));
      if (l.status === "programada") b.update(doc(db, "lessons", lid), { status: "impartida", completedAt: serverTimestamp(), updatedAt: serverTimestamp() });
      await b.commit(); if (l.makeupFor) completeMakeupFn({ lessonId: lid }).catch(() => {}); setOk("Asistencia guardada. La clase quedó marcada como impartida.");
      setLessons(ls => ls.map(x => x.id === lid ? { ...x, status: "impartida" } : x));
    } catch { setErr("No se pudo guardar la asistencia."); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand">Asistencia</h1>
      <div className="flex flex-wrap gap-3">
        <select className="input max-w-xs" value={gid} onChange={e => setGid(e.target.value)}><option value="">Alumno…</option>{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
        <select className="input max-w-xs" value={lid} onChange={e => setLid(e.target.value)} disabled={!gid}><option value="">Clase…</option>{lessons.map(l => <option key={l.id} value={l.id}>{showDate(l.date)} · {LTYPE[l.type]}{l.status === "impartida" ? " ✓" : ""}</option>)}</select></div>
      {gid && lessons.length === 0 && <p className="text-sm text-slate-500">Este grupo no tiene plan. Genera el plan en «Calendario».</p>}
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      {lid && <div className="card space-y-2">{roster.length === 0 && <p className="text-sm text-slate-500">No hay alumnos activos en este grupo.</p>}
        {roster.map(s => <div key={s.id} className="flex items-center justify-between gap-3 border-b py-1 text-sm"><span>{s.fullName}</span>
          <select className="input max-w-[11rem] py-1" value={marks[s.id] ?? "presente"} onChange={e => setMarks({ ...marks, [s.id]: e.target.value as AStatus })}>{Object.entries(ASTATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>)}
        {roster.length > 0 && <button className="btn-primary" onClick={save} disabled={busy}>{busy ? "Guardando…" : "Guardar asistencia"}</button>}</div>}
    </div>
  );
}
