import { useEffect, useRef, useState } from "react";
import { collection, doc, getDoc, getDocs, limit, orderBy, query } from "firebase/firestore";
import { Freq, FREQ, cutoffPeriod } from "../../lib/calc";
import { db } from "../../lib/firebase";
import { formatDate, formatMXN, pesosToCents } from "../../lib/money";
import { closingStatusFn, errText, movementFn, saveClosingFn } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";
import { isoDate } from "../academic/data";
import { CSTATUS, Closing, closingRows } from "./financeData";
import { closingCsv, closingPdf } from "./closingPdf";

interface Mov { id: string; kind: "ingreso" | "egreso" | "ajuste"; account: "efectivo" | "banco"; date: string; concept: string; reason: string; amountCents: number }
const TYPES = ["diario", "semanal", "mensual", "anual"] as const;
const dt = (iso: string) => formatDate(new Date(iso + "T00:00:00"));
function periodFor(type: typeof TYPES[number], ref: string): [string, string] {
  const r = new Date(ref + "T00:00:00"), y = r.getFullYear(), m = r.getMonth();
  if (type === "diario") return [ref, ref];
  if (type === "semanal") { const a = new Date(r); a.setDate(r.getDate() - ((r.getDay() + 6) % 7)); const b = new Date(a); b.setDate(a.getDate() + 6); return [isoDate(a), isoDate(b)]; }
  if (type === "mensual") return [isoDate(new Date(y, m, 1)), isoDate(new Date(y, m + 1, 0))];
  return [isoDate(new Date(y, 0, 1)), isoDate(new Date(y, 11, 31))];
}
const mk = () => ({ kind: "egreso", account: "efectivo", date: isoDate(new Date()), concept: "", reason: "", amount: "" });

