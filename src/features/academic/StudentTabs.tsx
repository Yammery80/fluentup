import { FormEvent, useEffect, useState } from "react";
import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { PAY_STATE, PayIn, isTypeDay, lessonPayStates } from "../../lib/calc";
import { useAuth } from "../auth/AuthContext";
import { requestCancelFn, errText } from "../../lib/api";
import CalendarGrid from "./CalendarGrid";
import { ASTATUS, AStatus, LTYPE, Lesson, Student, isoDate, list, progress, showDate } from "./data";

const Err = ({ t }: { t: string }) => t ? <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{t}</p> : null;
function useLessons(groupId: string, studentId?: string) {
  const [ls, setLs] = useState<Lesson[] | null>(null); const [err, setErr] = useState("");
  useEffect(() => { list<Lesson>("lessons", where("groupId", "==", groupId)).then(x => setLs(x.filter(l => !l.forStudentId || l.forStudentId === studentId).sort((a, b) => a.seq - b.seq))).catch(() => setErr("No se pudo cargar el calendario.")); }, [groupId]);
  return { ls, err };
}
const Bar = ({ pct }: { pct: number }) => <div className="h-3 rounded bg-mist"><div className="h-3 rounded bg-gold" style={{ width: `${pct}%` }} /></div>;

export function LessonsTab({ s }: { s: Student }) {
  const { role } = useAuth(), family = role === "padre" || role === "alumno";
  const { ls, err } = useLessons(s.groupId, s.id);
  // Estado de pago de cada clase (el alumno no ve dinero). Antes de la fecha de corte = histórica; luego se cubre con el saldo inicial y los pagos registrados.
  const showPay = role !== "alumno"; const [pays, setPays] = useState<PayIn[] | null>(null); const [cutoff, setCutoff] = useState("");
  useEffect(() => { if (!showPay) return; Promise.all([getDocs(collection(db, "students", s.id, "payments")), getDoc(doc(db, "academySettings", "main"))])
    .then(([p, c]) => { setPays(p.docs.map(d => d.data() as PayIn)); setCutoff(c.data()?.cutoffDate ?? ""); }).catch(() => setPays([])); }, [s.id]);
  const payState = ls && pays ? lessonPayStates(ls.filter(l => !l.forStudentId || l.forStudentId === s.id), { cutoff, openingClasses: (s as Student & { openingClasses?: number }).openingClasses, payments: pays }) : null; const [f, setF] = useState<"" | "impartida" | "programada">(""); const [view, setView] = useState<"cal" | "lista">(family ? "lista" : "cal");
  const [reqs, setReqs] = useState<Record<string, { status: string; decisionNote?: string; choice?: string; makeupDate?: string }>>({}); const [msg, setMsg] = useState(""); const [e2, setE2] = useState("");
  useEffect(() => { if (family) getDocs(collection(db, "students", s.id, "classRequests")).then(x => setReqs(Object.fromEntries(x.docs.map(d => [d.id, d.data() as { status: string; decisionNote?: string; choice?: string; makeupDate?: string }])))).catch(() => {}); }, [s.id]);
  const [askFor, setAskFor] = useState<Lesson | null>(null); const [form, setForm] = useState({ reason: "", choice: "reponer" as "reponer" | "cancelar", date: "", time: "" });
  const typeOf = (l: Lesson): "S" | "F" => l.modality ?? (s.modality === "S" ? "S" : "F");
  function ask(l: Lesson) { setAskFor(l); setForm({ reason: "", choice: "reponer", date: "", time: l.time ?? "" }); setMsg(""); setE2(""); }
  async function sendReq(e: { preventDefault(): void }) {
    e.preventDefault(); if (!askFor) return; setE2(""); const ty = typeOf(askFor);
    if (form.reason.trim().length < 5) return setE2("Escribe el motivo (mínimo 5 caracteres).");
    if (form.choice === "reponer") {
      if (!form.date || form.date <= isoDate(new Date())) return setE2("Elige la fecha de reposición (debe ser futura).");
      if (!isTypeDay(form.date, ty)) return setE2(`Esa fecha no es ${ty === "S" ? "entre semana (lunes a jueves)" : "de fin de semana (viernes, sábado o domingo)"}: una clase se repone en un día del mismo tipo.`);
    }
    try { await requestCancelFn({ studentId: s.id, lessonId: askFor.id, reason: form.reason, choice: form.choice, makeupDate: form.choice === "reponer" ? form.date : undefined, makeupTime: form.choice === "reponer" ? form.time : undefined });
      setReqs({ ...reqs, [askFor.id]: { status: "pendiente", choice: form.choice, makeupDate: form.date } }); setAskFor(null); setMsg("Solicitud enviada. El maestro la aceptará o rechazará y verás aquí el resultado."); } catch (x) { setE2(errText(x)); }
  }
  if (err) return <Err t={err} />; if (!ls) return <p>Cargando…</p>;
  if (!ls.length) return <div className="card text-sm text-slate-500">Tu grupo aún no tiene calendario publicado.</div>;
  const rows = ls.filter(l => !f || l.status === f);
  return (<div className="space-y-3"><div className="flex gap-2">{(["cal", "lista"] as const).map(v => <button key={v} className={view === v ? "btn-primary" : "btn"} onClick={() => setView(v)}>{v === "cal" ? "Calendario" : "Lista"}</button>)}</div>{view === "cal" && <CalendarGrid lessons={ls.filter(l => l.status !== "cancelada" || true)} />}{view === "lista" && <><select className="input max-w-xs" value={f} onChange={e => setF(e.target.value as typeof f)}><option value="">Todas las clases</option><option value="programada">Próximas</option><option value="impartida">Ya estudiadas</option></select>
    <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Fecha</th><th>Hora</th><th>Tipo</th><th>Tema</th><th>Estado</th>{showPay && <th>Pago</th>}{family && <th>Cancelación</th>}</tr></thead><tbody>
      {rows.map(l => <tr key={l.id} className="border-t"><td className="p-3">{showDate(l.date)}</td><td>{l.time || "—"}</td><td>{LTYPE[l.type]}{l.evalKind ? ` (${l.evalKind})` : ""}{l.modality ? (l.modality === "S" ? " · entre semana" : " · fin de semana") : ""}{l.makeupFor ? " · reposición" : ""}</td><td>{l.topic || "Por definir"}</td><td>{l.status === "impartida" ? "Estudiada" : l.status === "cancelada" ? "Cancelada" : "Próxima"}</td>{showPay && <td className="text-xs">{l.status === "cancelada" ? "—" : payState ? PAY_STATE[payState.get(l.id) ?? "sin_pago"].split(" (")[0] : "…"}</td>}
        {family && <td className="pr-3">{reqs[l.id] ? <span className={reqs[l.id].status === "aceptada" ? "text-emerald-700" : reqs[l.id].status === "rechazada" ? "text-red-700" : "text-amber-700"}>{reqs[l.id].status === "pendiente" ? "Solicitud enviada" : reqs[l.id].status === "aceptada" ? "Cancelada" + (reqs[l.id].makeupDate ? ` · reposición el ${showDate(reqs[l.id].makeupDate!)}` : "") : "Rechazada" + (reqs[l.id].decisionNote ? `: ${reqs[l.id].decisionNote}` : "")}</span> : l.status === "programada" && l.date >= isoDate(new Date()) ? <button className="text-brand underline" onClick={() => ask(l)}>Solicitar cancelación</button> : null}</td>}</tr>)}</tbody></table></div></>}{askFor && <form onSubmit={sendReq} className="card space-y-3 text-sm"><b className="text-brand">Cancelar la clase del {showDate(askFor.date)} {askFor.time}</b>
    <label className="block">Motivo<input className="input mt-1" value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} placeholder="Ej. cita médica" /></label>
    <div className="space-y-1"><label className="flex items-center gap-2"><input type="radio" checked={form.choice === "reponer"} onChange={() => setForm({ ...form, choice: "reponer" })} />Quiero reponer la clase otro día</label>
      <label className="flex items-center gap-2"><input type="radio" checked={form.choice === "cancelar"} onChange={() => setForm({ ...form, choice: "cancelar" })} />Solo cancelarla, sin reposición</label></div>
    {form.choice === "reponer" && <div className="grid gap-2 sm:grid-cols-2"><label>Fecha de reposición<input className="input mt-1" type="date" min={isoDate(new Date())} value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></label>
      <label>Hora (opcional)<input className="input mt-1" value={form.time} onChange={e => setForm({ ...form, time: e.target.value })} placeholder="10:00" /></label>
      <p className="text-xs text-slate-500 sm:col-span-2">La reposición debe ser en {typeOf(askFor) === "S" ? "un día entre semana (lunes a jueves)" : "fin de semana (viernes, sábado o domingo)"}, igual que la clase original.</p></div>}
    <div className="flex gap-2"><button className="btn-primary">Enviar solicitud</button><button type="button" className="btn" onClick={() => setAskFor(null)}>Cancelar</button></div></form>}{msg && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{msg}</p>}<Err t={e2} /></div>);
}

