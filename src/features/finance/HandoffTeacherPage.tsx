import { useEffect, useState } from "react";
import { collection, collectionGroup, getDocs, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatDate, formatMXN } from "../../lib/money";
import { cancelHandoffFn, createHandoffFn, errText } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";
import { isoDate } from "../academic/data";
import { Handoff, HSTATUS, Payment, flow, sum } from "./financeData";

const key = (p: Payment) => `${p.studentId}/${p.id}`;
export default function HandoffTeacherPage() {
  const { user } = useAuth();
  const [pays, setPays] = useState<Payment[] | null>(null); const [hs, setHs] = useState<Handoff[]>([]); const [sel, setSel] = useState<Set<string>>(new Set());
  const [note, setNote] = useState(""); const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const [p, h] = await Promise.all([getDocs(query(collectionGroup(db, "payments"), where("teacherId", "==", user!.uid))), getDocs(query(collection(db, "cashHandoffs"), where("teacherId", "==", user!.uid)))]);
      setPays(p.docs.map(d => ({ ...d.data(), id: d.id }) as Payment)); setSel(new Set());
      setHs(h.docs.map(d => ({ ...d.data(), id: d.id }) as Handoff).sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0)));
    } catch { setErr("No se pudo cargar la información."); setPays([]); }
  };
  useEffect(() => { load(); }, []);
  const pending = (pays ?? []).filter(p => p.status === "registrado" && p.handoffStatus === "pendiente").sort((a, b) => a.date.localeCompare(b.date));
  const chosen = pending.filter(p => sel.has(key(p))); const f = flow(pays ?? []);
  const toggle = (p: Payment) => { const n = new Set(sel); n.has(key(p)) ? n.delete(key(p)) : n.add(key(p)); setSel(n); };

  async function deliver() {
    setErr(""); setOk(""); if (!chosen.length) return setErr("Elige al menos un pago.");
    const cash = sum(chosen.filter(p => p.method === "efectivo")), tr = sum(chosen.filter(p => p.method === "transferencia"));
    if (!window.confirm(`Vas a entregar ${chosen.length} pago(s) por ${formatMXN(sum(chosen))}\n(efectivo ${formatMXN(cash)} · transferencia ${formatMXN(tr)}).\n\n¿Confirmas?`)) return;
    setBusy(true);
    try { const r = await createHandoffFn({ date: isoDate(new Date()), note, payments: chosen.map(p => ({ studentId: p.studentId, id: p.id })) }); setOk(`Entrega ${r.data.folio} registrada por ${formatMXN(r.data.totalCents)}. El contador debe confirmarla.`); setNote(""); await load(); }
    catch (e) { setErr(errText(e)); await load(); } finally { setBusy(false); }
  }
  async function cancel(h: Handoff) {
    const reason = window.prompt(`Motivo para cancelar la entrega ${h.folio}:`); if (!reason) return;
    try { await cancelHandoffFn({ handoffId: h.id, reason }); setOk("Entrega cancelada. Sus pagos vuelven a estar pendientes."); await load(); } catch (e) { setErr(errText(e)); }
  }
  return (
    <div className="space-y-4"><h1 className="text-2xl font-bold text-brand">Entrega de dinero</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card"><div className="text-sm text-slate-500">Cobranza registrada</div><div className="text-2xl font-bold text-brand">{formatMXN(f.cobranza)}</div></div>
        <div className="card"><div className="text-sm text-slate-500">Ya entregado al contador</div><div className="text-2xl font-bold text-brand">{formatMXN(f.porConfirmar + f.confirmado + f.diferencia)}</div></div>
        <div className="card"><div className="text-sm text-slate-500">Pendiente de entregar</div><div className="text-2xl font-bold text-brand">{formatMXN(f.pendiente)}</div></div></div>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      <div className="card space-y-3"><div className="flex items-center justify-between"><h2 className="font-semibold text-brand">Pagos por entregar</h2>
        <button className="text-sm text-brand underline" onClick={() => setSel(sel.size === pending.length ? new Set() : new Set(pending.map(key)))}>{sel.size === pending.length && pending.length ? "Quitar todos" : "Seleccionar todos"}</button></div>
        {pays === null ? <p>Cargando…</p> : pending.length === 0 ? <p className="text-sm text-slate-500">No tienes pagos pendientes de entregar.</p> :
          <div className="overflow-x-auto"><table className="w-full text-left text-sm"><tbody>{pending.map(p => <tr key={key(p)} className="border-t"><td className="p-2"><input type="checkbox" checked={sel.has(key(p))} onChange={() => toggle(p)} aria-label={`Incluir ${p.folio}`} /></td><td>{p.folio}</td><td>{formatDate(new Date(p.date + "T00:00:00"))}</td><td>{p.studentName}</td><td>{formatMXN(p.amountCents)}</td><td>{p.method === "efectivo" ? "Efectivo" : "Transferencia"}</td></tr>)}</tbody></table></div>}
        {chosen.length > 0 && <div className="space-y-2 border-t pt-3 text-sm"><p><b>{chosen.length}</b> pago(s) · total <b>{formatMXN(sum(chosen))}</b> · efectivo {formatMXN(sum(chosen.filter(p => p.method === "efectivo")))} · transferencia {formatMXN(sum(chosen.filter(p => p.method === "transferencia")))}</p>
          <input className="input" placeholder="Nota (opcional)" value={note} onChange={e => setNote(e.target.value)} /><button className="btn-primary" onClick={deliver} disabled={busy}>{busy ? "Entregando…" : "Entregar al contador"}</button></div>}</div>
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Entrega</th><th>Fecha</th><th>Pagos</th><th>Total</th><th>Estado</th><th></th></tr></thead><tbody>
        {hs.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={6}>Aún no has hecho entregas.</td></tr>}
        {hs.map(h => <tr key={h.id} className="border-t"><td className="p-3">{h.folio}</td><td>{formatDate(new Date(h.date + "T00:00:00"))}</td><td>{h.count}</td><td>{formatMXN(h.totalCents)}</td>
          <td>{HSTATUS[h.status]}{h.status === "diferencia" && <div className="text-xs text-amber-700">Diferencia {formatMXN(h.differenceCents ?? 0)}: {h.confirmNote}</div>}</td>
          <td className="pr-3 text-right">{h.status === "entregado" && <button className="text-red-700 underline" onClick={() => cancel(h)}>Cancelar</button>}</td></tr>)}</tbody></table></div></div>
  );
}
