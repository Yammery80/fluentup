import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../auth/AuthContext";
import { Student, list } from "../academic/data";
import { Report } from "./reportData";
import ReportView from "./ReportView";

// Padre o alumno: solo reportes APROBADOS (la regla de Firestore lo exige; por eso la consulta filtra por estado).
export default function ReportsFamily() {
  const { role, user } = useAuth(); const [rows, setRows] = useState<Report[] | null>(null); const [err, setErr] = useState("");
  useEffect(() => { (async () => {
    try {
      const sts = await list<Student>("students", role === "padre" ? where("guardianUids", "array-contains", user!.uid) : where("userId", "==", user!.uid));
      const all = await Promise.all(sts.map(async s => (await getDocs(query(collection(db, "students", s.id, "reports"), where("status", "==", "aprobado")))).docs.map(d => ({ ...d.data(), id: d.id }) as Report)));
      setRows(all.flat().sort((a, b) => a.studentName.localeCompare(b.studentName) || a.monthIndex - b.monthIndex));
    } catch { setErr("No se pudieron cargar los reportes."); setRows([]); } })(); }, []);
  return (
    <div className="space-y-4"><h1 className="text-2xl font-bold text-brand">Reportes</h1>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {rows === null && <p>Cargando…</p>}
      {rows?.length === 0 && !err && <div className="card text-sm text-slate-500">Aún no hay reportes disponibles. Aparecerán aquí cuando la directora los apruebe.</div>}
      {rows?.map(r => <ReportView key={r.studentId + r.id} r={r} pdf />)}</div>
  );
}
