import { FormEvent, useEffect, useRef, useState } from "react";
import { collectionGroup, collection, getDocs, limit, orderBy, query } from "firebase/firestore";
import { ref, uploadBytes } from "firebase/storage";
import { db, storage } from "../../lib/firebase";
import { formatDate, formatMXN, pesosToCents } from "../../lib/money";
import { cancelOperatingFn, errText, isDup, recordOperatingFn } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";
import { isoDate } from "../academic/data";
import { ECONCEPT, Expense, METHOD, downloadCsv, groupTotals } from "./financeData";
import { openReceipt } from "./ExpensesPage";

interface OE { id: string; date: string; concept: string; category: string; amountCents: number; method: keyof typeof METHOD; beneficiary: string; notes: string; receiptPath: string | null; studentId: string | null; studentExpenseId: string | null; responsibleName: string; status: "registrado" | "cancelado" }
const CATS = ["Impresiones", "Renta", "Material educativo", "Marketing", "Servicios", "Transporte", "Otros"];
const blank = () => ({ date: isoDate(new Date()), concept: "", category: CATS[0], amount: "", method: "efectivo", beneficiary: "", notes: "", link: "" });

export default function OperatingExpensesPage({ readonly = false }: { readonly?: boolean }) {
  const { user } = useAuth(); const [rows, setRows] = useState<OE[] | null>(null); const [open, setOpen] = useState<Expense[]>([]); const [f, setF] = useState(blank()); const [file, setFile] = useState<File | null>(null);
  const [month, setMonth] = useState(""); const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false); const rid = useRef<string>(crypto.randomUUID());
  const load = async () => {
    try {
      const [o, s] = await Promise.all([getDocs(query(collection(db, "operatingExpenses"), orderBy("date", "desc"), limit(500))), readonly ? null : getDocs(query(collectionGroup(db, "expenses"), orderBy("date", "desc"), limit(300)))]);
      setRows(o.docs.map(x => ({ ...x.data(), id: x.id }) as OE));
      if (s) setOpen(s.docs.map(x => ({ ...x.data(), id: x.id }) as Expense & { operatingExpenseId?: string }).filter(x => x.status === "registrado" && !(x as { operatingExpenseId?: string }).operatingExpenseId));
    } catch { setErr("No se pudieron cargar los gastos."); setRows([]); }
  };
  useEffect(() => { load(); }, []);
  const linked = open.find(x => `${x.studentId}/${x.id}` === f.link);

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(""); setOk(""); const amt = Number(f.amount);
    if (f.concept.trim().length < 3) return setErr("Escribe el concepto."); if (!(amt > 0)) return setErr("Escribe un monto mayor a cero."); if (f.beneficiary.trim().length < 2) return setErr("Escribe el beneficiario.");
    if (file && (file.size > 5 * 1024 * 1024 || !(file.type.startsWith("image/") || file.type === "application/pdf"))) return setErr("El comprobante debe ser imagen o PDF de máximo 5 MB.");
    setBusy(true);
    try {
      let receiptPath: string | undefined; if (file) { receiptPath = `operatingReceipts/${user!.uid}/${rid.current}-${file.name.replace(/[^\w.-]/g, "_")}`; await uploadBytes(ref(storage, receiptPath), file); }
      const body = { requestId: rid.current, date: f.date, concept: f.concept, category: f.category, amountCents: pesosToCents(amt), method: f.method, beneficiary: f.beneficiary, notes: f.notes, receiptPath, ...(linked ? { studentExpense: { studentId: linked.studentId, id: linked.id } } : {}) };
      try { await recordOperatingFn(body); } catch (x) { if (isDup(x) && window.confirm(`${errText(x)}\n\n¿Registrarlo de todos modos?`)) await recordOperatingFn({ ...body, confirmDuplicate: true }); else throw x; }
      setOk("Gasto operativo registrado."); setF(blank()); setFile(null); rid.current = crypto.randomUUID(); await load();
    } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  }
  async function cancel(x: OE) {
    const reason = window.prompt(`Motivo para cancelar este gasto (${formatMXN(x.amountCents)}):`); if (!reason) return;
    try { await cancelOperatingFn({ id: x.id, reason }); setOk("Gasto cancelado."); await load(); } catch (e) { setErr(errText(e)); }
  }
  const shown = (rows ?? []).filter(x => !month || x.date.startsWith(month)); const byCat = groupTotals(shown, x => x.category); const total = byCat.reduce((a, [, v]) => a + v, 0);
  return (
    <div className="space-y-4"><h1 className="text-2xl font-bold text-brand">Gastos operativos</h1>
      {!readonly && <form onSubmit={submit} className="card grid gap-3 md:grid-cols-3">
        <label className="text-xs text-slate-500">Fecha<input className="input mt-1" type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></label>
        <input className="input self-end" placeholder="Concepto" value={f.concept} onChange={e => setF({ ...f, concept: e.target.value })} />
        <select className="input self-end" value={f.category} onChange={e => setF({ ...f, category: e.target.value })}>{CATS.map(c => <option key={c}>{c}</option>)}</select>
        <input className="input" type="number" step="0.01" min="0" placeholder="Monto en pesos" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} />
        <select className="input" value={f.method} onChange={e => setF({ ...f, method: e.target.value })}>{Object.entries(METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input className="input" placeholder="Beneficiario" value={f.beneficiary} onChange={e => setF({ ...f, beneficiary: e.target.value })} />
        <select className="input md:col-span-3" value={f.link} onChange={e => { const x = open.find(o => `${o.studentId}/${o.id}` === e.target.value); setF({ ...f, link: e.target.value, ...(x && !f.amount ? { amount: String(x.amountCents / 100), concept: f.concept || `${ECONCEPT[x.concept]} de ${x.studentName}` } : {}) }); }}>
          <option value="">Gasto general (no vinculado a un gasto de alumno)</option>{open.map(x => <option key={x.studentId + x.id} value={`${x.studentId}/${x.id}`}>Reembolso: {formatDate(new Date(x.date + "T00:00:00"))} · {x.studentName} · {ECONCEPT[x.concept]} · {formatMXN(x.amountCents)}</option>)}</select>
        <input className="input md:col-span-2" placeholder="Observaciones (opcional)" value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} />
        <label className="text-xs text-slate-500">Comprobante (opcional)<input className="mt-1 block text-sm" type="file" accept="image/*,application/pdf" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
        <button className="btn-primary md:col-span-3" disabled={busy}>{busy ? "Guardando…" : "Registrar gasto operativo"}</button>
        <p className="text-xs text-slate-500 md:col-span-3">Si vinculas un gasto de alumno, queda marcado como ya incluido y no puede registrarse otra vez: el total institucional nunca cuenta dos veces el mismo gasto.</p></form>}
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}{ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      <div className="flex flex-wrap gap-3"><input className="input max-w-[11rem]" type="month" value={month} onChange={e => setMonth(e.target.value)} aria-label="Mes" />
        <button className="btn-gold" onClick={() => downloadCsv("gastos-operativos.csv", ["Fecha", "Concepto", "Categoría", "Monto MXN", "Método", "Beneficiario", "Responsable", "Vinculado a gasto de alumno", "Estado"], shown.map(x => [x.date, x.concept, x.category, (x.amountCents / 100).toFixed(2), METHOD[x.method], x.beneficiary, x.responsibleName, x.studentExpenseId ? "Sí" : "No", x.status]))}>Exportar CSV</button></div>
      <div className="card text-sm"><b className="text-brand">Total: {formatMXN(total)}</b><ul className="mt-1 grid gap-1 sm:grid-cols-2">{byCat.map(([k, v]) => <li key={k} className="flex justify-between border-b py-1"><span>{k}</span><b>{formatMXN(v)}</b></li>)}</ul></div>
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Fecha</th><th>Concepto</th><th>Categoría</th><th>Monto</th><th>Beneficiario</th><th>Responsable</th><th></th></tr></thead><tbody>
        {rows === null && <tr><td className="p-4" colSpan={7}>Cargando…</td></tr>}{rows && shown.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={7}>Aún no hay gastos operativos.</td></tr>}
        {shown.map(x => <tr key={x.id} className={`border-t ${x.status === "cancelado" ? "text-slate-400 line-through" : ""}`}><td className="p-3">{formatDate(new Date(x.date + "T00:00:00"))}</td><td>{x.concept}{x.studentExpenseId && <span className="ml-1 text-xs text-slate-500">(reembolso)</span>}</td><td>{x.category}</td><td>{formatMXN(x.amountCents)}</td><td>{x.beneficiary}</td><td>{x.responsibleName}</td>
          <td className="space-x-3 pr-3 text-right">{x.receiptPath && <button className="text-brand underline" onClick={() => openReceipt(x.receiptPath!)}>Comprobante</button>}{!readonly && x.status === "registrado" && <button className="text-red-700 underline" onClick={() => cancel(x)}>Cancelar</button>}</td></tr>)}</tbody></table></div></div>
  );
}
