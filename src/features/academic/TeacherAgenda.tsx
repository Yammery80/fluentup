import { useEffect, useState } from "react";
import { collectionGroup, getDocs, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { completeMakeupFn, decideRequestFn, errText } from "../../lib/api";
import { addDays, weekBounds } from "../../lib/calc";
import { useAuth } from "../auth/AuthContext";
import { Group, LTYPE, Lesson, LType, isoDate, list, showDate } from "./data";

interface Req { id: string; studentId: string; studentName: string; lessonId: string; date: string; time: string; lessonType: LType; modality: "S" | "F"; choice?: "reponer" | "cancelar"; makeupDate?: string; makeupTime?: string; reason: string; status: "pendiente" | "aceptada" | "rechazada"; requestedByName: string; decisionNote?: string }
const DIA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const MOD_TXT = { S: "entre semana", F: "fin de semana" } as const;

// Horario semanal del maestro (sus clases de grupo e individuales) y solicitudes de cancelación de las familias.
function TeacherAgenda({ teacherId, canDecide }: { teacherId: string; canDecide: boolean }) {
  const [ref, setRef] = useState(isoDate(new Date())); const [a, b] = weekBounds(ref);
  const [lessons, setLessons] = useState<Lesson[] | null>(null); const [groups, setGroups] = useState<Map<string, Group>>(new Map()); const [reqs, setReqs] = useState<Req[]>([]);
  const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const [ls, gs, rq] = await Promise.all([list<Lesson>("lessons", where("teacherId", "==", teacherId), where("date", ">=", a), where("date", "<=", b)), list<Group>("groups", where("teacherId", "==", teacherId)),
        getDocs(query(collectionGroup(db, "classRequests"), where("teacherId", "==", teacherId)))]);
      setLessons(ls); setGroups(new Map(gs.map(g => [g.id, g]))); setReqs(rq.docs.map(d => ({ ...d.data(), id: d.id }) as Req));
    } catch { setErr("No se pudo cargar el horario."); setLessons([]); }
  };
  useEffect(() => { setLessons(null); load(); }, [teacherId, a]);
  async function decide(r: Req, accept: boolean) {
    setErr(""); setOk("");
    let note = ""; if (!accept) { note = window.prompt("Motivo del rechazo (se le muestra a la familia):") ?? ""; if (!note) return; }
    else if (!window.confirm(`¿Aceptar la cancelación de ${r.studentName} el ${showDate(r.date)}?\n\n${r.choice === "reponer" ? `Se creará su clase de reposición el ${showDate(r.makeupDate ?? r.date)} ${r.makeupTime ?? ""}.` : "No se repone."}\nSi la clase ya estaba pagada, se descuenta de todos los rubros (renta, contador, graduación, maestros…)${r.choice === "reponer" ? " y vuelve a contarse cuando se imparta la reposición" : ""}.`)) return;
    setBusy(true);
    try { await decideRequestFn({ studentId: r.studentId, lessonId: r.lessonId, accept, note }); setOk(accept ? "Cancelación aceptada." : "Solicitud rechazada."); await load(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  async function held(l: Lesson) {
    setErr(""); setOk(""); setBusy(true);
    try { await completeMakeupFn({ lessonId: l.id, markHeld: true }); setOk("Reposición registrada: la clase vuelve a contarse."); await load(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  const pending = reqs.filter(r => r.status === "pendiente").sort((x, y) => x.date.localeCompare(y.date)), done = reqs.filter(r => r.status !== "pendiente").sort((x, y) => y.date.localeCompare(x.date)).slice(0, 8);
  const cancelled = new Map<string, number>(); reqs.filter(r => r.status === "aceptada").forEach(r => cancelled.set(r.lessonId, (cancelled.get(r.lessonId) ?? 0) + 1));
  const week = (lessons ?? []).filter(l => l.status !== "cancelada").length;
  return (
    <div className="space-y-4">
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}{ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      <div className="card space-y-2"><h2 className="font-semibold text-brand">Solicitudes de cancelación {pending.length > 0 && <span className="ml-1 rounded-full bg-gold px-2 py-0.5 text-xs text-brand">{pending.length}</span>}</h2>
        {pending.length === 0 ? <p className="text-sm text-slate-500">No hay solicitudes pendientes.</p> : pending.map(r => (
          <div key={r.studentId + r.lessonId} className="rounded-lg border border-slate-200 p-3 text-sm"><b>{r.studentName}</b> · {showDate(r.date)} {r.time} · {LTYPE[r.lessonType]} ({MOD_TXT[r.modality]})
            <p className="text-xs text-slate-600">{r.choice === "reponer" ? `Quiere reponerla el ${showDate(r.makeupDate ?? r.date)} ${r.makeupTime ?? ""}` : "Cancelar sin reposición"}</p>
            <p className="text-slate-600">«{r.reason}» <span className="text-xs text-slate-400">— {r.requestedByName}</span></p>
            {canDecide && <div className="mt-2 flex gap-2"><button className="btn-primary py-1" onClick={() => decide(r, true)} disabled={busy}>Aceptar</button><button className="btn py-1" onClick={() => decide(r, false)} disabled={busy}>Rechazar</button></div>}</div>))}
        {done.length > 0 && <details className="text-sm"><summary className="cursor-pointer text-brand">Últimas decisiones</summary><ul className="mt-1 space-y-1">{done.map(r => <li key={r.studentId + r.lessonId}>{showDate(r.date)} · {r.studentName}: <b className={r.status === "aceptada" ? "text-emerald-700" : "text-red-700"}>{r.status}</b>{r.decisionNote ? ` — ${r.decisionNote}` : ""}</li>)}</ul></details>}</div>
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex gap-2"><button className="btn" onClick={() => setRef(addDays(ref, -7))}>‹ Semana anterior</button><button className="btn" onClick={() => setRef(isoDate(new Date()))}>Hoy</button><button className="btn" onClick={() => setRef(addDays(ref, 7))}>Semana siguiente ›</button></div>
        <div className="text-sm text-slate-600">{showDate(a)} – {showDate(b)} · <b>{week}</b> clases</div></div>
      {lessons === null ? <p>Cargando…</p> : <div className="grid gap-3 md:grid-cols-7">{DIA.map((d, i) => { const day = addDays(a, i), items = lessons.filter(l => l.date === day).sort((x, y) => (x.time || "99").localeCompare(y.time || "99"));
        return (<div key={day} className={`rounded-lg border p-2 ${day === isoDate(new Date()) ? "border-gold bg-amber-50" : "border-slate-200 bg-white"}`}><div className="mb-1 text-xs font-semibold text-brand">{d} {day.slice(8)}/{day.slice(5, 7)}</div>
          {items.length === 0 ? <div className="text-xs text-slate-300">—</div> : items.map(l => <div key={l.id} className={`mb-1 rounded border p-1.5 text-xs ${l.status === "cancelada" ? "border-slate-100 bg-slate-50 text-slate-400 line-through" : l.status === "impartida" ? "border-emerald-200 bg-emerald-50" : "border-slate-200"}`}>
            <b>{l.time || "Sin hora"}</b> · {groups.get(l.groupId)?.name ?? "Grupo"}<div>{LTYPE[l.type]}{l.evalKind ? ` (${l.evalKind})` : ""}{l.modality ? ` · ${MOD_TXT[l.modality]}` : ""}{l.makeupFor ? " · reposición" : ""}</div>{l.topic && <div className="text-slate-500">{l.topic}</div>}
            {l.makeupFor && l.status === "programada" && canDecide && <button className="mt-1 text-brand underline" onClick={() => held(l)} disabled={busy}>Marcar impartida</button>}
            {(cancelled.get(l.id) ?? 0) > 0 && l.status !== "cancelada" && <div className="text-amber-700">{cancelled.get(l.id)} alumno(s) cancelaron</div>}</div>)}</div>); })}</div>}
    </div>
  );
}
export function MyAgenda() {
  const { user } = useAuth();
  return (<div className="space-y-4"><h1 className="text-2xl font-bold text-brand">Mi horario</h1><TeacherAgenda teacherId={user!.uid} canDecide /></div>);
}
export function StaffAgenda() {
  const [ts, setTs] = useState<{ id: string; displayName: string }[]>([]); const [tid, setTid] = useState("");
  useEffect(() => { list<{ id: string; displayName: string }>("users", where("role", "==", "maestro"), where("active", "==", true)).then(x => setTs(x.sort((p, q) => p.displayName.localeCompare(q.displayName)))).catch(() => {}); }, []);
  return (<div className="space-y-4"><h1 className="text-2xl font-bold text-brand">Horarios de maestros</h1>
    <select className="input max-w-xs" value={tid} onChange={e => setTid(e.target.value)} aria-label="Maestro"><option value="">Elige un maestro…</option>{ts.map(t => <option key={t.id} value={t.id}>{t.displayName}</option>)}</select>
    {tid ? <TeacherAgenda key={tid} teacherId={tid} canDecide /> : <p className="text-sm text-slate-500">Elige un maestro para ver sus clases de la semana.</p>}</div>);
}
