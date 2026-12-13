import { useEffect, useState } from "react";
import { collection, collectionGroup, getDocs, limit, orderBy, query } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatDate, formatMXN, pesosToCents } from "../../lib/money";
import { authorizeTeacherPayFn, cancelTeacherPayFn, createTeacherPayFn, errText, isDup, payTeacherPayFn, previewTeacherPayFn, TPreview } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";
import { isoDate } from "../academic/data";
import { Handoff, METHOD, Payment, downloadCsv } from "./financeData";

interface TP { id: string; folio: string; teacherId: string; teacherName: string; periodStart: string; periodEnd: string; weekdayClasses: number; weekendClasses: number; weekdayCents: number; weekendCents: number;
  calculatedCents: number; adjustmentCents: number; adjustmentReason: string; totalCents: number; status: "pendiente" | "autorizado" | "pagado" | "cancelado"; authorizedByName?: string;
  method?: string; paidDate?: string; ackName?: string; transferRef?: string | null; createdAt?: { toMillis(): number } }
const ST = { pendiente: "Pendiente de autorización", autorizado: "Autorizado · falta pagar", pagado: "Pagado", cancelado: "Cancelado" };
const d = (iso: string) => formatDate(new Date(iso + "T00:00:00"));

export default function TeacherPaymentsPage() {
  const { role } = useAuth(); const canCreate = role === "contador" || role === "admin", canAuth = role === "directora" || role === "admin";
  const now = new Date(); const [teachers, setTeachers] = useState<{ id: string; name: string }[]>([]); const [rows, setRows] = useState<TP[] | null>(null); const [unpaid, setUnpaid] = useState<Map<string, { name: string; classes: number; cents: number }>>(new Map());
  const [tid, setTid] = useState(""); const [start, setStart] = useState(isoDate(new Date(now.getFullYear(), now.getMonth(), 1))); const [end, setEnd] = useState(isoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)));
  const [pv, setPv] = useState<TPreview | null>(null); const [adj, setAdj] = useState(""); const [adjR, setAdjR] = useState(""); const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const [payId, setPayId] = useState(""); const [pf, setPf] = useState({ method: "efectivo", date: isoDate(new Date()), ref: "", ack: "", note: "" });

  const load = async () => {
    try {
      const [t, h, p] = await Promise.all([getDocs(query(collection(db, "teacherPayments"), orderBy("createdAt", "desc"), limit(200))), getDocs(query(collection(db, "cashHandoffs"), orderBy("createdAt", "desc"), limit(300))), getDocs(query(collectionGroup(db, "payments"), orderBy("date", "desc"), limit(1000)))]);
      setRows(t.docs.map(x => ({ ...x.data(), id: x.id }) as TP));
      setTeachers([...new Map(h.docs.map(x => x.data() as Handoff).map(x => [x.teacherId, x.teacherName] as const))].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)));
      const m = new Map<string, { name: string; classes: number; cents: number }>();
      p.docs.map(x => x.data() as Payment).filter(x => x.status === "registrado" && x.handoffStatus === "confirmado" && !x.teacherPaymentId).forEach(x => { const r = m.get(x.teacherId) ?? { name: x.teacherName, classes: 0, cents: 0 }; r.classes += x.classesCovered ?? 0; r.cents += x.teacherShareCents ?? 0; m.set(x.teacherId, r); });
      setUnpaid(m);
    } catch { setErr("No se pudo cargar la información."); setRows([]); }
  };
  useEffect(() => { load(); }, []);
  const run = async (fn: () => Promise<void>) => { setErr(""); setOk(""); setBusy(true); try { await fn(); await load(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); } };

  const calc = () => run(async () => { if (!tid) throw new Error("Elige al maestro."); setPv((await previewTeacherPayFn({ teacherId: tid, start, end })).data); });
  const register = () => run(async () => {
    const body = { teacherId: tid, start, end, adjustmentCents: pesosToCents(Number(adj || 0)), adjustmentReason: adjR };
    try { const r = await createTeacherPayFn(body); setOk(`Liquidación ${r.data.folio} registrada por ${formatMXN(r.data.totalCents)}. Falta que la directora la autorice.`); }
    catch (e) { if (!isDup(e)) throw e; const why = window.prompt(`${errText(e)}\n\nEscribe el motivo para autorizarlo:`); if (!why) return; const r = await createTeacherPayFn({ ...body, duplicateReason: why }); setOk(`Liquidación ${r.data.folio} registrada con autorización explícita.`); }
    setPv(null); setAdj(""); setAdjR("");
  });
  const authorize = (x: TP) => { if (window.confirm(`¿Autorizar el pago ${x.folio} de ${formatMXN(x.totalCents)} a ${x.teacherName}?`)) run(async () => { await authorizeTeacherPayFn({ id: x.id }); setOk("Pago autorizado."); }); };
  const cancel = (x: TP) => { const reason = window.prompt(`Motivo para cancelar ${x.folio}:`); if (reason) run(async () => { await cancelTeacherPayFn({ id: x.id, reason }); setOk("Pago cancelado; sus clases quedan libres para liquidarse de nuevo."); }); };
  const pay = (x: TP) => run(async () => { await payTeacherPayFn({ id: x.id, method: pf.method, date: pf.date, transferRef: pf.ref, ackName: pf.ack, note: pf.note }); setOk(`Pago ${x.folio} registrado.`); setPayId(""); });
  const totalUnpaid = [...unpaid.values()].reduce((a, x) => a + x.cents, 0);

  return (
    <div className="space-y-4"><h1 className="text-2xl font-bold text-brand">Pago a maestros</h1>
      <p className="text-sm text-slate-600">Al maestro le corresponden <b>$25 por cada alumno en cada clase</b> (línea «Maestros» de la distribución), calculados sobre pagos cuyo dinero ya confirmó el contador. Cada pago se incluye en una sola liquidación.</p>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}{ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      <div className="card text-sm"><b className="text-brand">Por liquidar: {formatMXN(totalUnpaid)}</b>
        <ul className="mt-1 grid gap-1 sm:grid-cols-2">{[...unpaid].map(([id, x]) => <li key={id} className="flex justify-between border-b py-1"><span>{x.name} · {x.classes} clases-alumno</span><b>{formatMXN(x.cents)}</b></li>)}{unpaid.size === 0 && <li className="text-slate-500">No hay clases confirmadas por liquidar.</li>}</ul></div>
      {canCreate && <div className="card space-y-3"><h2 className="font-semibold text-brand">Calcular y registrar liquidación</h2>
        <div className="grid gap-3 md:grid-cols-4"><select className="input" value={tid} onChange={e => { setTid(e.target.value); setPv(null); }}><option value="">Maestro…</option>{teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          <label className="text-xs text-slate-500">Del<input className="input mt-1" type="date" value={start} onChange={e => { setStart(e.target.value); setPv(null); }} /></label>
          <label className="text-xs text-slate-500">Al<input className="input mt-1" type="date" value={end} onChange={e => { setEnd(e.target.value); setPv(null); }} /></label>
          <button className="btn-primary self-end" onClick={calc} disabled={busy}>Calcular</button></div>
        {pv && <div className="space-y-2 border-t pt-3 text-sm">
          <p>Entre semana: <b>{pv.weekdayClasses}</b> clases-alumno × {formatMXN(pv.rate.S)} = <b>{formatMXN(pv.weekdayCents)}</b></p>
          <p>Fin de semana: <b>{pv.weekendClasses}</b> clases-alumno × {formatMXN(pv.rate.F)} = <b>{formatMXN(pv.weekendCents)}</b></p>
          <p>Pago calculado: <b>{formatMXN(pv.calculatedCents)}</b> ({pv.count} pagos de alumnos)</p>
          {pv.existing.length > 0 && <p className="rounded bg-amber-50 p-2 text-amber-800">Ya existe pago para este periodo: {pv.existing.map(e => `${e.folio} (${ST[e.status as keyof typeof ST]})`).join(", ")}. Registrar otro requiere autorización explícita.</p>}
          <div className="grid gap-2 md:grid-cols-3"><input className="input" type="number" step="0.01" placeholder="Ajuste en pesos (+ o −), opcional" value={adj} onChange={e => setAdj(e.target.value)} /><input className="input md:col-span-2" placeholder="Motivo del ajuste (obligatorio si hay ajuste)" value={adjR} onChange={e => setAdjR(e.target.value)} /></div>
          <p>Total a pagar: <b className="text-brand">{formatMXN(pv.calculatedCents + pesosToCents(Number(adj || 0)))}</b></p>
          <button className="btn-primary" onClick={register} disabled={busy}>Registrar liquidación</button></div>}</div>}
      <div className="flex justify-end"><button className="btn-gold" onClick={() => downloadCsv("pago-maestros.csv", ["Folio", "Maestro", "Del", "Al", "Clases entre semana", "Clases fin de semana", "Calculado MXN", "Ajuste MXN", "Total MXN", "Estado", "Autorizó", "Método", "Fecha de pago", "Recibió"], (rows ?? []).map(x => [x.folio, x.teacherName, x.periodStart, x.periodEnd, x.weekdayClasses, x.weekendClasses, (x.calculatedCents / 100).toFixed(2), (x.adjustmentCents / 100).toFixed(2), (x.totalCents / 100).toFixed(2), ST[x.status], x.authorizedByName ?? "", x.method ?? "", x.paidDate ?? "", x.ackName ?? ""]))}>Exportar CSV</button></div>
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Folio</th><th>Maestro</th><th>Periodo</th><th>Entre sem.</th><th>Fin de sem.</th><th>Ajuste</th><th>Total</th><th>Estado</th><th></th></tr></thead><tbody>
        {rows === null && <tr><td className="p-4" colSpan={9}>Cargando…</td></tr>}{rows?.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={9}>Aún no hay liquidaciones.</td></tr>}
        {rows?.map(x => <><tr key={x.id} className={`border-t ${x.status === "cancelado" ? "text-slate-400 line-through" : ""}`}><td className="p-3">{x.folio}</td><td>{x.teacherName}</td><td>{d(x.periodStart)} – {d(x.periodEnd)}</td><td>{x.weekdayClasses}</td><td>{x.weekendClasses}</td><td>{x.adjustmentCents ? formatMXN(x.adjustmentCents) : "—"}</td><td>{formatMXN(x.totalCents)}</td>
          <td>{ST[x.status]}{x.status === "pagado" && <div className="text-xs text-slate-500">{METHOD[x.method as keyof typeof METHOD]} · {x.paidDate && d(x.paidDate)} · recibió {x.ackName} · autorizó {x.authorizedByName}</div>}</td>
          <td className="space-x-3 whitespace-nowrap pr-3 text-right">{x.status === "pendiente" && canAuth && <button className="text-brand underline" onClick={() => authorize(x)}>Autorizar</button>}{x.status === "autorizado" && canCreate && <button className="text-brand underline" onClick={() => setPayId(payId === x.id ? "" : x.id)}>Registrar pago</button>}{(x.status === "pendiente" || x.status === "autorizado") && (canCreate || canAuth) && <button className="text-red-700 underline" onClick={() => cancel(x)}>Cancelar</button>}</td></tr>
          {payId === x.id && <tr key={x.id + "p"} className="bg-mist"><td className="p-3" colSpan={9}><div className="grid gap-2 md:grid-cols-5"><select className="input" value={pf.method} onChange={e => setPf({ ...pf, method: e.target.value })}>{Object.entries(METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <input className="input" type="date" value={pf.date} onChange={e => setPf({ ...pf, date: e.target.value })} />{pf.method === "transferencia" ? <input className="input" placeholder="Referencia" value={pf.ref} onChange={e => setPf({ ...pf, ref: e.target.value })} /> : <span />}
            <input className="input" placeholder="Quién recibe (acuse)" value={pf.ack} onChange={e => setPf({ ...pf, ack: e.target.value })} /><button className="btn-primary" onClick={() => pay(x)} disabled={busy}>Confirmar pago de {formatMXN(x.totalCents)}</button></div></td></tr>}</>)}</tbody></table></div></div>
  );
}
