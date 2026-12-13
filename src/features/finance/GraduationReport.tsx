import { useEffect, useState } from "react";
import { collectionGroup, getDocs, orderBy, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatMXN } from "../../lib/money";
import { Payment, downloadCsv } from "./financeData";

// Fondo de graduación acumulado por alumno en el año (suma de la graduación guardada en cada pago registrado).
export default function GraduationReport() {
  const [year, setYear] = useState(new Date().getFullYear()); const [rows, setRows] = useState<Payment[] | null>(null); const [err, setErr] = useState("");
  useEffect(() => { setRows(null); getDocs(query(collectionGroup(db, "payments"), where("date", ">=", `${year}-01-01`), where("date", "<=", `${year}-12-31`), orderBy("date"))).then(s => setRows(s.docs.map(d => ({ ...d.data(), id: d.id }) as Payment))).catch(() => { setErr("No se pudo cargar el reporte."); setRows([]); }); }, [year]);
  const m = new Map<string, { name: string; group: string; classes: number; grad: number; paid: number }>();
  (rows ?? []).filter(p => p.status === "registrado").forEach(p => { const x = m.get(p.studentId) ?? { name: p.studentName, group: p.groupName, classes: 0, grad: 0, paid: 0 }; x.classes += p.classesCovered ?? 0; x.grad += p.graduationCents ?? 0; x.paid += p.amountCents; m.set(p.studentId, x); });
  const list = [...m.values()].sort((a, b) => a.name.localeCompare(b.name)); const total = list.reduce((a, x) => a + x.grad, 0);
  return (
    <div className="space-y-4"><h1 className="text-2xl font-bold text-brand">Fondo de graduación</h1>
      <div className="flex flex-wrap items-center gap-3"><select className="input max-w-[8rem]" value={year} onChange={e => setYear(+e.target.value)}>{[0, 1, 2].map(i => <option key={i}>{new Date().getFullYear() - i}</option>)}</select>
        <button className="btn-gold" onClick={() => downloadCsv(`graduacion-${year}.csv`, ["Alumno", "Grupo", "Clases pagadas", "Pagado MXN", "Graduación MXN"], list.map(x => [x.name, x.group, x.classes, (x.paid / 100).toFixed(2), (x.grad / 100).toFixed(2)]))}>Exportar CSV</button></div>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      <div className="card"><div className="text-sm text-slate-500">Total acumulado en {year}</div><div className="text-3xl font-bold text-brand">{formatMXN(total)}</div></div>
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Alumno</th><th>Grupo</th><th>Clases pagadas</th><th>Pagado</th><th>Graduación</th></tr></thead><tbody>
        {rows === null && <tr><td className="p-4" colSpan={5}>Cargando…</td></tr>}{rows && list.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={5}>No hay pagos en {year}.</td></tr>}
        {list.map(x => <tr key={x.name + x.group} className="border-t"><td className="p-3">{x.name}</td><td>{x.group}</td><td>{x.classes}</td><td>{formatMXN(x.paid)}</td><td className="font-semibold">{formatMXN(x.grad)}</td></tr>)}</tbody></table></div>
      <p className="text-xs text-slate-500">Solo cuentan los pagos que indican las clases que cubren; el monto de graduación se guarda en cada pago con la tarifa vigente ese día.</p></div>
  );
}
