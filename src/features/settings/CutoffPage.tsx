import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { FREQ, Freq, cutoffPeriod } from "../../lib/calc";
import { errText, openingClassesFn, saveSettingsFn } from "../../lib/api";
import { isoDate, list, Student, showDate } from "../academic/data";

// Admin: fecha de corte, cada cuánto se corta, y saldo inicial (clases ya pagadas y entregadas por adelantado).
export default function CutoffPage() {
  const [cutoff, setCutoff] = useState(""); const [freq, setFreq] = useState<Freq>("mensual"); const [students, setStudents] = useState<(Student & { openingClasses?: number })[]>([]);
  const [open, setOpen] = useState<Record<string, string>>({}); const [q, setQ] = useState("");
  const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => {
    Promise.all([getDoc(doc(db, "academySettings", "main")), list<Student & { openingClasses?: number }>("students")]).then(([s, st]) => {
      setCutoff(s.data()?.cutoffDate ?? ""); setFreq((s.data()?.closingFrequency as Freq) ?? "mensual");
      const rows = st.filter(x => x.status === "activo").sort((a, b) => a.fullName.localeCompare(b.fullName)); setStudents(rows);
      setOpen(Object.fromEntries(rows.map(r => [r.id, String(r.openingClasses ?? 0)])));
    }).catch(() => setErr("No se pudo cargar la configuración."));
  }, []);
  const per = cutoffPeriod(cutoff, freq, isoDate(new Date()));
  async function saveCut() {
    setErr(""); setOk(""); setBusy(true);
    try { await saveSettingsFn({ doc: "main", data: { cutoffDate: cutoff, closingFrequency: freq } }); setOk("Corte guardado (queda en auditoría)."); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  async function saveOpen() {
    setErr(""); setOk("");
    const items = students.map(s => ({ studentId: s.id, classes: Number(open[s.id] ?? 0) })).filter((it, i) => it.classes !== (students[i].openingClasses ?? 0));
    if (items.some(i => !Number.isInteger(i.classes) || i.classes < 0 || i.classes > 200)) return setErr("Las clases deben ser números enteros de 0 a 200.");
    if (!items.length) return setOk("No hay cambios.");
    setBusy(true);
    try { for (let i = 0; i < items.length; i += 400) await openingClassesFn({ items: items.slice(i, i + 400) });
      setStudents(students.map(s => ({ ...s, openingClasses: Number(open[s.id] ?? 0) }))); setOk(`Saldo inicial guardado (${items.length} alumnos).`); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  const shown = students.filter(s => s.fullName.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-5">
      <div className="card space-y-3"><h2 className="font-semibold text-brand">Fecha y frecuencia del corte</h2>
        <p className="text-sm text-slate-600">Las clases anteriores a la fecha de corte se consideran <b>históricas</b>: ya pagadas y entregadas fuera del sistema. Desde esa fecha el dinero se registra aquí.</p>
        <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Fecha de corte<input className="input mt-1" type="date" value={cutoff} onChange={e => setCutoff(e.target.value)} /></label>
          <label className="text-sm">Cada cuánto se hace el corte<select className="input mt-1" value={freq} onChange={e => setFreq(e.target.value as Freq)}>{Object.entries(FREQ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
        {cutoff && <p className="text-sm text-slate-700">{per ? <>Periodo actual: <b>{showDate(per.start)}</b> al <b>{showDate(per.end)}</b>. Siguiente corte: <b>{showDate(per.next)}</b>.</> : <>El primer periodo empieza el <b>{showDate(cutoff)}</b>.</>}</p>}
        <button className="btn-primary" onClick={saveCut} disabled={busy}>Guardar corte</button></div>
      <div className="card space-y-3"><h2 className="font-semibold text-brand">Saldo inicial: clases ya pagadas por adelantado</h2>
        <p className="text-sm text-slate-600">Por alumno, cuántas clases <b>a partir de la fecha de corte</b> ya están pagadas y entregadas (por ejemplo, pagó el mes completo antes del corte). Se cubren primero con esto y luego con los pagos que se registren. No crea pagos ni entra a distribución, graduación ni pago a maestros.</p>
        <input className="input max-w-xs" placeholder="Buscar alumno…" value={q} onChange={e => setQ(e.target.value)} />
        <div className="max-h-96 overflow-y-auto"><table className="w-full text-sm"><thead className="text-left text-slate-500"><tr><th>Alumno</th><th className="w-32">Clases pagadas</th></tr></thead><tbody>
          {shown.map(s => <tr key={s.id} className="border-t"><td className="py-1">{s.fullName}</td><td><input className="input w-24 py-1" inputMode="numeric" value={open[s.id] ?? "0"} onChange={e => setOpen({ ...open, [s.id]: e.target.value })} /></td></tr>)}</tbody></table></div>
        <button className="btn-primary" onClick={saveOpen} disabled={busy}>{busy ? "Guardando…" : "Guardar saldo inicial"}</button></div>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
    </div>
  );
}
