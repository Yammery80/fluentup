import { useEffect, useState } from "react";
import { collection, getDocs, limit, orderBy, query } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatDate, formatMXN, pesosToCents } from "../../lib/money";
import { buildDistributionFn, cancelDistributionFn, deliverLineFn, DistLine, DistPreview, errText } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";
import { isoDate } from "../academic/data";
import { METHOD, downloadCsv } from "./financeData";

interface Dist extends DistPreview { id: string; folio: string; periodStart: string; periodEnd: string; status: "activa" | "cancelada"; rulesVersions: number[] }
const dt = (iso: string) => formatDate(new Date(iso + "T00:00:00"));
const part = (p: { classes: number; ruleCents: number; calculatedCents: number }) => p.classes ? `${p.classes} × ${formatMXN(p.ruleCents)} = ${formatMXN(p.calculatedCents)}` : "—";

function Lines({ lines, deliver }: { lines: DistLine[]; deliver?: (l: DistLine) => void }) {
  return (<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Concepto</th><th>Entre semana</th><th>Fin de semana</th><th>Asignado</th>{deliver && <><th>Entregado</th><th>Falta</th><th></th></>}</tr></thead><tbody>
    {lines.map(l => <tr key={l.key} className="border-t"><td className="p-3">{l.label}{l.beneficiary && <div className="text-xs text-slate-500">{l.beneficiary}</div>}</td><td>{part(l.S)}</td><td>{part(l.F)}</td><td className="font-semibold">{formatMXN(l.calculatedCents)}</td>
      {deliver && <><td>{l.key === "maestros" ? <span className="text-xs text-slate-500">vía Pago a maestros</span> : formatMXN(l.deliveredCents)}</td><td>{l.key === "maestros" ? "—" : formatMXN(l.calculatedCents - l.deliveredCents)}</td>
        <td className="pr-3 text-right">{l.key !== "maestros" && l.calculatedCents > l.deliveredCents && <button className="text-brand underline" onClick={() => deliver(l)}>Entregar</button>}</td></>}</tr>)}</tbody></table></div>);
}
const Base = ({ p }: { p: DistPreview }) => (<div className="grid gap-3 text-sm sm:grid-cols-4">
  <div className="card"><div className="text-slate-500">Entre semana</div><b>{p.base.S.classes} clases-alumno</b><div>{formatMXN(p.base.S.receivedCents)}</div></div>
  <div className="card"><div className="text-slate-500">Fin de semana</div><b>{p.base.F.classes} clases-alumno</b><div>{formatMXN(p.base.F.receivedCents)}</div></div>
  <div className="card"><div className="text-slate-500">Monto total recibido</div><b className="text-brand">{formatMXN(p.receivedCents)}</b></div>
  <div className="card"><div className="text-slate-500">Asignado · por asignar</div><b className="text-brand">{formatMXN(p.allocatedCents)}</b> · {formatMXN(p.unallocatedCents)}</div></div>);

