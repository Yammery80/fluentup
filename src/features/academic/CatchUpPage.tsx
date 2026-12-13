import { useEffect, useMemo, useState } from "react";
import { doc, getDoc, serverTimestamp, where, writeBatch } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../auth/AuthContext";
import { ASTATUS, AStatus, Group, LTYPE, Lesson, Student, isoDate, list, showDate } from "./data";

// «Poner al día»: el maestro registra, clase por clase, las clases que ya pasaron: si hubo o no, y la asistencia de cada alumno.
type Held = "si" | "no";
export default function CatchUpPage() {
  const { user } = useAuth();
  const [groups, setGroups] = useState<Group[]>([]); const [students, setStudents] = useState<Student[]>([]); const [gid, setGid] = useState("");
  const [lessons, setLessons] = useState<Lesson[]>([]); const [lid, setLid] = useState(""); const [showAll, setShowAll] = useState(false);
  const [held, setHeld] = useState<Held>("si"); const [marks, setMarks] = useState<Record<string, AStatus>>({});
  const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const today = isoDate(new Date());

  useEffect(() => { Promise.all([list<Group>("groups", where("teacherId", "==", user!.uid)), list<Student>("students", where("teacherId", "==", user!.uid))])
    .then(([g, s]) => { setGroups(g.filter(x => x.active)); setStudents(s.filter(x => x.status === "activo")); }).catch(() => setErr("No se pudieron cargar tus grupos.")); }, []);
  useEffect(() => { setLid(""); setLessons([]); setOk(""); if (gid) list<Lesson>("lessons", where("groupId", "==", gid)).then(l => setLessons(l.sort((a, b) => a.date.localeCompare(b.date) || a.seq - b.seq))).catch(() => setErr("No se pudo cargar el calendario.")); }, [gid]);

  const past = useMemo(() => lessons.filter(l => l.date <= today), [lessons, today]);
  const pending = past.filter(l => l.status === "programada");
  const shown = showAll ? past : pending;
  const cur = lessons.find(l => l.id === lid);
  const roster = students.filter(s => s.groupId === gid && (!cur?.forStudentId || s.id === cur.forStudentId));

  // Al elegir una clase: si ya tenía asistencia se muestra; si no, todos «presente» para marcar solo las faltas.
  useEffect(() => {
    setErr(""); if (!cur) return setMarks({});
    setHeld(cur.status === "cancelada" ? "no" : "si");
    Promise.all(roster.map(async s => { const d = await getDoc(doc(db, "students", s.id, "attendance", cur.id)); return [s.id, (d.exists() ? d.data().status : "presente") as AStatus] as const; }))
      .then(x => setMarks(Object.fromEntries(x))).catch(() => setErr("No se pudo cargar la asistencia."));
  }, [lid, students]);

  async function save() {
    if (!cur) return; setBusy(true); setErr(""); setOk("");
    try {
      const b = writeBatch(db);
      if (held === "si") {
        roster.forEach(s => b.set(doc(db, "students", s.id, "attendance", cur.id), { lessonId: cur.id, groupId: gid, date: cur.date, status: marks[s.id] ?? "presente", by: user!.uid, backfilled: true, updatedAt: serverTimestamp() }));
        b.update(doc(db, "lessons", cur.id), { status: "impartida", completedAt: serverTimestamp(), updatedAt: serverTimestamp() });
      } else b.update(doc(db, "lessons", cur.id), { status: "cancelada", updatedAt: serverTimestamp() });
      await b.commit();
      const next = pending.find(l => l.id !== cur.id && l.date > cur.date) ?? pending.find(l => l.id !== cur.id);
      setLessons(ls => ls.map(x => x.id === cur.id ? { ...x, status: held === "si" ? "impartida" : "cancelada" } : x));
      setOk(held === "si" ? "Clase registrada como impartida con su asistencia." : "Clase marcada como «no hubo clase».");
      setLid(next && !showAll ? next.id : "");
    } catch { setErr("No se pudo guardar. Revisa tu conexión e inténtalo de nuevo."); } finally { setBusy(false); }
  }
  const tag = (l: Lesson) => l.status === "impartida" ? "✓ impartida" : l.status === "cancelada" ? "✗ no hubo" : "pendiente";
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand">Poner al día</h1>
      <p className="text-sm text-slate-600">Registra las clases que ya pasaron: marca si hubo clase y la asistencia de cada alumno. Al guardar, el sistema pasa a la siguiente clase pendiente.</p>
      <div className="flex flex-wrap items-center gap-3">
        <select className="input max-w-xs" value={gid} onChange={e => setGid(e.target.value)}><option value="">Alumno…</option>{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
        {gid && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} />Ver también las ya registradas</label>}</div>
      {gid && lessons.length === 0 && <p className="text-sm text-slate-500">Este grupo no tiene calendario. Genéralo en «Calendario» con la fecha real de la primera clase y vuelve aquí.</p>}
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      {gid && lessons.length > 0 && <p className="text-sm text-slate-600">Por registrar: <b>{pending.length}</b> de {past.length} clases que ya pasaron.</p>}
      {gid && shown.length === 0 && lessons.length > 0 && <div className="card text-sm text-emerald-700">No hay clases pendientes de registrar. ¡Todo al día!</div>}
      {shown.length > 0 && <div className="grid gap-4 md:grid-cols-[18rem_1fr]">
        <div className="card max-h-[28rem] overflow-y-auto p-0">{shown.map(l => <button key={l.id} onClick={() => { setLid(l.id); setOk(""); }} className={`block w-full border-b px-3 py-2 text-left text-sm ${l.id === lid ? "bg-brand/10 font-semibold" : "hover:bg-mist"}`}>
          {showDate(l.date)} · {LTYPE[l.type]}{l.evalKind ? ` (${l.evalKind})` : ""}<span className={`ml-2 text-xs ${l.status === "programada" ? "text-amber-700" : l.status === "impartida" ? "text-emerald-700" : "text-slate-500"}`}>{tag(l)}</span></button>)}</div>
        <div className="card space-y-3">{!cur ? <p className="text-sm text-slate-500">Elige una clase de la lista.</p> : <>
          <h2 className="font-semibold text-brand">{showDate(cur.date)} · {LTYPE[cur.type]}</h2>
          <div className="flex gap-4 text-sm"><label className="flex items-center gap-2"><input type="radio" checked={held === "si"} onChange={() => setHeld("si")} />Sí hubo clase</label>
            <label className="flex items-center gap-2"><input type="radio" checked={held === "no"} onChange={() => setHeld("no")} />No hubo clase</label></div>
          {held === "si" && <div>{roster.length === 0 && <p className="text-sm text-slate-500">No hay alumnos activos en este grupo.</p>}
            {roster.map(s => <div key={s.id} className="flex items-center justify-between gap-3 border-b py-1 text-sm"><span>{s.fullName}</span>
              <select className="input max-w-[11rem] py-1" value={marks[s.id] ?? "presente"} onChange={e => setMarks({ ...marks, [s.id]: e.target.value as AStatus })}>{Object.entries(ASTATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>)}</div>}
          {held === "no" && <p className="rounded bg-amber-50 p-2 text-sm text-amber-800">La clase quedará cancelada: no cuenta en el progreso ni en lo pagado.</p>}
          <button className="btn-primary" onClick={save} disabled={busy}>{busy ? "Guardando…" : "Guardar y seguir"}</button></>}</div></div>}
    </div>
  );
}