interface Rec { id: string; date: string; status: AStatus }
const weekKey = (iso: string) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return "Semana del " + showDate(isoDate(d)); };
export function AttendanceTab({ s }: { s: Student }) {
  const [recs, setRecs] = useState<Rec[] | null>(null); const [err, setErr] = useState(""); const [mode, setMode] = useState<"semana" | "mes">("mes");
  useEffect(() => { getDocs(collection(db, "students", s.id, "attendance")).then(x => setRecs(x.docs.map(d => ({ id: d.id, ...d.data() }) as Rec).sort((a, b) => a.date.localeCompare(b.date)))).catch(() => setErr("No se pudo cargar la asistencia.")); }, [s.id]);
  if (err) return <Err t={err} />; if (!recs) return <p>Cargando…</p>;
  const count = (r: Rec[], st: AStatus) => r.filter(x => x.status === st).length;
  // % = (presentes + retardos) / (registros sin faltas justificadas)
  const pct = (r: Rec[]) => { const base = r.length - count(r, "justificada"); return base ? Math.round(((count(r, "presente") + count(r, "retardo")) / base) * 100) + "%" : "—"; };
  const groups = new Map<string, Rec[]>(); recs.forEach(r => { const k = mode === "mes" ? r.date.slice(0, 7) : weekKey(r.date); groups.set(k, [...(groups.get(k) ?? []), r]); });
  return (<div className="space-y-3">
    <div className="card flex items-center justify-between text-sm"><span>Asistencia total ({recs.length} clases registradas)</span><b className="text-xl text-brand">{pct(recs)}</b></div>
    <select className="input max-w-[10rem]" value={mode} onChange={e => setMode(e.target.value as "semana" | "mes")}><option value="mes">Mensual</option><option value="semana">Semanal</option></select>
    <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Periodo</th><th>Presente</th><th>Retardo</th><th>Ausente</th><th>Justificada</th><th>%</th></tr></thead><tbody>
      {recs.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={6}>Aún no hay asistencia registrada.</td></tr>}
      {[...groups].map(([k, r]) => <tr key={k} className="border-t"><td className="p-3">{k}</td><td>{count(r, "presente")}</td><td>{count(r, "retardo")}</td><td>{count(r, "ausente")}</td><td>{count(r, "justificada")}</td><td>{pct(r)}</td></tr>)}</tbody></table></div>
    <details className="card text-sm"><summary className="cursor-pointer text-brand">Historial individual</summary><ul className="mt-2 space-y-1">{recs.map(r => <li key={r.id}>{showDate(r.date)}: {ASTATUS[r.status]}</li>)}</ul></details></div>);
}