export default function DistributionPage({ readonly = false }: { readonly?: boolean }) {
  const { user } = useAuth(); const now = new Date();
  const [start, setStart] = useState(isoDate(new Date(now.getFullYear(), now.getMonth(), 1))); const [end, setEnd] = useState(isoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)));
  const [pv, setPv] = useState<DistPreview | null>(null); const [rows, setRows] = useState<Dist[] | null>(null); const [openId, setOpenId] = useState("");
  const [dl, setDl] = useState<{ id: string; line: DistLine } | null>(null); const [f, setF] = useState({ amount: "", method: "efectivo", date: isoDate(new Date()), who: "" });
  const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const load = async () => { try { setRows((await getDocs(query(collection(db, "financialDistributions"), orderBy("createdAt", "desc"), limit(60)))).docs.map(x => ({ ...x.data(), id: x.id }) as Dist)); } catch { setErr("No se pudieron cargar las distribuciones."); setRows([]); } };
  useEffect(() => { load(); }, []);
  const run = async (fn: () => Promise<void>) => { setErr(""); setOk(""); setBusy(true); try { await fn(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); } };

  const calc = () => run(async () => setPv((await buildDistributionFn({ start, end })).data));
  const save = () => run(async () => { if (!window.confirm("Se guardará la distribución y sus pagos quedarán marcados para no repartirse otra vez. ¿Continuar?")) return; const r = await buildDistributionFn({ start, end, commit: true }); setOk(`Distribución ${r.data.folio} guardada.`); setPv(null); await load(); });
  const deliver = () => run(async () => { if (!dl) return; await deliverLineFn({ id: dl.id, key: dl.line.key, amountCents: pesosToCents(Number(f.amount)), method: f.method, date: f.date, receiverName: f.who }); setOk("Entrega registrada."); setDl(null); await load(); });
  const cancel = (x: Dist) => { const reason = window.prompt(`Motivo para cancelar ${x.folio}:`); if (reason) run(async () => { await cancelDistributionFn({ id: x.id, reason }); setOk("Distribución cancelada; sus pagos quedan libres."); await load(); }); };

  return (
    <div className="space-y-4">
      {!readonly && <div className="card space-y-3"><h2 className="font-semibold text-brand">Calcular distribución del periodo</h2>
        <p className="text-sm text-slate-600">Reparte, según las reglas vigentes, los pagos de alumnos <b>cuyo dinero ya confirmó el contador</b>. Cada pago se reparte una sola vez.</p>
        <div className="flex flex-wrap items-end gap-3"><label className="text-xs text-slate-500">Del<input className="input mt-1" type="date" value={start} onChange={e => { setStart(e.target.value); setPv(null); }} /></label>
          <label className="text-xs text-slate-500">Al<input className="input mt-1" type="date" value={end} onChange={e => { setEnd(e.target.value); setPv(null); }} /></label><button className="btn-primary" onClick={calc} disabled={busy}>Calcular</button></div>
        {pv && <div className="space-y-3 border-t pt-3"><Base p={pv} /><Lines lines={pv.lines} /><p className="text-xs text-slate-500">{pv.count} pagos · reglas versión {pv.versions.join(", ")}. «Por asignar» son abonos parciales cuyas clases aún no se completan.</p>
          <button className="btn-gold" onClick={save} disabled={busy || pv.count === 0}>Guardar distribución</button></div>}</div>}
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}{ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Folio</th><th>Periodo</th><th>Recibido</th><th>Asignado</th><th>Entregado</th><th>Estado</th><th></th></tr></thead><tbody>
        {rows === null && <tr><td className="p-4" colSpan={7}>Cargando…</td></tr>}{rows?.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={7}>Aún no hay distribuciones guardadas.</td></tr>}
        {rows?.map(x => <><tr key={x.id} className={`border-t ${x.status === "cancelada" ? "text-slate-400 line-through" : ""}`}><td className="p-3">{x.folio}</td><td>{dt(x.periodStart)} – {dt(x.periodEnd)}</td><td>{formatMXN(x.receivedCents)}</td><td>{formatMXN(x.allocatedCents)}</td><td>{formatMXN(x.lines.filter(l => l.key !== "maestros").reduce((a, l) => a + l.deliveredCents, 0))}</td><td>{x.status}</td>
          <td className="space-x-3 pr-3 text-right"><button className="text-brand underline" onClick={() => setOpenId(openId === x.id ? "" : x.id)}>{openId === x.id ? "Cerrar" : "Ver"}</button>
            <button className="text-brand underline" onClick={() => downloadCsv(`distribucion-${x.folio}.csv`, ["Concepto", "Beneficiario", "Asignado entre semana MXN", "Asignado fin de semana MXN", "Asignado total MXN", "Entregado MXN"], x.lines.map(l => [l.label, l.beneficiary, (l.S.calculatedCents / 100).toFixed(2), (l.F.calculatedCents / 100).toFixed(2), (l.calculatedCents / 100).toFixed(2), (l.deliveredCents / 100).toFixed(2)]))}>CSV</button>
            {!readonly && x.status === "activa" && !x.lines.some(l => l.deliveredCents > 0) && <button className="text-red-700 underline" onClick={() => cancel(x)}>Cancelar</button>}</td></tr>
          {openId === x.id && <tr key={x.id + "d"} className="bg-mist"><td colSpan={7} className="p-3"><div className="space-y-3"><Base p={x} /><Lines lines={x.lines} deliver={!readonly && x.status === "activa" ? l => { setDl({ id: x.id, line: l }); setF({ ...f, amount: String((l.calculatedCents - l.deliveredCents) / 100), who: l.beneficiary }); } : undefined} />
            <p className="text-xs text-slate-500">Reglas versión {x.rulesVersions.join(", ")} · el pago a maestros se registra en «Pago a maestros».</p>
            {dl?.id === x.id && <div className="grid gap-2 md:grid-cols-5"><p className="text-sm font-semibold md:col-span-5">Entrega de «{dl.line.label}» (falta {formatMXN(dl.line.calculatedCents - dl.line.deliveredCents)})</p>
              <input className="input" type="number" step="0.01" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /><select className="input" value={f.method} onChange={e => setF({ ...f, method: e.target.value })}>{Object.entries(METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              <input className="input" type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /><input className="input" placeholder="Quién recibe (firma)" value={f.who} onChange={e => setF({ ...f, who: e.target.value })} />
              <div className="flex gap-2"><button className="btn-primary" onClick={deliver} disabled={busy}>Registrar</button><button className="btn" onClick={() => setDl(null)}>Cancelar</button></div></div>}</div></td></tr>}</>)}</tbody></table></div>
      <span className="hidden">{user?.uid}</span></div>
  );
}
