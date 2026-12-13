import { useEffect, useState } from "react";
import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../auth/AuthContext";
import { Group, Lesson, Program, Student, list, progress } from "../academic/data";
import { Report, RStatus, RSTATUS, rid } from "./reportData";
import ReportView from "./ReportView";

const EMPTY = { topics: "", strengths: "", improvements: "", recommendations: "", comments: "" };
type Snap = Pick<Report, "attendancePct" | "writtenScore" | "oralScore" | "monthlyScore" | "progressPct" | "singleEval">;

export default function ReportsTeacher() {
  const { user } = useAuth();
  const [students, setStudents] = useState<Student[]>([]); const [sid, setSid] = useState(""); const [month, setMonth] = useState(1);
  const [f, setF] = useState(EMPTY); const [snap, setSnap] = useState<Snap | null>(null); const [status, setStatus] = useState<RStatus | null>(null); const [note, setNote] = useState("");
  const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false); const [saved, setSaved] = useState<Report | null>(null);
  useEffect(() => { list<Student>("students", where("teacherId", "==", user!.uid)).then(s => setStudents(s.filter(x => x.status === "activo").sort((a, b) => a.fullName.localeCompare(b.fullName)))).catch(() => setErr("No se pudieron cargar tus alumnos.")); }, []);
  const s = students.find(x => x.id === sid);

  // Calcula los datos automáticos del mes (asistencia, calificaciones, progreso, temas) y carga el reporte existente.
  async function load() {
    if (!s) return; setErr(""); setOk(""); setSaved(null);
    try {
      const [ls, att, asm, rep] = await Promise.all([list<Lesson>("lessons", where("groupId", "==", s.groupId)),
        getDocs(collection(db, "students", s.id, "attendance")), getDoc(doc(db, "students", s.id, "assessments", rid(month))), getDoc(doc(db, "students", s.id, "reports", rid(month)))]);
      const inMonth = new Map(ls.filter(l => l.monthIndex === month).map(l => [l.id, l]));
      const recs = att.docs.filter(d => inMonth.has(d.id)).map(d => d.data().status as string);
      const base = recs.length - recs.filter(x => x === "justificada").length;
      const a = asm.exists() ? asm.data() : null;
      setSnap({ attendancePct: base ? Math.round((recs.filter(x => x === "presente" || x === "retardo").length / base) * 100) : null,
        writtenScore: a?.writtenScore ?? null, oralScore: a?.oralScore ?? null, monthlyScore: a?.monthlyScore ?? null, singleEval: a?.single === true, progressPct: progress(ls).pct });
      if (rep.exists()) { const r = rep.data() as Report; setF({ topics: r.topics, strengths: r.strengths, improvements: r.improvements, recommendations: r.recommendations, comments: r.comments }); setStatus(r.status); setNote(r.reviewNote ?? ""); setSaved({ ...r, id: rep.id }); }
      else { setStatus(null); setNote("");
        setF({ ...EMPTY, topics: [...inMonth.values()].filter(l => l.status === "impartida" && l.topic).sort((x, y) => x.seq - y.seq).map(l => l.topic).join(", "), strengths: a?.strengths ?? "", improvements: a?.improvements ?? "", recommendations: a?.recommendations ?? "" }); }
    } catch { setErr("No se pudo cargar la información del mes."); }
  }
  useEffect(() => { setSnap(null); setStatus(null); if (sid) load(); }, [sid, month]);

  async function save(send: boolean) {
    if (!s || !snap) return; setErr(""); setOk("");
    if (send && (!f.strengths.trim() || !f.improvements.trim() || !f.recommendations.trim() || !f.comments.trim())) return setErr("Para enviar a revisión llena fortalezas, áreas de mejora, recomendaciones y comentarios.");
    if (send && snap.monthlyScore === null) return setErr("Falta registrar la evaluación de este mes en «Calificaciones» del alumno.");
    setBusy(true);
    try {
      const [g, p] = await Promise.all([getDoc(doc(db, "groups", s.groupId)), getDoc(doc(db, "programs", s.programId))]);
      const ref = doc(db, "students", s.id, "reports", rid(month));
      const data = { studentId: s.id, studentName: s.fullName, teacherId: user!.uid, teacherName: user!.displayName ?? user!.email ?? "", groupName: (g.data() as Group | undefined)?.name ?? "—", programName: (p.data() as Program | undefined)?.name ?? "—",
        monthIndex: month, ...snap, topics: f.topics.trim(), strengths: f.strengths.trim(), improvements: f.improvements.trim(), recommendations: f.recommendations.trim(), comments: f.comments.trim(), updatedAt: serverTimestamp() };
      // La regla exige crear siempre como borrador; luego pasa a revisión.
      await setDoc(ref, { ...data, status: "borrador" as RStatus });
      if (send) await setDoc(ref, { ...data, status: "revision" as RStatus });
      setOk(send ? "Reporte enviado a la directora para revisión." : "Borrador guardado."); await load();
    } catch { setErr("No se pudo guardar el reporte."); } finally { setBusy(false); }
  }
  const locked = status === "revision" || status === "aprobado";
  const field = (k: keyof typeof EMPTY, label: string, rows = 2) => <label className="text-xs text-slate-500 md:col-span-2">{label}<textarea className="input mt-1" rows={rows} disabled={locked} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand">Reportes mensuales</h1>
      <div className="flex flex-wrap gap-3"><select className="input max-w-xs" value={sid} onChange={e => setSid(e.target.value)}><option value="">Alumno…</option>{students.map(x => <option key={x.id} value={x.id}>{x.fullName}</option>)}</select>
        <select className="input max-w-[9rem]" value={month} onChange={e => setMonth(+e.target.value)}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>Mes {i + 1}</option>)}</select></div>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      {s && snap && <>
        <div className="card text-sm"><b>Estado:</b> {status ? RSTATUS[status] : "Sin crear"} · <b>Asistencia del mes:</b> {snap.attendancePct === null ? "—" : snap.attendancePct + "%"} · <b>Mensual:</b> {snap.monthlyScore === null ? "falta evaluación" : snap.monthlyScore.toFixed(1)} · <b>Progreso:</b> {snap.progressPct}%
          {status === "devuelto" && note && <p className="mt-2 rounded bg-amber-50 p-2 text-amber-800"><b>Comentario de la directora:</b> {note}</p>}</div>
        {status === "aprobado" && saved ? <ReportView r={saved} pdf /> :
          <div className="card grid gap-3 md:grid-cols-2">{field("topics", "Temas estudiados")}{field("strengths", "Fortalezas")}{field("improvements", "Aspectos por mejorar")}{field("recommendations", "Recomendaciones")}{field("comments", "Comentarios del maestro", 3)}
            {!locked ? <div className="flex gap-2 md:col-span-2"><button className="btn" onClick={() => save(false)} disabled={busy}>Guardar borrador</button><button className="btn-primary" onClick={() => save(true)} disabled={busy}>Enviar a revisión</button></div>
              : <p className="text-sm text-slate-600 md:col-span-2">El reporte está en revisión y no se puede editar.</p>}</div>}</>}
    </div>
  );
}
