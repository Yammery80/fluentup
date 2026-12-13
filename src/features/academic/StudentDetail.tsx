import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { collection, doc, getDoc, orderBy, query, getDocs, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { createUserFn, linkGuardianFn, errText } from "../../lib/api";
import CopyLink from "../../components/CopyLink";
import { useAuth } from "../auth/AuthContext";
import { AttendanceTab, GradesTab, LessonsTab, ProgressTab } from "./StudentTabs";
import { ExpensesTab, PaymentsTab } from "../finance/FinanceTabs";
import LedgerTab from "../finance/LedgerTab";
import ReportsTab from "../reports/ReportsTab";
import { Group, MOD, Program, STATUS, Student, Status, age, isoDate, list, showDate } from "./data";

const TABS = ["Información general", "Calendario", "Asistencia", "Calificaciones", "Progreso", "Reportes", "Pagos", "Gastos", "Resumen"];
interface Hist { id: string; fromGroupId: string; toGroupId: string; at?: { toDate(): Date } }
interface G { id: string; displayName: string; email: string }

export default function StudentDetail({ id, initialTab, embedded }: { id: string; initialTab?: number; embedded?: boolean }) {
  const { section = "" } = useParams(); const [sp] = useSearchParams(); const { role, user } = useAuth();
  const [s, setS] = useState<Student | null>(null); const [groups, setGroups] = useState<Group[]>([]); const [programs, setPrograms] = useState<Program[]>([]);
  const [hist, setHist] = useState<Hist[]>([]); const [mine, setMine] = useState<G[]>([]); const [all, setAll] = useState<G[]>([]);
  const [tab, setTab] = useState(initialTab ?? (Number(sp.get("tab")) || 0)); const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState({ fullName: "", phone: "", notes: "", status: "activo" as Status, groupId: "" });
  const [newG, setNewG] = useState({ displayName: "", email: "" }); const [link, setLink] = useState(""); const [pick, setPick] = useState(""); const [alu, setAlu] = useState("");

  const canTeach = !!s && (role === "maestro" || role === "admin") && (role === "admin" || s.teacherId === user?.uid);
  const canEdit = !!s && (role === "admin" || role === "directora" || (role === "maestro" && s.teacherId === user?.uid));
  const load = useCallback(async () => {
    try {
      const snap = await getDoc(doc(db, "students", id));
      if (!snap.exists()) return setErr("No se encontró el expediente.");
      const st = { id: snap.id, ...snap.data() } as Student; setS(st);
      setEdit({ fullName: st.fullName, phone: st.phone, notes: st.notes, status: st.status, groupId: st.groupId });
      const [g, p, h] = await Promise.all([list<Group>("groups"), list<Program>("programs"),
        getDocs(query(collection(db, "students", id, "groupHistory"), orderBy("at", "desc")))]);
      setGroups(g); setPrograms(p); setHist(h.docs.map(d => ({ id: d.id, ...d.data() }) as Hist));
      if (role !== "padre" && role !== "alumno") {
        const gs = await list<G>("guardians"); setAll(gs); setMine(gs.filter(x => st.guardianUids.includes(x.id)));
      }
    } catch { setErr("No tienes acceso a este expediente o no existe."); }
  }, [id, role]);
  useEffect(() => { load(); }, [load]);
  const gName = (x: string) => groups.find(g => g.id === x)?.name ?? "—";

  async function save() {
    if (!s) return; setErr(""); setOk("");
    if (edit.fullName.trim().length < 3) return setErr("Escribe el nombre completo.");
    const ng = groups.find(g => g.id === edit.groupId); if (!ng) return setErr("Elige un grupo.");
    setBusy(true);
    try {
      const b = writeBatch(db); const changed = ng.id !== s.groupId;
      const patch: Record<string, unknown> = { fullName: edit.fullName.trim(), phone: edit.phone.trim(), notes: edit.notes.trim(), status: edit.status, updatedAt: serverTimestamp() };
      // Cambiar de grupo conserva el historial; el maestro del alumno cambia solo si lo hace staff.
      if (changed) { patch.groupId = ng.id; patch.modality = ng.modality; patch.programId = ng.programId; if (role !== "maestro") patch.teacherId = ng.teacherId;
        b.set(doc(collection(db, "students", id, "groupHistory")), { fromGroupId: s.groupId, toGroupId: ng.id, by: user!.uid, at: serverTimestamp() }); }
      b.update(doc(db, "students", id), patch); await b.commit(); setOk("Cambios guardados."); await load();
    } catch { setErr("No se pudieron guardar los cambios."); } finally { setBusy(false); }
  }
  async function run(fn: () => Promise<void>) { setErr(""); setOk(""); setLink(""); setBusy(true); try { await fn(); await load(); } catch (x) { setErr(errText(x)); } finally { setBusy(false); } }
  const addGuardian = () => run(async () => { if (newG.displayName.trim().length < 3 || !newG.email) throw new Error("Escribe nombre y correo del padre."); const r = await createUserFn({ ...newG, role: "padre", studentId: id }); setLink(r.data.setPasswordLink); setNewG({ displayName: "", email: "" }); });
  const linkExisting = () => run(async () => { if (!pick) throw new Error("Elige un padre."); await linkGuardianFn({ studentId: id, guardianUid: pick }); setPick(""); setOk("Padre vinculado."); });
  const addAlumno = () => run(async () => { if (!alu) throw new Error("Escribe el correo del alumno."); const r = await createUserFn({ email: alu, displayName: s!.fullName, role: "alumno", studentId: id }); setLink(r.data.setPasswordLink); setAlu(""); });

  if (!s) return <p className={err ? "rounded-lg bg-red-50 p-2 text-sm text-red-700" : ""} role={err ? "alert" : undefined}>{err || "Cargando…"}</p>;
  const prog = programs.find(p => p.id === s.programId);
  return (
    <div className="space-y-4">
      {!embedded && <Link to={`/app/${section}`} className="text-sm text-brand underline">← Volver a la lista</Link>}
      <h1 className="text-2xl font-bold text-brand">{s.fullName} <span className="text-base font-normal text-slate-500">{s.code}</span></h1>
      <div className="flex flex-wrap gap-1 border-b">{TABS.map((t, i) => ({ t, i })).filter(({ i }) => !(role === "alumno" && i >= 6) && !(role === "padre" && i === 7)).map(({ t, i }) => <button key={t} onClick={() => setTab(i)} className={`px-3 py-2 text-sm ${tab === i ? "border-b-2 border-gold font-semibold text-brand" : "text-slate-500"}`}>{t}</button>)}</div>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      {link && <CopyLink title="Acceso creado." link={link} />}
      {tab === 1 ? <LessonsTab s={s} /> : tab === 2 ? <AttendanceTab s={s} /> : tab === 3 ? <GradesTab s={s} canTeach={canTeach} /> : tab === 4 ? <ProgressTab s={s} /> : tab === 5 ? <ReportsTab s={s} /> : tab === 6 ? <PaymentsTab s={s} /> : tab === 7 ? <ExpensesTab s={s} /> : tab === 8 ? <LedgerTab s={s} /> : tab !== 0 ? <div className="card text-sm text-slate-600">«{TABS[tab]}» se activa en un bloque posterior.</div> : (<>
        <div className="card grid gap-3 text-sm md:grid-cols-2">
          <div><b>Edad:</b> {age(s.birthDate)} años ({showDate(s.birthDate)})</div><div><b>Programa:</b> {prog?.name ?? "—"} · {MOD[s.modality]}</div>
          {s.individual && s.schedule && <div className="md:col-span-2"><b>Horario individual:</b> {s.schedule.map(x => `${["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"][x.weekday]}${x.time ? " " + x.time : ""} (${x.type === "S" ? "entre semana" : "fin de semana"})`).join(" · ")}</div>}
          <div><b>Inscripción:</b> {showDate(s.enrollmentDate)}</div><div><b>Finalización estimada:</b> {showDate(s.estimatedEndDate)}</div>
          {canEdit ? <>
            <label>Nombre<input className="input mt-1" value={edit.fullName} onChange={e => setEdit({ ...edit, fullName: e.target.value })} /></label>
            <label>Teléfono<input className="input mt-1" value={edit.phone} onChange={e => setEdit({ ...edit, phone: e.target.value })} /></label>
            {!s.individual && <label>Grupo<select className="input mt-1" value={edit.groupId} onChange={e => setEdit({ ...edit, groupId: e.target.value })}>{groups.filter(g => !g.individual && (g.active || g.id === s.groupId)).filter(g => role !== "maestro" || g.teacherId === user?.uid).map(g => <option key={g.id} value={g.id}>{g.name} · {MOD[g.modality]}</option>)}</select></label>}
            <label>Estado<select className="input mt-1" value={edit.status} onChange={e => setEdit({ ...edit, status: e.target.value as Status })}>{STATUS.map(x => <option key={x}>{x}</option>)}</select></label>
            <label className="md:col-span-2">Observaciones<textarea className="input mt-1" rows={2} value={edit.notes} onChange={e => setEdit({ ...edit, notes: e.target.value })} /></label>
            <button className="btn-primary md:col-span-2" onClick={save} disabled={busy}>{busy ? "Guardando…" : "Guardar cambios"}</button>
          </> : <><div><b>Grupo:</b> {gName(s.groupId)}</div><div><b>Estado:</b> {s.status}</div><div className="md:col-span-2"><b>Observaciones:</b> {s.notes || "—"}</div></>}
        </div>
        <div className="card text-sm"><h2 className="mb-2 font-semibold text-brand">Historial de grupos</h2>
          {hist.length === 0 ? <p className="text-slate-500">Sin cambios de grupo. Grupo actual: {gName(s.groupId)}.</p> : <ul className="space-y-1">{hist.map(h => <li key={h.id}>{h.at ? showDate(isoDate(h.at.toDate())) : "…"}: {gName(h.fromGroupId)} → {gName(h.toGroupId)}</li>)}</ul>}</div>
        {canEdit && <div className="card space-y-3 text-sm"><h2 className="font-semibold text-brand">Padres o tutores y acceso del alumno</h2>
          <p>{mine.length ? mine.map(g => `${g.displayName} (${g.email})`).join(" · ") : "Aún no hay padre vinculado."}</p>
          <div className="grid gap-2 md:grid-cols-3"><input className="input" placeholder="Nombre del padre" value={newG.displayName} onChange={e => setNewG({ ...newG, displayName: e.target.value })} />
            <input className="input" type="email" placeholder="Correo del padre" value={newG.email} onChange={e => setNewG({ ...newG, email: e.target.value })} /><button className="btn-primary" onClick={addGuardian} disabled={busy}>Crear acceso de padre</button></div>
          <div className="grid gap-2 md:grid-cols-3"><select className="input md:col-span-2" value={pick} onChange={e => setPick(e.target.value)}><option value="">Vincular padre ya registrado…</option>{all.filter(g => !s.guardianUids.includes(g.id)).map(g => <option key={g.id} value={g.id}>{g.displayName} ({g.email})</option>)}</select><button className="btn-gold" onClick={linkExisting} disabled={busy}>Vincular</button></div>
          {s.userId ? <p className="text-emerald-700">El alumno ya tiene acceso al sistema.</p> : <div className="grid gap-2 md:grid-cols-3"><input className="input md:col-span-2" type="email" placeholder="Correo del alumno (opcional)" value={alu} onChange={e => setAlu(e.target.value)} /><button className="btn-gold" onClick={addAlumno} disabled={busy}>Crear acceso de alumno</button></div>}
        </div>}
      </>)}
    </div>
  );
}
