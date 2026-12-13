import { useEffect, useState } from "react";
import { collectionGroup, doc, getDocs, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../auth/AuthContext";
import { Report } from "./reportData";
import ReportView from "./ReportView";

export default function ReportsReview() {
  const { user } = useAuth(); const [rows, setRows] = useState<Report[] | null>(null); const [open, setOpen] = useState<Report | null>(null);
  const [note, setNote] = useState(""); const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const load = async () => { try { const s = await getDocs(query(collectionGroup(db, "reports"), where("status", "==", "revision"))); setRows(s.docs.map(d => ({ ...d.data(), id: d.id }) as Report)); } catch { setErr("No se pudieron cargar los reportes pendientes."); setRows([]); } };
  useEffect(() => { load(); }, []);
  async function decide(status: "aprobado" | "devuelto") {
    if (!open) return; setErr(""); setOk("");
    if (status === "devuelto" && note.trim().length < 3) return setErr("Escribe qué debe corregir el maestro.");
    if (status === "aprobado" && !window.confirm("Al aprobar, el padre y el alumno podrán ver y descargar el reporte. ¿Continuar?")) return;
    setBusy(true);
    try { await updateDoc(doc(db, "students", open.studentId, "reports", open.id), { status, reviewNote: note.trim(), reviewedBy: user!.uid, reviewedAt: serverTimestamp(), updatedAt: serverTimestamp() });
      setOk(status === "aprobado" ? "Reporte aprobado." : "Reporte devuelto al maestro."); setOpen(null); setNote(""); await load(); }
    catch { setErr("No se pudo registrar la decisión."); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand">Reportes por revisar</h1>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Alumno</th><th>Mes</th><th>Maestro</th><th>Grupo</th><th></th></tr></thead><tbody>
        {rows === null && <tr><td className="p-4" colSpan={5}>Cargando…</td></tr>}
        {rows?.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={5}>No hay reportes pendientes de revisión.</td></tr>}
        {rows?.map(r => <tr key={r.studentId + r.id} className="border-t"><td className="p-3">{r.studentName}</td><td>{r.monthIndex}</td><td>{r.teacherName}</td><td>{r.groupName}</td><td className="pr-3 text-right"><button className="text-brand underline" onClick={() => { setOpen(r); setNote(""); }}>Revisar</button></td></tr>)}</tbody></table></div>
      {open && <><ReportView r={open} />
        <div className="card space-y-2"><textarea className="input" rows={2} placeholder="Comentario para el maestro (obligatorio si lo devuelves)" value={note} onChange={e => setNote(e.target.value)} />
          <div className="flex gap-2"><button className="btn-primary" onClick={() => decide("aprobado")} disabled={busy}>Aprobar</button><button className="btn" onClick={() => decide("devuelto")} disabled={busy}>Devolver al maestro</button><button className="btn" onClick={() => setOpen(null)}>Cerrar</button></div></div></>}
    </div>
  );
}