export default function CashClosingsPage() {
  const { role } = useAuth(); const work = role === "contador" || role === "admin", review = role === "directora" || role === "admin";
  const [rows, setRows] = useState<Closing[] | null>(null); const [movs, setMovs] = useState<Mov[]>([]); const [sel, setSel] = useState(""); const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const [type, setType] = useState<typeof TYPES[number]>("mensual"); const [ref, setRef] = useState(isoDate(new Date())); const [ini, setIni] = useState({ cash: "0", bank: "0" }); const [edit, setEdit] = useState({ cash: "0", bank: "0", notes: "" });
  const [m, setM] = useState(mk()); const rid = useRef<string>(crypto.randomUUID());
  const [start, end] = periodFor(type, ref);
  // Periodo de corte definido por el administrador (Configuración → Corte y saldo inicial).
  const [cut, setCut] = useState<{ cutoffDate?: string; closingFrequency?: Freq }>({});
  useEffect(() => { getDoc(doc(db, "academySettings", "main")).then(d => setCut(d.data() ?? {})).catch(() => {}); }, []);
  const per = cutoffPeriod(cut.cutoffDate ?? "", cut.closingFrequency ?? "mensual", isoDate(new Date()));
  const load = async () => {
    try { const [c, mv] = await Promise.all([getDocs(query(collection(db, "cashClosings"), orderBy("createdAt", "desc"), limit(100))), getDocs(query(collection(db, "cashMovements"), orderBy("date", "desc"), limit(100)))]);
      setRows(c.docs.map(x => ({ ...x.data(), id: x.id }) as Closing)); setMovs(mv.docs.map(x => ({ ...x.data(), id: x.id }) as Mov)); }
    catch { setErr("No se pudo cargar la información."); setRows([]); }
  };
  useEffect(() => { load(); }, []);
  // El saldo inicial sugerido es el saldo final del último corte cerrado del mismo tipo.
  useEffect(() => { const prev = (rows ?? []).filter(c => c.type === type && c.status === "cerrado" && c.periodEnd < start).sort((a, b) => b.periodEnd.localeCompare(a.periodEnd))[0];
    if (prev) setIni({ cash: String(prev.figures.finalCash / 100), bank: String(prev.figures.finalBank / 100) }); }, [type, start, rows]);
  const cur = rows?.find(c => c.id === sel);
  useEffect(() => { if (cur) setEdit({ cash: String(cur.figures.initialCash / 100), bank: String(cur.figures.initialBank / 100), notes: cur.notes ?? "" }); }, [sel, cur?.status]);
  const run = async (fn: () => Promise<void>) => { setErr(""); setOk(""); setBusy(true); try { await fn(); await load(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); } };

  const create = () => run(async () => { const r = await saveClosingFn({ type, start, end, initialCashCents: pesosToCents(Number(ini.cash || 0)), initialBankCents: pesosToCents(Number(ini.bank || 0)) }); setSel(r.data.id); setOk(`Corte ${r.data.folio} generado.`); });
  const recalc = () => run(async () => { if (!cur) return; await saveClosingFn({ id: cur.id, type: cur.type, start: cur.periodStart, end: cur.periodEnd, initialCashCents: pesosToCents(Number(edit.cash || 0)), initialBankCents: pesosToCents(Number(edit.bank || 0)), notes: edit.notes }); setOk("Corte recalculado."); });
  const status = (st: Closing["status"], ask?: string) => run(async () => {
    if (!cur) return; let note = ""; if (ask) { note = window.prompt(ask) ?? ""; if (!note) return; }
    if (st === "cerrado" && !window.confirm("Al cerrar el corte se bloquean los movimientos de ese periodo; solo podrán corregirse con ajustes. ¿Cerrar?")) return;
    await closingStatusFn({ id: cur.id, status: st, note }); setOk(`Corte ${CSTATUS[st].toLowerCase()}.`);
  });
  const addMov = () => run(async () => {
    const amt = Number(m.amount); if (!m.concept.trim()) throw new Error("Escribe el concepto."); if (!amt) throw new Error("Escribe el monto.");
    await movementFn({ requestId: rid.current, kind: m.kind, account: m.account, date: m.date, concept: m.concept, reason: m.reason, amountCents: pesosToCents(amt), refClosingId: cur?.id });
    setOk("Movimiento registrado."); setM(mk()); rid.current = crypto.randomUUID();
  });

  return (
    <div className="space-y-4"><h1 className="text-2xl font-bold text-brand">Cortes de caja</h1>
      {cut.cutoffDate && <p className="rounded-lg bg-mist p-2 text-sm text-slate-700">Corte {FREQ[cut.closingFrequency ?? "mensual"].toLowerCase()} desde el {formatDate(new Date(cut.cutoffDate + "T00:00:00"))}.{per ? <> Periodo actual: <b>{formatDate(new Date(per.start + "T00:00:00"))}</b> al <b>{formatDate(new Date(per.end + "T00:00:00"))}</b>; siguiente corte el <b>{formatDate(new Date(per.next + "T00:00:00"))}</b>.</> : " Aún no inicia el primer periodo."}</p>}
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}{ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      {work && <div className="card space-y-3"><h2 className="font-semibold text-brand">Nuevo corte</h2>
        <div className="grid gap-3 md:grid-cols-5"><select className="input" value={type} onChange={e => setType(e.target.value as typeof type)}>{TYPES.map(t => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}</select>
          <label className="text-xs text-slate-500">Fecha de referencia<input className="input mt-1" type="date" value={ref} onChange={e => setRef(e.target.value)} /></label>
          <label className="text-xs text-slate-500">Saldo inicial · efectivo ($)<input className="input mt-1" type="number" step="0.01" min="0" value={ini.cash} onChange={e => setIni({ ...ini, cash: e.target.value })} /></label>
          <label className="text-xs text-slate-500">Saldo inicial · banco ($)<input className="input mt-1" type="number" step="0.01" min="0" value={ini.bank} onChange={e => setIni({ ...ini, bank: e.target.value })} /></label>
          <button className="btn-primary self-end" onClick={create} disabled={busy}>Generar corte</button></div>
        <p className="text-xs text-slate-500">Periodo: {dt(start)} al {dt(end)} · cajas: efectivo y banco/transferencias.</p></div>}
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Corte</th><th>Tipo</th><th>Periodo</th><th>Saldo disponible</th><th>Estado</th><th></th></tr></thead><tbody>
        {rows === null && <tr><td className="p-4" colSpan={6}>Cargando…</td></tr>}{rows?.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={6}>Aún no hay cortes.</td></tr>}
        {rows?.map(c => <tr key={c.id} className="border-t"><td className="p-3">{c.folio}</td><td>{c.type}</td><td>{dt(c.periodStart)} – {dt(c.periodEnd)}</td><td>{formatMXN(c.figures.availableCents)}</td><td>{CSTATUS[c.status]}</td><td className="pr-3 text-right"><button className="text-brand underline" onClick={() => setSel(sel === c.id ? "" : c.id)}>{sel === c.id ? "Cerrar" : "Abrir"}</button></td></tr>)}</tbody></table></div>
      {cur && <div className="card space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold text-brand">{cur.folio} · {cur.type} · {dt(cur.periodStart)} al {dt(cur.periodEnd)} · {CSTATUS[cur.status]}</h2>
        <div className="flex gap-2"><button className="btn-gold" onClick={() => closingPdf(cur).catch(() => setErr("No se pudo generar el PDF."))}>PDF</button><button className="btn-gold" onClick={() => closingCsv(cur)}>CSV</button></div></div>
        {cur.statusNote && <p className="rounded bg-amber-50 p-2 text-sm text-amber-800">Nota: {cur.statusNote}</p>}
        <table className="w-full text-sm"><tbody>{closingRows(cur.figures).map(([l, v, b], i) => v === null ? <tr key={i}><td className="pt-3 font-semibold text-brand" colSpan={2}>{l}</td></tr> : <tr key={i} className={`border-t ${b ? "bg-mist font-bold" : ""}`}><td className="whitespace-pre py-1">{l}</td><td className="text-right">{formatMXN(v)}</td></tr>)}</tbody></table>
        {cur.status === "abierto" && work && <div className="grid gap-2 border-t pt-3 md:grid-cols-4"><label className="text-xs text-slate-500">Saldo inicial · efectivo ($)<input className="input mt-1" type="number" step="0.01" min="0" value={edit.cash} onChange={e => setEdit({ ...edit, cash: e.target.value })} /></label>
          <label className="text-xs text-slate-500">Saldo inicial · banco ($)<input className="input mt-1" type="number" step="0.01" min="0" value={edit.bank} onChange={e => setEdit({ ...edit, bank: e.target.value })} /></label>
          <label className="text-xs text-slate-500 md:col-span-2">Notas<input className="input mt-1" value={edit.notes} onChange={e => setEdit({ ...edit, notes: e.target.value })} /></label>
          <div className="flex gap-2 md:col-span-4"><button className="btn" onClick={recalc} disabled={busy}>Recalcular</button><button className="btn-primary" onClick={() => status("en_revision")} disabled={busy}>Enviar a revisión</button></div></div>}
        {cur.status === "en_revision" && <div className="flex gap-2 border-t pt-3">{review && <button className="btn-primary" onClick={() => status("cerrado")} disabled={busy}>Cerrar corte</button>}<button className="btn" onClick={() => status("abierto", "Motivo para devolver el corte a «abierto»:")} disabled={busy}>Devolver a abierto</button></div>}
        {cur.status === "cerrado" && role === "admin" && <div className="border-t pt-3"><button className="btn" onClick={() => status("abierto", "Motivo para reabrir este corte cerrado (queda en la auditoría):")} disabled={busy}>Reabrir corte</button></div>}
        {cur.status === "cerrado" && <p className="text-xs text-slate-500">Periodo cerrado: ya no se pueden registrar ni cancelar movimientos con fecha dentro de este periodo. Las correcciones se hacen con un ajuste en la fecha actual.</p>}</div>}
      {work && <div className="card space-y-3"><h2 className="font-semibold text-brand">Movimientos extraordinarios y ajustes</h2>
        <div className="grid gap-2 md:grid-cols-4"><select className="input" value={m.kind} onChange={e => setM({ ...m, kind: e.target.value })}><option value="ingreso">Ingreso extraordinario</option><option value="egreso">Egreso extraordinario</option><option value="ajuste">Ajuste (+ o −)</option></select>
          <select className="input" value={m.account} onChange={e => setM({ ...m, account: e.target.value })}><option value="efectivo">Efectivo</option><option value="banco">Banco / transferencias</option></select>
          <input className="input" type="date" value={m.date} onChange={e => setM({ ...m, date: e.target.value })} /><input className="input" type="number" step="0.01" placeholder="Monto en pesos" value={m.amount} onChange={e => setM({ ...m, amount: e.target.value })} />
          <input className="input md:col-span-2" placeholder="Concepto" value={m.concept} onChange={e => setM({ ...m, concept: e.target.value })} /><input className="input md:col-span-2" placeholder={m.kind === "ajuste" ? "Motivo del ajuste (obligatorio)" : "Motivo (opcional)"} value={m.reason} onChange={e => setM({ ...m, reason: e.target.value })} /></div>
        <button className="btn-primary" onClick={addMov} disabled={busy}>Registrar movimiento</button>
        <p className="text-xs text-slate-500">Los movimientos no se editan ni se borran: un error se corrige con otro ajuste. {cur ? `Se vinculará al corte ${cur.folio}.` : ""}</p></div>}
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Fecha</th><th>Tipo</th><th>Cuenta</th><th>Concepto</th><th>Monto</th></tr></thead><tbody>
        {movs.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={5}>Sin movimientos extraordinarios.</td></tr>}
        {movs.map(x => <tr key={x.id} className="border-t"><td className="p-3">{dt(x.date)}</td><td>{x.kind}</td><td>{x.account === "banco" ? "Banco" : "Efectivo"}</td><td>{x.concept}{x.reason && <div className="text-xs text-slate-500">{x.reason}</div>}</td><td>{formatMXN(x.amountCents)}</td></tr>)}</tbody></table></div></div>
  );
}
