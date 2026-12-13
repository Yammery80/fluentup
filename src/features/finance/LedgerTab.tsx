import { useEffect, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatDate, formatMXN } from "../../lib/money";
import { useAuth } from "../auth/AuthContext";
import { Student, isoDate } from "../academic/data";
import { Expense, Payment, monthLabel } from "./financeData";

const monday = (iso: string) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoDate(d); };
// «Control mensual y anual» del maestro: pagos, impresiones/gastos y graduación por mes o por semana, con total anual.
export default function LedgerTab({ s }: { s: Student }) {
  const { role } = useAuth(); const [pay, setPay] = useState<Payment[] | null>(null); const [exp, setExp] = useState<Expense[]>([]); const [err, setErr] = useState("");
  const [year, setYear] = useState(new Date().getFullYear()); const [mode, setMode] = useState<"mes" | "semana">("mes");
  useEffect(() => { (async () => { try {
    setPay((await getDocs(collection(db, "students", s.id, "payments"))).docs.map(d => ({ ...d.data(), id: d.id }) as Payment));
    if (role !== "padre") setExp((await getDocs(collection(db, "students", s.id, "expenses"))).docs.map(d => ({ ...d.data(), id: d.id }) as Expense));
  } catch { setErr("No se pudo cargar el resumen."); setPay([]); } })(); }, [s.id]);
  if (!pay) return <p>Cargando…</p>;
  const yr = String(year), P = pay.filter(p => p.status === "registrado" && p.date.startsWith(yr)), E = exp.filter(x => x.status === "registrado" && x.date.startsWith(yr));
  const k = (d: string) => mode === "mes" ? d.slice(0, 7) : monday(d);
  const m = new Map<string, { classes: number; paid: number; exp: number; grad: number }>(); const row = (key: string) => { const r = m.get(key) ?? { classes: 0, paid: 0, exp: 0, grad: 0 }; m.set(key, r); return r; };
  P.forEach(p => { const r = row(k(p.date)); r.classes += p.classesCovered ?? 0; r.paid += p.amountCents; r.grad += p.graduationCents ?? 0; }); E.forEach(x => { row(k(x.date)).exp += x.amountCents; });
  const list = [...m].sort((a, b) => a[0].localeCompare(b[0])); const T = list.reduce((a, [, r]) => ({ classes: a.classes + r.classes, paid: a.paid + r.paid, exp: a.exp + r.exp, grad: a.grad + r.grad }), { classes: 0, paid: 0, exp: 0, grad: 0 });
  const years = [...new Set([new Date().getFullYear(), ...pay.map(p => +p.date.slice(0, 4))])].sort((a, b) => b - a);
  return (
    <div className="space-y-3">{err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      <div className="grid gap-3 sm:grid-cols-4">{[["Total pagado", T.paid], ...(role !== "padre" ? [["Total gastado", T.exp], ["Saldo (pagado − gastado)", T.paid - T.exp]] : []), ["Graduación acumulada", T.grad]].map(([l, v]) => <div key={String(l)} className="card"><div className="text-sm text-slate-500">{l}</div><div className="text-xl font-bold text-brand">{formatMXN(v as number)}</div></div>)}</div>
      <div className="flex gap-3"><select className="input max-w-[8rem]" value={year} onChange={e => setYear(+e.target.value)}>{years.map(y => <option key={y}>{y}</option>)}</select>
        <select className="input max-w-[10rem]" value={mode} onChange={e => setMode(e.target.value as "mes" | "semana")}><option value="mes">Por mes</option><option value="semana">Por semana</option></select></div>
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">{mode === "mes" ? "Mes" : "Semana del"}</th><th>Clases</th><th>Pagado</th>{role !== "padre" && <th>Impresiones y gastos</th>}<th>Graduación</th></tr></thead><tbody>
        {list.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={5}>Sin movimientos en {year}.</td></tr>}
        {list.map(([key, r]) => <tr key={key} className="border-t"><td className="p-3">{mode === "mes" ? monthLabel(key + "-01") : formatDate(new Date(key + "T00:00:00"))}</td><td>{r.classes}</td><td>{formatMXN(r.paid)}</td>{role !== "padre" && <td>{formatMXN(r.exp)}</td>}<td>{formatMXN(r.grad)}</td></tr>)}
        {list.length > 0 && <tr className="border-t bg-mist font-semibold"><td className="p-3">Total {year}</td><td>{T.classes}</td><td>{formatMXN(T.paid)}</td>{role !== "padre" && <td>{formatMXN(T.exp)}</td>}<td>{formatMXN(T.grad)}</td></tr>}</tbody></table></div></div>
  );
}
