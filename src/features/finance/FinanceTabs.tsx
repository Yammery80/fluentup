import { useEffect, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatMXN, formatDate } from "../../lib/money";
import { Student } from "../academic/data";
import { CONCEPT, ECONCEPT, Expense, HANDOFF, METHOD, Payment, groupTotals, monthLabel, sum, weekLabel } from "./financeData";
import { downloadReceiptPdf } from "./receiptPdf";
import { openReceipt } from "./ExpensesPage";

function useSub<T>(s: Student, sub: string) {
  const [rows, setRows] = useState<T[] | null>(null); const [err, setErr] = useState("");
  useEffect(() => { getDocs(collection(db, "students", s.id, sub)).then(x => setRows(x.docs.map(d => ({ ...d.data(), id: d.id }) as T).sort((a, b) => String((b as { date: string }).date).localeCompare(String((a as { date: string }).date))))).catch(() => { setErr("No se pudo cargar la información."); setRows([]); }); }, [s.id]);
  return { rows, err };
}
export function PaymentsTab({ s }: { s: Student }) {
  const { rows, err } = useSub<Payment>(s, "payments"); const [e2, setE2] = useState("");
  if (!rows) return <p>Cargando…</p>;
  return (<div className="space-y-3">{(err || e2) && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err || e2}</p>}
    <div className="card text-sm"><b className="text-brand">Total pagado: {formatMXN(sum(rows))}</b></div>
    <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Folio</th><th>Fecha</th><th>Periodo</th><th>Concepto</th><th>Monto</th><th>Método</th><th></th></tr></thead><tbody>
      {rows.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={7}>Aún no hay pagos registrados.</td></tr>}
      {rows.map(p => <tr key={p.id} className={`border-t ${p.status === "cancelado" ? "text-slate-400 line-through" : ""}`}><td className="p-3">{p.folio}</td><td>{formatDate(new Date(p.date + "T00:00:00"))}</td><td>{p.periodLabel}</td><td>{CONCEPT[p.concept]}</td><td>{formatMXN(p.amountCents)}</td><td>{METHOD[p.method]}</td>
        <td className="pr-3 text-right">{p.kind !== "ajuste_clase" && <button className="text-brand underline" onClick={() => downloadReceiptPdf(p).catch(() => setE2("No se pudo generar el recibo."))}>Recibo</button>}</td></tr>)}</tbody></table></div>
    <p className="text-xs text-slate-500">Estado de entrega al contador: {rows.some(p => p.status === "registrado") ? [...new Set(rows.filter(p => p.status === "registrado").map(p => HANDOFF[p.handoffStatus]))].join(", ") : "—"}</p></div>);
}
export function ExpensesTab({ s }: { s: Student }) {
  const { rows, err } = useSub<Expense>(s, "expenses"); if (!rows) return <p>Cargando…</p>;
  const month = groupTotals(rows, r => r.date.slice(0, 7)), week = groupTotals(rows, r => r.date.slice(0, 4) + " " + weekLabel(r.date));
  const list = (t: [string, number][], m: boolean) => t.length === 0 ? <p className="text-slate-500">—</p> : <ul>{t.map(([k, v]) => <li key={k} className="flex justify-between border-b py-1"><span>{m ? monthLabel(k + "-01") : k}</span><b>{formatMXN(v)}</b></li>)}</ul>;
  return (<div className="space-y-3">{err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
    <div className="card text-sm"><b className="text-brand">Total acumulado: {formatMXN(sum(rows))}</b></div>
    <div className="grid gap-3 md:grid-cols-2"><div className="card text-sm"><h3 className="mb-1 font-semibold text-brand">Por mes</h3>{list(month, true)}</div><div className="card text-sm"><h3 className="mb-1 font-semibold text-brand">Por semana</h3>{list(week, false)}</div></div>
    <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Fecha</th><th>Concepto</th><th>Cantidad</th><th>Ticket</th><th></th></tr></thead><tbody>
      {rows.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={5}>Aún no hay gastos registrados.</td></tr>}
      {rows.map(x => <tr key={x.id} className={`border-t ${x.status === "cancelado" ? "text-slate-400 line-through" : ""}`}><td className="p-3">{formatDate(new Date(x.date + "T00:00:00"))}</td><td>{ECONCEPT[x.concept]}</td><td>{formatMXN(x.amountCents)}</td><td>{x.ticketNumber ?? "—"}</td><td className="pr-3 text-right">{x.receiptPath && <button className="text-brand underline" onClick={() => openReceipt(x.receiptPath!)}>Comprobante</button>}</td></tr>)}</tbody></table></div></div>);
}
