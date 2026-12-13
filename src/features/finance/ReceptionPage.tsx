import { Fragment, useEffect, useState } from "react";
import { collection, collectionGroup, getDocs, limit, orderBy, query } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatDate, formatMXN, pesosToCents } from "../../lib/money";
import { cancelHandoffFn, confirmHandoffFn, errText } from "../../lib/api";
import { Handoff, HSTATUS, Payment, downloadCsv, flow } from "./financeData";

export default function ReceptionPage({ readonly = false }: { readonly?: boolean }) {
  const [hs, setHs] = useState<Handoff[] | null>(null); const [pays, setPays] = useState<Payment[]>([]); const [filter, setFilter] = useState("abiertas");
  const [openId, setOpenId] = useState(""); const [rc, setRc] = useState({ cash: "", transfer: "", note: "" }); const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const [h, p] = await Promise.all([getDocs(query(collection(db, "cashHandoffs"), orderBy("createdAt", "desc"), limit(300))), getDocs(query(collectionGroup(db, "payments"), orderBy("date", "desc"), limit(1000)))]);
      setHs(h.docs.map(d => ({ ...d.data(), id: d.id }) as Handoff)); setPays(p.docs.map(d => ({ ...d.data(), id: d.id }) as Payment));
    } catch { setErr("No se pudo cargar la información."); setHs([]); }
  };
  useEffect(() => { load(); }, []);
  const f = flow(pays);
  const shown = (hs ?? []).filter(h => filter === "todas" || (filter === "abiertas" ? h.status === "entregado" || h.status === "diferencia" : h.status === filter));
  const open = (h: Handoff) => { setOpenId(openId === h.id ? "" : h.id); setRc({ cash: String(h.cashCents / 100), transfer: String(h.transferCents / 100), note: "" }); setErr(""); setOk(""); };

  async function confirm(h: Handoff) {
    setErr(""); setOk(""); setBusy(true);
    try { const r = await confirmHandoffFn({ handoffId: h.id, receivedCashCents: pesosToCents(Number(rc.cash || 0)), receivedTransferCents: pesosToCents(Number(rc.transfer || 0)), note: rc.note });
      setOk(r.data.status === "confirmado" ? `Entrega ${h.folio} confirmada.` : `Entrega ${h.folio} marcada con diferencia de ${formatMXN(r.data.differenceCents)}.`); setOpenId(""); await load(); }
    catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  async function cancel(h: Handoff) {
    const reason = window.prompt(`Motivo para cancelar la entrega ${h.folio}:`); if (!reason) return;
    try { await cancelHandoffFn({ handoffId: h.id, reason }); setOk("Entrega cancelada."); await load(); } catch (e) { setErr(errText(e)); }
  }
  const card = (l: string, v: number) => <div className="card"><div className="text-sm text-slate-500">{l}</div><div className="text-xl font-bold text-brand">{formatMXN(v)}</div></div>;
  return (
    <div className="space-y-4"><h1 className="text-2xl font-bold text-brand">{readonly ? "Entregas de dinero" : "Recepción de dinero"}</h1>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{card("Cobranza", f.cobranza)}{card("En manos de maestros", f.pendiente)}{card("Por confirmar", f.porConfirmar)}{card("Confirmado", f.confirmado)}{card("Con diferencia", f.diferencia)}</div>
      <p className="text-xs text-slate-500">Cobranza = lo cobrado a los alumnos. Los demás montos son partes de ese mismo dinero (nunca se suman dos veces).</p>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}{ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      <div className="flex gap-3"><select className="input max-w-[12rem]" value={filter} onChange={e => setFilter(e.target.value)}><option value="abiertas">Por confirmar</option><option value="todas">Todas</option><option value="confirmado">Confirmadas</option><option value="diferencia">Con diferencia</option><option value="cancelado">Canceladas</option></select>
        <button className="btn-gold" onClick={() => downloadCsv("recepcion-dinero.csv", ["Entrega", "Fecha", "Maestro", "Clases entre semana", "Monto entre semana", "Clases fin de semana", "Monto fin de semana", "Total", "Efectivo", "Transferencia", "Estado"], shown.map(h => [h.folio, h.date, h.teacherName, h.weekdayClasses, (h.weekdayCents / 100).toFixed(2), h.weekendClasses, (h.weekendCents / 100).toFixed(2), (h.totalCents / 100).toFixed(2), (h.cashCents / 100).toFixed(2), (h.transferCents / 100).toFixed(2), HSTATUS[h.status]]))}>Exportar CSV</button></div>
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Maestro</th><th>Entrega</th><th>Fecha</th><th>Clases (total)</th><th>Entre semana</th><th>Fin de semana</th><th>Total</th><th>Efectivo</th><th>Transf.</th><th>Estado</th><th></th></tr></thead><tbody>
        {hs === null && <tr><td className="p-4" colSpan={11}>Cargando…</td></tr>}{hs && shown.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={11}>No hay entregas en esta vista.</td></tr>}
        {shown.map(h => <Fragment key={h.id}><tr className="border-t"><td className="p-3">{h.teacherName}</td><td>{h.folio}</td><td>{formatDate(new Date(h.date + "T00:00:00"))}</td><td>{h.weekdayClasses + h.weekendClasses}</td><td>{h.weekdayClasses} · {formatMXN(h.weekdayCents)}</td><td>{h.weekendClasses} · {formatMXN(h.weekendCents)}</td><td>{formatMXN(h.totalCents)}</td><td>{formatMXN(h.cashCents)}</td><td>{formatMXN(h.transferCents)}</td><td>{HSTATUS[h.status]}</td><td className="pr-3 text-right"><button className="text-brand underline" onClick={() => open(h)}>{openId === h.id ? "Cerrar" : "Ver"}</button></td></tr>
          {openId === h.id && <tr className="bg-mist"><td className="p-3" colSpan={11}><div className="space-y-2 text-sm"><div>{h.payments.map(p => <span key={p.id} className="mr-3 inline-block">{p.folio}: {formatMXN(p.amountCents)} ({p.classes} cl.)</span>)}</div>
            {h.note && <p><b>Nota del maestro:</b> {h.note}</p>}{h.confirmNote && <p><b>Nota del contador:</b> {h.confirmNote}</p>}
            {!readonly && (h.status === "entregado" || h.status === "diferencia") && <div className="grid gap-2 md:grid-cols-4"><label className="text-xs text-slate-500">Efectivo recibido ($)<input className="input mt-1" type="number" step="0.01" value={rc.cash} onChange={e => setRc({ ...rc, cash: e.target.value })} /></label>
              <label className="text-xs text-slate-500">Transferencia recibida ($)<input className="input mt-1" type="number" step="0.01" value={rc.transfer} onChange={e => setRc({ ...rc, transfer: e.target.value })} /></label>
              <label className="text-xs text-slate-500 md:col-span-2">Nota (obligatoria si hay diferencia)<input className="input mt-1" value={rc.note} onChange={e => setRc({ ...rc, note: e.target.value })} /></label>
              <p className="md:col-span-4">Esperado: <b>{formatMXN(h.totalCents)}</b> · Recibido: <b>{formatMXN(pesosToCents(Number(rc.cash || 0)) + pesosToCents(Number(rc.transfer || 0)))}</b></p>
              <div className="flex gap-2 md:col-span-4"><button className="btn-primary" onClick={() => confirm(h)} disabled={busy}>Confirmar recepción</button>{h.status === "entregado" && <button className="btn" onClick={() => cancel(h)}>Cancelar entrega</button>}</div></div>}</div></td></tr>}</Fragment>)}</tbody></table></div></div>
  );
}
