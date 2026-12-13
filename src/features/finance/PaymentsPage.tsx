import { FormEvent, useEffect, useRef, useState } from "react";
import { collectionGroup, getDocs, limit, orderBy, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatMXN, pesosToCents, formatDate } from "../../lib/money";
import { cancelRecordFn, errText, isDup, recordPaymentFn } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";
import { splitAmount } from "../../lib/calc";
import { Program, Student, isoDate, list } from "../academic/data";
import { CONCEPT, HANDOFF, METHOD, Payment, downloadCsv, sum } from "./financeData";
import { downloadReceiptPdf } from "./receiptPdf";

const blank = () => ({ sid: "", date: isoDate(new Date()), period: "", concept: "colegiatura", amount: "", classesS: "", classesF: "", method: "efectivo", payer: "", ref: "", notes: "" });

// mode "teacher": el maestro registra y ve sus pagos. mode "view": contador, directora y administrador consultan (solo lectura).
export default function PaymentsPage({ mode }: { mode: "teacher" | "view" }) {
  const { user } = useAuth(); const teacher = mode === "teacher";
  const [rows, setRows] = useState<Payment[] | null>(null); const [students, setStudents] = useState<Student[]>([]); const [programs, setPrograms] = useState<Program[]>([]);
  const [f, setF] = useState(blank()); const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const [q, setQ] = useState(""); const [month, setMonth] = useState(""); const [method, setMethod] = useState(""); const [status, setStatus] = useState("");
  const requestId = useRef<string>(crypto.randomUUID()); // el mismo envío repetido no duplica el pago

  const load = async () => {
    try {
      const snap = await getDocs(teacher ? query(collectionGroup(db, "payments"), where("teacherId", "==", user!.uid)) : query(collectionGroup(db, "payments"), orderBy("date", "desc"), limit(500)));
      setRows(snap.docs.map(d => ({ ...d.data(), id: d.id }) as Payment).sort((a, b) => b.date.localeCompare(a.date) || b.folio.localeCompare(a.folio)));
    } catch { setErr("No se pudieron cargar los pagos."); setRows([]); }
  };
  useEffect(() => { load(); if (teacher) Promise.all([list<Student>("students", where("teacherId", "==", user!.uid)), list<Program>("programs")]).then(([s, p]) => { setStudents(s.filter(x => x.status === "activo").sort((a, b) => a.fullName.localeCompare(b.fullName))); setPrograms(p); }).catch(() => setErr("No se pudieron cargar tus alumnos.")); }, []);
  const st = students.find(s => s.id === f.sid), prog = st ? programs.find(p => p.id === st.programId) : undefined;
  const per = prog ? { S: prog.weeklyCents.S / 2, F: prog.weeklyCents.F / 2 } : null;       // precio por clase de cada tipo
  // Tipos de clase que toma el alumno: los de su horario (individual) o la modalidad de su grupo.
  const types = (st ? (st.individual && st.schedule ? [...new Set(st.schedule.map(x => x.type))] : [st.modality === "S" ? "S" : "F"]) : []) as ("S" | "F")[];
  const nS = st?.individual && st.schedule ? st.schedule.filter(x => x.type === "S").length : types[0] === "S" ? 2 : 0, nF = st?.individual && st.schedule ? st.schedule.filter(x => x.type === "F").length : types[0] === "F" ? 2 : 0;
  const chips = per ? [...(types.includes("S") ? [{ l: "1 clase entre semana", s: 1, f: 0 }] : []), ...(types.includes("F") ? [{ l: "1 clase de fin de semana", s: 0, f: 1 }] : []), { l: "1 semana", s: nS, f: nF }, { l: "4 semanas", s: nS * 4, f: nF * 4 }].map(c => ({ ...c, cents: c.s * per.S + c.f * per.F })) : [];
  // Si el monto se puede descomponer de una sola manera en clases de cada tipo, se sugieren las clases.
  useEffect(() => { if (!per || !(Number(f.amount) > 0)) return; const r = splitAmount(pesosToCents(Number(f.amount)), per.S, per.F, types.includes("S"), types.includes("F")); if (r) setF(v => ({ ...v, classesS: String(r.S), classesF: String(r.F) })); }, [f.amount, f.sid, programs.length]);

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(""); setOk("");
    const amt = Number(f.amount);
    if (!f.sid) return setErr("Elige al alumno."); if (!(amt > 0)) return setErr("Escribe un monto mayor a cero.");
    const cS = Number(f.classesS || 0), cF = Number(f.classesF || 0);
    if (!Number.isInteger(cS) || !Number.isInteger(cF) || cS < 0 || cF < 0) return setErr("Indica cuántas clases cubre el pago (0 si es un abono parcial).");
    if (f.period.trim().length < 2) return setErr("Escribe el periodo pagado (ej. «Semana 1 de noviembre»)."); if (f.payer.trim().length < 2) return setErr("Escribe quién entrega el dinero.");
    if (f.method === "transferencia" && f.ref.trim().length < 3) return setErr("Escribe la referencia de la transferencia.");
    const body = { requestId: requestId.current, studentId: f.sid, date: f.date, periodLabel: f.period, concept: f.concept, amountCents: pesosToCents(amt), classesS: cS, classesF: cF, method: f.method, payerName: f.payer, transferRef: f.ref, notes: f.notes };
    setBusy(true);
    try {
      let r;
      try { r = await recordPaymentFn(body); }
      catch (x) { if (isDup(x) && window.confirm(`${(x as Error).message.replace(/^.*?:\s*/, "")}\n\n¿Registrarlo de todos modos?`)) r = await recordPaymentFn({ ...body, confirmDuplicate: true }); else throw x; }
      setOk(`Pago registrado. Folio ${r.data.folio}.`); setF({ ...blank(), sid: f.sid, payer: f.payer }); requestId.current = crypto.randomUUID(); await load();
    } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  }
  async function cancel(p: Payment) {
    const reason = window.prompt(`Motivo para cancelar el pago ${p.folio} (${formatMXN(p.amountCents)}):`); if (!reason) return;
    try { await cancelRecordFn({ kind: "payment", studentId: p.studentId, id: p.id, reason }); setOk("Pago cancelado."); await load(); } catch (x) { setErr(errText(x)); }
  }
  const shown = (rows ?? []).filter(p => (p.studentName + p.folio + p.teacherName).toLowerCase().includes(q.toLowerCase()) && (!month || p.date.startsWith(month)) && (!method || p.method === method) && (!status || p.status === status));
  const pending = (rows ?? []).filter(p => p.status === "registrado" && p.handoffStatus === "pendiente");

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand">{teacher ? "Pagos" : "Cobranza"}</h1>
      {teacher && <form onSubmit={submit} className="card grid gap-3 md:grid-cols-3">
        <select className="input" value={f.sid} onChange={e => setF({ ...f, sid: e.target.value })}><option value="">Alumno…</option>{students.map(s => <option key={s.id} value={s.id}>{s.fullName}</option>)}</select>
        <label className="text-xs text-slate-500">Fecha<input className="input mt-1" type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></label>
        <input className="input" placeholder="Periodo pagado (ej. Semana 1 de noviembre)" value={f.period} onChange={e => setF({ ...f, period: e.target.value })} />
        <select className="input" value={f.concept} onChange={e => setF({ ...f, concept: e.target.value })}>{Object.entries(CONCEPT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input className="input" type="number" step="0.01" min="0" placeholder="Monto en pesos" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} />
        {(types.length === 0 || types.includes("S")) && <input className="input" type="number" min="0" step="1" placeholder="Clases entre semana (graduación $5 c/u)" value={f.classesS} onChange={e => setF({ ...f, classesS: e.target.value })} />}
        {(types.length === 0 || types.includes("F")) && <input className="input" type="number" min="0" step="1" placeholder="Clases de fin de semana (graduación $5 c/u)" value={f.classesF} onChange={e => setF({ ...f, classesF: e.target.value })} />}
        <select className="input" value={f.method} onChange={e => setF({ ...f, method: e.target.value })}>{Object.entries(METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input className="input" placeholder="Quién entrega el dinero" value={f.payer} onChange={e => setF({ ...f, payer: e.target.value })} />
        {f.method === "transferencia" ? <input className="input" placeholder="Referencia de la transferencia" value={f.ref} onChange={e => setF({ ...f, ref: e.target.value })} /> : <span />}
        <input className="input" placeholder="Observaciones (opcional)" value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} />
        {per && <div className="flex flex-wrap gap-2 text-xs md:col-span-3"><span className="self-center text-slate-500">Montos sugeridos:</span>
          {chips.map(c => <button type="button" key={c.l} className="btn-gold py-1" onClick={() => setF({ ...f, amount: String(c.cents / 100), classesS: String(c.s), classesF: String(c.f) })}>{c.l} · {formatMXN(c.cents)}</button>)}</div>}
        <button className="btn-primary md:col-span-3" disabled={busy}>{busy ? "Registrando…" : "Registrar pago"}</button>
        <p className="text-xs text-slate-500 md:col-span-3">Se permiten pagos parciales y anticipados. Si repites un pago igual, el sistema te avisa antes de guardarlo.</p>
      </form>}
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card"><div className="text-sm text-slate-500">Total en pantalla</div><div className="text-2xl font-bold text-brand">{formatMXN(sum(shown))}</div></div>
        <div className="card"><div className="text-sm text-slate-500">Pendiente de entrega al contador</div><div className="text-2xl font-bold text-brand">{formatMXN(sum(pending))}</div></div>
        <div className="card"><div className="text-sm text-slate-500">Pagos registrados</div><div className="text-2xl font-bold text-brand">{shown.filter(p => p.status === "registrado").length}</div></div></div>
      <div className="flex flex-wrap gap-3"><input className="input max-w-xs" placeholder="Buscar alumno, folio o maestro" value={q} onChange={e => setQ(e.target.value)} />
        <input className="input max-w-[11rem]" type="month" value={month} onChange={e => setMonth(e.target.value)} aria-label="Mes" />
        <select className="input max-w-[10rem]" value={method} onChange={e => setMethod(e.target.value)}><option value="">Todo método</option>{Object.entries(METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select className="input max-w-[10rem]" value={status} onChange={e => setStatus(e.target.value)}><option value="">Todo estado</option><option value="registrado">Registrado</option><option value="cancelado">Cancelado</option></select>
        {!teacher && <button className="btn-gold" onClick={() => downloadCsv("cobranza.csv", ["Folio", "Fecha", "Alumno", "Grupo", "Maestro", "Periodo", "Concepto", "Monto MXN", "Método", "Referencia", "Entrega al contador", "Estado"], shown.map(p => [p.folio, formatDate(new Date(p.date + "T00:00:00")), p.studentName, p.groupName, p.teacherName, p.periodLabel, CONCEPT[p.concept], (p.amountCents / 100).toFixed(2), METHOD[p.method], p.transferRef ?? "", HANDOFF[p.handoffStatus], p.status]))}>Exportar CSV</button>}</div>
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Folio</th><th>Fecha</th><th>Alumno</th>{!teacher && <th>Maestro</th>}<th>Periodo</th><th>Monto</th><th>Clases</th><th>Graduación</th><th>Método</th><th>Entrega</th><th></th></tr></thead><tbody>
        {rows === null && <tr><td className="p-4" colSpan={11}>Cargando…</td></tr>}
        {rows && shown.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={9}>{rows.length ? "Ningún pago coincide con los filtros." : "Aún no hay pagos registrados."}</td></tr>}
        {shown.map(p => <tr key={p.studentId + p.id} className={`border-t ${p.status === "cancelado" ? "text-slate-400 line-through" : ""}`}><td className="p-3">{p.folio}</td><td>{formatDate(new Date(p.date + "T00:00:00"))}</td><td>{p.studentName}</td>{!teacher && <td>{p.teacherName}</td>}<td>{p.periodLabel}</td><td>{formatMXN(p.amountCents)}</td><td>{p.classesCovered ?? "—"}</td><td>{p.graduationCents !== undefined ? formatMXN(p.graduationCents) : "—"}</td><td>{METHOD[p.method]}</td><td>{p.status === "cancelado" ? "Cancelado" : HANDOFF[p.handoffStatus]}</td>
          <td className="space-x-3 whitespace-nowrap pr-3 text-right">{p.kind !== "ajuste_clase" && <button className="text-brand underline" onClick={() => downloadReceiptPdf(p).catch(() => setErr("No se pudo generar el recibo."))}>Recibo</button>}
            {p.status === "registrado" && p.handoffStatus === "pendiente" && (teacher || mode === "view" && false) && <button className="text-red-700 underline" onClick={() => cancel(p)}>Cancelar</button>}</td></tr>)}</tbody></table></div>
    </div>
  );
}
