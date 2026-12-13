import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../auth/AuthContext";
import { Student } from "../academic/data";
import { Report } from "./reportData";
import ReportView from "./ReportView";

// Reportes mensuales del expediente. Familia y alumno solo ven los aprobados (la regla lo exige); el staff ve todos los estados.
export default function ReportsTab({ s }: { s: Student }) {
  const { role } = useAuth(); const family = role === "padre" || role === "alumno";
  const [rows, setRows] = useState<Report[] | null>(null); const [err, setErr] = useState("");
  useEffect(() => { getDocs(family ? query(collection(db, "students", s.id, "reports"), where("status", "==", "aprobado")) : collection(db, "students", s.id, "reports"))
    .then(x => setRows(x.docs.map(d => ({ ...d.data(), id: d.id }) as Report).sort((a, b) => a.monthIndex - b.monthIndex))).catch(() => { setErr("No se pudieron cargar los reportes."); setRows([]); }); }, [s.id]);
  if (!rows) return <p>Cargando…</p>;
  return (<div className="space-y-3">{err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
    {rows.length === 0 && !err && <div className="card text-sm text-slate-500">{family ? "Aún no hay reportes aprobados." : "Este alumno todavía no tiene reportes mensuales."}</div>}
    {rows.map(r => <ReportView key={r.id} r={r} pdf={r.status === "aprobado"} />)}</div>);
}