interface Asm { id: string; monthIndex: number; writtenScore: number | null; oralScore: number | null; monthlyScore: number | null; writtenComments: string; oralComments: string; strengths: string; improvements: string; recommendations: string }
interface Vid { id: string; type: "cultura" | "examen"; monthIndex: number; url: string }
const blank = { monthIndex: 1, written: "", oral: "", wc: "", oc: "", st: "", im: "", rc: "" };
export function GradesTab({ s, canTeach }: { s: Student; canTeach: boolean }) {
  const [asm, setAsm] = useState<Asm[]>([]); const [vids, setVids] = useState<Vid[]>([]); const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const [single, setSingle] = useState(false);   // programas de computación: una sola evaluación al mes
  useEffect(() => { getDoc(doc(db, "programs", s.programId)).then(p => setSingle(p.data()?.planKind === "continuo")).catch(() => {}); }, [s.programId]);
  const [f, setF] = useState(blank); const [v, setV] = useState({ monthIndex: 1, type: "examen", url: "", confirmed: false });
  const load = async () => { try {
    const [a, vd] = await Promise.all([getDocs(collection(db, "students", s.id, "assessments")), getDocs(collection(db, "students", s.id, "videos"))]);
    setAsm(a.docs.map(d => ({ id: d.id, ...d.data() }) as Asm).sort((x, y) => x.monthIndex - y.monthIndex)); setVids(vd.docs.map(d => ({ id: d.id, ...d.data() }) as Vid).sort((x, y) => x.monthIndex - y.monthIndex));
  } catch { setErr("No se pudieron cargar las calificaciones."); } };
  useEffect(() => { load(); }, [s.id]);
  const num = (t: string) => t.trim() === "" ? null : Number(t);

  async function saveAsm(e: FormEvent) {
    e.preventDefault(); setErr(""); setOk(""); const w = num(f.written), o = num(f.oral);
    for (const x of [w, o]) if (x !== null && (Number.isNaN(x) || x < 0 || x > 10)) return setErr("Las calificaciones van de 0 a 10.");
    setBusy(true);
    try {
      const ww = ((await getDoc(doc(db, "academySettings", "main"))).data()?.writtenWeight as number | undefined) ?? 50; // ponderación configurable; 50/50 por defecto
      const monthly = single ? w : (w !== null && o !== null ? Math.round((w * ww + o * (100 - ww))) / 100 : null);
      await setDoc(doc(db, "students", s.id, "assessments", "m" + String(f.monthIndex).padStart(2, "0")), { monthIndex: f.monthIndex, writtenScore: w, oralScore: single ? null : o, monthlyScore: monthly, single, writtenWeight: ww, writtenComments: f.wc.trim(), oralComments: f.oc.trim(), strengths: f.st.trim(), improvements: f.im.trim(), recommendations: f.rc.trim(), date: isoDate(new Date()), updatedAt: serverTimestamp() });
      setOk("Evaluación guardada."); setF(blank); await load();
    } catch { setErr("No se pudo guardar la evaluación."); } finally { setBusy(false); }
  }
  async function saveVid(e: FormEvent) {
    e.preventDefault(); setErr(""); setOk("");
    if (!/^https:\/\/(drive|docs)\.google\.com\/.+/.test(v.url.trim())) return setErr("Pega un enlace de Google Drive (https://drive.google.com/…).");
    if (!v.confirmed) return setErr("Confirma que compartiste el video solo con el padre o tutor.");
    setBusy(true);
    try { await setDoc(doc(db, "students", s.id, "videos", `${v.type}_m${v.monthIndex}`), { type: v.type, monthIndex: v.monthIndex, url: v.url.trim(), accessConfirmed: true, updatedAt: serverTimestamp() });
      setOk("Enlace guardado."); setV({ ...v, url: "", confirmed: false }); await load(); } catch { setErr("No se pudo guardar el enlace."); } finally { setBusy(false); }
  }
  const months = Array.from({ length: 12 }, (_, i) => i + 1);
  const fmt = (n: number | null) => n === null || n === undefined ? "—" : n.toFixed(1);
  return (<div className="space-y-4"><Err t={err} />{ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
    <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Mes</th><th>{single ? "Evaluación" : "Escrito"}</th>{!single && <th>Oral</th>}<th>Mensual</th><th>Retroalimentación</th></tr></thead><tbody>
      {asm.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={single ? 4 : 5}>Aún no hay evaluaciones registradas.</td></tr>}
      {asm.map(a => <tr key={a.id} className="border-t align-top"><td className="p-3">{a.monthIndex}</td><td>{fmt(a.writtenScore)}</td>{!single && <td>{fmt(a.oralScore)}</td>}<td className="font-semibold">{fmt(a.monthlyScore)}</td>
        <td className="py-2 pr-3 text-xs">{[a.writtenComments, a.oralComments].filter(Boolean).join(" · ")}{a.strengths && <div><b>Fortalezas:</b> {a.strengths}</div>}{a.improvements && <div><b>Por mejorar:</b> {a.improvements}</div>}{a.recommendations && <div><b>Recomendaciones:</b> {a.recommendations}</div>}</td></tr>)}</tbody></table></div>
    <div className="card space-y-2 text-sm"><h2 className="font-semibold text-brand">Videos</h2>
      {vids.length === 0 ? <p className="text-slate-500">Aún no hay videos.</p> : <div className="flex flex-wrap gap-2">{vids.map(x => <a key={x.id} className="btn-gold" href={x.url} target="_blank" rel="noopener noreferrer">Ver / Descargar video de {x.type === "examen" ? "examen" : "cultura"} (mes {x.monthIndex})</a>)}</div>}</div>
    {canTeach && <>
      <form onSubmit={saveAsm} className="card grid gap-3 md:grid-cols-2"><h2 className="font-semibold text-brand md:col-span-2">Registrar evaluación mensual</h2>
        <select className="input" value={f.monthIndex} onChange={e => setF({ ...f, monthIndex: +e.target.value })}>{months.map(m => <option key={m} value={m}>Mes {m}</option>)}</select><span />
        <input className="input" type="number" step="0.1" min="0" max="10" placeholder={single ? "Evaluación del mes (0-10)" : "Examen escrito (0-10)"} value={f.written} onChange={e => setF({ ...f, written: e.target.value })} />
        {!single ? <input className="input" type="number" step="0.1" min="0" max="10" placeholder="Examen oral (0-10)" value={f.oral} onChange={e => setF({ ...f, oral: e.target.value })} /> : <span />}
        <textarea className="input" rows={2} placeholder={single ? "Comentarios de la evaluación" : "Comentarios del escrito"} value={f.wc} onChange={e => setF({ ...f, wc: e.target.value })} />{!single ? <textarea className="input" rows={2} placeholder="Comentarios del oral" value={f.oc} onChange={e => setF({ ...f, oc: e.target.value })} /> : <span />}
        <textarea className="input" rows={2} placeholder="Fortalezas" value={f.st} onChange={e => setF({ ...f, st: e.target.value })} /><textarea className="input" rows={2} placeholder="Aspectos por mejorar" value={f.im} onChange={e => setF({ ...f, im: e.target.value })} />
        <textarea className="input md:col-span-2" rows={2} placeholder="Recomendaciones" value={f.rc} onChange={e => setF({ ...f, rc: e.target.value })} />
        <button className="btn-primary md:col-span-2" disabled={busy}>Guardar evaluación</button></form>
      <form onSubmit={saveVid} className="card grid gap-3 md:grid-cols-3"><h2 className="font-semibold text-brand md:col-span-3">Enlace de video (Google Drive)</h2>
        <select className="input" value={v.type} onChange={e => setV({ ...v, type: e.target.value })}><option value="examen">Video de examen oral</option><option value="cultura">Video de cultura</option></select>
        <select className="input" value={v.monthIndex} onChange={e => setV({ ...v, monthIndex: +e.target.value })}>{months.map(m => <option key={m} value={m}>Mes {m}</option>)}</select>
        <input className="input" placeholder="https://drive.google.com/…" value={v.url} onChange={e => setV({ ...v, url: e.target.value })} />
        <label className="flex items-start gap-2 text-xs md:col-span-3"><input type="checkbox" checked={v.confirmed} onChange={e => setV({ ...v, confirmed: e.target.checked })} />Ya compartí este video en Drive solo con el correo del padre o tutor de este alumno (no «cualquier persona con el enlace»).</label>
        <button className="btn-gold md:col-span-3" disabled={busy}>Guardar enlace</button></form></>}
  </div>);
}

export function ProgressTab({ s }: { s: Student }) {
  const { ls, err } = useLessons(s.groupId, s.id); if (err) return <Err t={err} />; if (!ls) return <p>Cargando…</p>;
  const all = progress(ls); const months = [...new Set(ls.map(l => l.monthIndex))];
  if (!ls.length) return <div className="card text-sm text-slate-500">Tu grupo aún no tiene calendario, por eso no hay avance que mostrar.</div>;
  return (<div className="space-y-3"><div className="card"><div className="flex justify-between text-sm"><span>Avance anual</span><b>{all.pct}% ({all.done} de {all.planned} clases)</b></div><div className="mt-2"><Bar pct={all.pct} /></div></div>
    <div className="card space-y-2 text-sm">{months.map(m => { const p = progress(ls.filter(l => l.monthIndex === m)); return <div key={m}><div className="flex justify-between"><span>Mes {m}</span><span>{p.done}/{p.planned}</span></div><Bar pct={p.pct} /></div>; })}</div></div>);
}
