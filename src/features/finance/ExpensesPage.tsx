import { FormEvent, useEffect, useRef, useState } from "react";
import { collectionGroup, getDocs, query, where } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { db, storage } from "../../lib/firebase";
import { formatMXN, pesosToCents, formatDate } from "../../lib/money";
import { cancelRecordFn, errText, isDup, recordExpenseFn } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";
import { Student, isoDate, list } from "../academic/data";
import { ECONCEPT, Expense, groupTotals, monthLabel, sum, weekLabel } from "./financeData";

const blank = () => ({ sid: "", date: isoDate(new Date()), concept: "impresiones", amount: "", ticket: "", notes: "" });
export const openReceipt = async (path: string) => { try { window.open(await getDownloadURL(ref(storage, path)), "_blank", "noopener"); } catch { alert("No se pudo abrir el comprobante."); } };

export default function ExpensesPage() {
  const { user } = useAuth(); const [rows, setRows] = useState<Expense[] | null>(null); const [students, setStudents] = useState<Student[]>([]);
  const [f, setF] = useState(blank()); const [file, setFile] = useState<File | null>(null); const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const [by, setBy] = useState<"alumno" | "semana" | "mes">("mes"); const requestId = useRef<string>(crypto.randomUUID());
  const load = async () => { try { setRows((await getDocs(query(collectionGroup(db, "expenses"), where("teacherId", "==", user!.uid)))).docs.map(d => ({ ...d.data(), id: d.id }) as Expense).sort((a, b) => b.date.localeCompare(a.date))); } catch { setErr("No se pudieron cargar los gastos."); setRows([]); } };
  useEffect(() => { load(); list<Student>("students", where("teacherId", "==", user!.uid)).then(s => setStudents(s.sort((a, b) => a.fullName.localeCompare(b.fullName)))).catch(() => setErr("No se pudieron cargar tus alumnos.")); }, []);

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(""); setOk(""); const amt = Number(f.amount);
    if (!f.sid) return setErr("Elige al alumno."); if (!(amt > 0)) return setErr("Escribe una cantidad mayor a cero.");
    if (file && (file.size > 5 * 1024 * 1024 || !(file.type.startsWith("image/") || file.type === "application/pdf"))) return setErr("El comprobante debe ser imagen o PDF de máximo 5 MB.");
    setBusy(true);
    try {
      let receiptPath: string | undefined;
      if (file) { receiptPath = `expenseReceipts/${user!.uid}/${requestId.current}-${file.name.replace(/[^\w.-]/g, "_")}`; await uploadBytes(ref(storage, receiptPath), file); }
      const body = { requestId: requestId.current, studentId: f.sid, date: f.date, concept: f.concept, amountCents: pesosToCents(amt), ticketNumber: f.ticket, notes: f.notes, receiptPath };
      try { await recordExpenseFn(body); }
      catch (x) { if (isDup(x) && window.confirm(`${(x as Error).message.replace(/^.*?:\s*/, "")}\n\n¿Registrarlo de todos modos?`)) await recordExpenseFn({ ...body, confirmDuplicate: true }); else throw x; }
      setOk("Gasto registrado."); setF({ ...blank(), sid: f.sid }); setFile(null); requestId.current = crypto.randomUUID(); await load();
    } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  }
  async function cancel(x: Expense) {
    const reason = window.prompt(`Motivo para cancelar este gasto (${formatMXN(x.amountCents)}):`); if (!reason) return;
    try { await cancelRecordFn({ kind: "expense", studentId: x.studentId, id: x.id, reason }); setOk("Gasto cancelado."); await load(); } catch (e) { setErr(errText(e)); }
  }
  const totals = rows ? groupTotals(rows, r => by === "alumno" ? r.studentName : by === "semana" ? r.date.slice(0, 4) + " " + weekLabel(r.date) : r.date.slice(0, 7)) : [];
  return (
    <div className="space-y-4"><h1 className="text-2xl font-bold text-brand">Gastos por alumno</h1>
      <form onSubmit={submit} className="card grid gap-3 md:grid-cols-3">
        <select className="input" value={f.sid} onChange={e => setF({ ...f, sid: e.target.value })}><option value="">Alumno…</option>{students.map(s => <option key={s.id} value={s.id}>{s.fullName}</option>)}</select>
        <label className="text-xs text-slate-500">Fecha<input className="input mt-1" type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></label>
        <select className="input" value={f.concept} onChange={e => setF({ ...f, concept: e.target.value })}>{Object.entries(ECONCEPT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input className="input" type="number" step="0.01" min="0" placeholder="Cantidad en pesos" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} />
        <input className="input" placeholder="Número de ticket (opcional)" value={f.ticket} onChange={e => setF({ ...f, ticket: e.target.value })} />
        <input className="input" placeholder="Observaciones (opcional)" value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} />
        <label className="text-xs text-slate-500 md:col-span-3">Comprobante (opcional, imagen o PDF)<input className="mt-1 block text-sm" type="file" accept="image/*,application/pdf" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
        <button className="btn-primary md:col-span-3" disabled={busy}>{busy ? "Guardando…" : "Registrar gasto"}</button>
        <p className="text-xs text-slate-500 md:col-span-3">Estos gastos son un control por alumno: no se descuentan solos de los ingresos.</p></form>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      <div className="card space-y-2 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-brand">Total acumulado: {formatMXN(rows ? sum(rows) : 0)}</b>
        <select className="input max-w-[10rem]" value={by} onChange={e => setBy(e.target.value as typeof by)}><option value="mes">Por mes</option><option value="semana">Por semana</option><option value="alumno">Por alumno</option></select></div>
        {totals.length === 0 ? <p className="text-slate-500">Sin gastos registrados.</p> : <ul className="grid gap-1 sm:grid-cols-2">{totals.map(([k, v]) => <li key={k} className="flex justify-between border-b py-1"><span>{by === "mes" ? monthLabel(k + "-01") : k}</span><b>{formatMXN(v)}</b></li>)}</ul>}</div>
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Fecha</th><th>Alumno</th><th>Concepto</th><th>Cantidad</th><th>Ticket</th><th></th></tr></thead><tbody>
        {rows === null && <tr><td className="p-4" colSpan={6}>Cargando…</td></tr>}{rows?.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={6}>Aún no hay gastos registrados.</td></tr>}
        {rows?.map(x => <tr key={x.studentId + x.id} className={`border-t ${x.status === "cancelado" ? "text-slate-400 line-through" : ""}`}><td className="p-3">{formatDate(new Date(x.date + "T00:00:00"))}</td><td>{x.studentName}</td><td>{ECONCEPT[x.concept]}</td><td>{formatMXN(x.amountCents)}</td><td>{x.ticketNumber ?? "—"}</td>
          <td className="space-x-3 pr-3 text-right">{x.receiptPath && <button className="text-brand underline" onClick={() => openReceipt(x.receiptPath!)}>Comprobante</button>}{x.status === "registrado" && <button className="text-red-700 underline" onClick={() => cancel(x)}>Cancelar</button>}</td></tr>)}</tbody></table></div></div>
  );
}
