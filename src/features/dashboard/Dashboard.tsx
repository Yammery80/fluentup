import { ReactNode, useEffect, useState } from "react";
import { Query, collection, collectionGroup, getCountFromServer, getDocs, limit, orderBy, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatDate, formatMXN } from "../../lib/money";
import { useAuth } from "../auth/AuthContext";
import { Group, Lesson, Student, list, progress, showDate } from "../academic/data";
import { Payment, groupTotals } from "../finance/financeData";
import { BarChart, LineChart, short } from "./charts";
import { byMonth, lastMonths, monthStart, shortMonth, sumC, todayIso } from "./dashHelpers";

const Stat = ({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) => <div className="card relative overflow-hidden pl-6"><span className="absolute inset-y-0 left-0 w-1.5 bg-gold" /><div className="text-sm font-medium text-slate-500">{label}</div><div className="mt-2 text-3xl font-bold tracking-tight text-brand">{value}</div>{hint && <div className="mt-1 text-xs text-slate-400">{hint}</div>}</div>;
const Grid = ({ children }: { children: ReactNode }) => <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>;
const Charts = ({ children }: { children: ReactNode }) => <div className="grid gap-4 lg:grid-cols-2">{children}</div>;
const Err = ({ t }: { t: string }) => t ? <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{t}</p> : null;
const cnt = async (q: Query) => (await getCountFromServer(q)).data().count;
const avg = (a: number[]) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const asData = <T,>(s: { docs: { id: string; data(): unknown }[] }) => s.docs.map(d => ({ ...(d.data() as object), id: d.id }) as T);

function AdminDash() {
  const [d, setD] = useState<Record<string, unknown> | null>(null); const [err, setErr] = useState("");
  useEffect(() => { (async () => { try {
    const ms = monthStart(), months = lastMonths(6), m12 = lastMonths(12);
    const [students, teachers, groups, newEnr, pay, pend, ops, repPend, closing, allSt, asm] = await Promise.all([
      cnt(query(collection(db, "students"), where("status", "==", "activo"))), cnt(query(collection(db, "users"), where("role", "==", "maestro"), where("active", "==", true))),
      cnt(query(collection(db, "groups"), where("active", "==", true))), cnt(query(collection(db, "students"), where("enrollmentDate", ">=", ms))),
      getDocs(query(collectionGroup(db, "payments"), where("date", ">=", months[0] + "-01"), orderBy("date"))),
      getDocs(query(collectionGroup(db, "payments"), where("handoffStatus", "==", "pendiente"), where("date", ">=", "2000-01-01"))),
      getDocs(query(collection(db, "operatingExpenses"), where("date", ">=", ms))), cnt(query(collectionGroup(db, "reports"), where("status", "==", "revision"))),
      getDocs(query(collection(db, "cashClosings"), orderBy("createdAt", "desc"), limit(1))), getDocs(query(collection(db, "students"), limit(2000))), getDocs(query(collectionGroup(db, "assessments"), limit(2000)))]);
    const pays = asData<Payment>(pay).filter(p => p.status === "registrado"), exps = asData<{ category: string; amountCents: number; status: string }>(ops).filter(x => x.status === "registrado");
    const enr = asData<{ enrollmentDate: string }>(allSt).map(x => x.enrollmentDate.slice(0, 7)); const sc = new Map<number, number[]>();
    asData<{ monthIndex: number; monthlyScore: number | null }>(asm).forEach(a => { if (typeof a.monthlyScore === "number") sc.set(a.monthIndex, [...(sc.get(a.monthIndex) ?? []), a.monthlyScore]); });
    setD({ students, teachers, groups, newEnr, repPend, income: byMonth(pays, months), pending: sumC(asData<Payment>(pend).filter(p => p.status === "registrado")), expenses: sumC(exps),
      cats: groupTotals(exps, x => x.category).map(([label, value]) => ({ label, value })), saldo: (closing.docs[0]?.data().figures?.availableCents as number | undefined) ?? null,
      growth: m12.map(m => ({ label: shortMonth(m), value: enr.filter(e => e <= m).length })), scores: [...sc].sort((a, b) => a[0] - b[0]).map(([k, v]) => ({ label: "Mes " + k, value: Math.round(avg(v) * 10) / 10 })) });
  } catch { setErr("No se pudieron cargar todos los indicadores."); } })(); }, []);
  if (!d) return <><Err t={err} />{!err && <p>Cargando…</p>}</>;
  const n = (k: string) => d[k] as number, inc = d.income as { label: string; value: number }[];
  return (<div className="space-y-4"><Err t={err} /><Grid>
    <Stat label="Alumnos activos" value={n("students")} /><Stat label="Maestros activos" value={n("teachers")} /><Stat label="Grupos activos" value={n("groups")} /><Stat label="Nuevas inscripciones del mes" value={n("newEnr")} />
    <Stat label="Ingresos del mes" value={formatMXN(inc[inc.length - 1].value)} hint="pagos de alumnos registrados" /><Stat label="Gastos operativos del mes" value={formatMXN(n("expenses"))} />
    <Stat label="Dinero pendiente de entrega" value={formatMXN(n("pending"))} hint="en manos de maestros" /><Stat label="Reportes por revisar" value={n("repPend")} />
    <Stat label="Saldo disponible" value={d.saldo === null ? "—" : formatMXN(d.saldo as number)} hint="según el último corte" /></Grid>
    <Charts><div className="card"><BarChart title="Ingresos mensuales" data={inc} fmt={short} /></div><div className="card"><BarChart title="Gastos operativos por categoría (mes)" data={d.cats as { label: string; value: number }[]} fmt={short} /></div>
      <div className="card"><LineChart title="Crecimiento de matrícula (acumulado)" data={d.growth as { label: string; value: number }[]} /></div><div className="card"><LineChart title="Rendimiento académico (promedio mensual, 0–10)" data={d.scores as { label: string; value: number }[]} /></div></Charts></div>);
}

function TeacherDash() {
  const { user } = useAuth(); const [d, setD] = useState<Record<string, unknown> | null>(null); const [err, setErr] = useState("");
  useEffect(() => { (async () => { try {
    const uid = user!.uid, [sts, grs, pays] = await Promise.all([list<Student>("students", where("teacherId", "==", uid)), list<Group>("groups", where("teacherId", "==", uid)), getDocs(query(collectionGroup(db, "payments"), where("teacherId", "==", uid)))]);
    const act = sts.filter(s => s.status === "activo"), gs = grs.filter(g => g.active), ids = gs.map(g => g.id).slice(0, 30);
    const lessons = ids.length ? await list<Lesson>("lessons", where("groupId", "in", ids)) : [];
    const upcoming = lessons.filter(l => l.status === "programada" && l.date >= todayIso()).sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? "")).slice(0, 5);
    const evalMonths = new Map<string, Set<number>>(); lessons.filter(l => l.type === "evaluacion" && l.status === "impartida").forEach(l => evalMonths.set(l.groupId, new Set([...(evalMonths.get(l.groupId) ?? []), l.monthIndex])));
    let present = 0, base = 0, pendingEval = 0;
    await Promise.all(act.slice(0, 40).map(async s => { // por alumno: asistencia y evaluaciones pendientes (hasta 40 alumnos)
      const [a, e] = await Promise.all([getDocs(collection(db, "students", s.id, "attendance")), getDocs(collection(db, "students", s.id, "assessments"))]);
      const st = a.docs.map(x => x.data().status as string); present += st.filter(x => x === "presente" || x === "retardo").length; base += st.length - st.filter(x => x === "justificada").length;
      const done = new Set(e.docs.map(x => x.data()).filter(x => typeof x.writtenScore === "number" && (typeof x.oralScore === "number" || x.single === true)).map(x => x.monthIndex as number));
      pendingEval += [...(evalMonths.get(s.groupId) ?? [])].filter(m => !done.has(m)).length; }));
    const ok = asData<Payment>(pays).filter(p => p.status === "registrado" && p.kind !== "ajuste_clase"), months = lastMonths(6);
    setD({ students: act.length, groups: gs.length, upcoming, gname: new Map(gs.map(g => [g.id, g.name])), att: base ? Math.round((present / base) * 100) : null, pendingEval, n: ok.length, total: sumC(ok),
      pending: sumC(ok.filter(p => p.handoffStatus === "pendiente")), chart: byMonth(ok, months) });
  } catch { setErr("No se pudieron cargar todos los indicadores."); } })(); }, []);
  if (!d) return <><Err t={err} />{!err && <p>Cargando…</p>}</>;
  const up = d.upcoming as Lesson[], gname = d.gname as Map<string, string>;
  return (<div className="space-y-4"><Err t={err} /><Grid><Stat label="Mis alumnos" value={d.students as number} /><Stat label="Mis grupos" value={d.groups as number} /><Stat label="Asistencia de mis alumnos" value={d.att === null ? "—" : d.att + "%"} />
    <Stat label="Evaluaciones pendientes" value={d.pendingEval as number} hint="exámenes del mes sin calificar" /><Stat label="Pagos registrados" value={`${d.n} · ${formatMXN(d.total as number)}`} /><Stat label="Dinero pendiente de entregar" value={formatMXN(d.pending as number)} /></Grid>
    <Charts><div className="card"><h3 className="mb-2 text-sm font-semibold text-brand">Próximas clases</h3>{up.length === 0 ? <p className="text-sm text-slate-500">No hay clases programadas próximas.</p> : <ul className="space-y-1 text-sm">{up.map(l => <li key={l.id} className="flex justify-between border-b py-1"><span>{showDate(l.date)} {l.time} · {gname.get(l.groupId)}</span><span className="text-slate-500">{l.topic || "Sin tema"}</span></li>)}</ul>}</div>
      <div className="card"><BarChart title="Mi cobranza por mes" data={d.chart as { label: string; value: number }[]} fmt={short} /></div></Charts></div>);
}

function AccountantDash() {
  const [d, setD] = useState<Record<string, unknown> | null>(null); const [err, setErr] = useState("");
  useEffect(() => { (async () => { try {
    const ms = monthStart(), months = lastMonths(6);
    const [pay, pend, hs, tp, ops, cl] = await Promise.all([getDocs(query(collectionGroup(db, "payments"), where("date", ">=", months[0] + "-01"), orderBy("date"))),
      getDocs(query(collectionGroup(db, "payments"), where("handoffStatus", "==", "pendiente"), where("date", ">=", "2000-01-01"))), getDocs(query(collection(db, "cashHandoffs"), where("confirmedDate", ">=", ms))),
      getDocs(query(collection(db, "teacherPayments"), where("status", "in", ["pendiente", "autorizado"]))), getDocs(query(collection(db, "operatingExpenses"), where("date", ">=", ms))),
      getDocs(query(collection(db, "cashClosings"), where("status", "in", ["abierto", "en_revision"])))]);
    const pays = asData<Payment>(pay).filter(p => p.status === "registrado"), exps = asData<{ category: string; amountCents: number; status: string }>(ops).filter(x => x.status === "registrado"), nom = asData<{ totalCents: number }>(tp);
    setD({ income: byMonth(pays, months), pending: sumC(asData<Payment>(pend).filter(p => p.status === "registrado")), confirmed: asData<{ receivedCents?: number; status: string }>(hs).filter(h => h.status !== "cancelado").reduce((a, h) => a + (h.receivedCents ?? 0), 0),
      nomN: nom.length, nomSum: nom.reduce((a, x) => a + x.totalCents, 0), expenses: sumC(exps), cats: groupTotals(exps, x => x.category).map(([label, value]) => ({ label, value })), closings: cl.size });
  } catch { setErr("No se pudieron cargar todos los indicadores."); } })(); }, []);
  if (!d) return <><Err t={err} />{!err && <p>Cargando…</p>}</>;
  const inc = d.income as { label: string; value: number }[];
  return (<div className="space-y-4"><Err t={err} /><Grid><Stat label="Ingresos del mes" value={formatMXN(inc[inc.length - 1].value)} hint="pagos de alumnos" /><Stat label="Dinero pendiente de recibir" value={formatMXN(d.pending as number)} hint="en manos de maestros" />
    <Stat label="Dinero confirmado este mes" value={formatMXN(d.confirmed as number)} /><Stat label="Nóminas pendientes" value={`${d.nomN} · ${formatMXN(d.nomSum as number)}`} /><Stat label="Gastos operativos del mes" value={formatMXN(d.expenses as number)} /><Stat label="Cortes abiertos" value={d.closings as number} /></Grid>
    <Charts><div className="card"><BarChart title="Ingresos mensuales" data={inc} fmt={short} /></div><div className="card"><BarChart title="Gastos por categoría (mes)" data={d.cats as { label: string; value: number }[]} fmt={short} /></div></Charts></div>);
}

function FamilyDash() {
  const { role, user } = useAuth(); const [sts, setSts] = useState<Student[] | null>(null); const [sel, setSel] = useState(""); const [d, setD] = useState<Record<string, unknown> | null>(null); const [err, setErr] = useState("");
  useEffect(() => { list<Student>("students", role === "padre" ? where("guardianUids", "array-contains", user!.uid) : where("userId", "==", user!.uid)).then(r => { setSts(r); if (r[0]) setSel(r[0].id); }).catch(() => { setErr("No se pudo cargar la información."); setSts([]); }); }, []);
  useEffect(() => { const s = sts?.find(x => x.id === sel); if (!s) return; setD(null); (async () => { try {
    const [ls0, att, asm, rep, pay] = await Promise.all([list<Lesson>("lessons", where("groupId", "==", s.groupId)), getDocs(collection(db, "students", s.id, "attendance")), getDocs(collection(db, "students", s.id, "assessments")),
      getDocs(query(collection(db, "students", s.id, "reports"), where("status", "==", "aprobado"))), role === "padre" ? getDocs(collection(db, "students", s.id, "payments")) : null]);
    const ls = ls0.filter(l => !l.forStudentId || l.forStudentId === s.id);
    const st = att.docs.map(x => x.data().status as string), base = st.length - st.filter(x => x === "justificada").length;
    const sc = asData<{ monthIndex: number; monthlyScore: number | null }>(asm).filter(a => typeof a.monthlyScore === "number").sort((a, b) => a.monthIndex - b.monthIndex);
    const pays = pay ? asData<Payment>(pay).filter(p => p.status === "registrado") : null;
    setD({ up: ls.filter(l => l.status === "programada" && l.date >= todayIso()).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3), prog: progress(ls), att: base ? Math.round(((st.filter(x => x === "presente" || x === "retardo").length) / base) * 100) : null,
      last: sc.length ? sc[sc.length - 1].monthlyScore : null, scores: sc.map(a => ({ label: "Mes " + a.monthIndex, value: a.monthlyScore as number })), reports: rep.size, paid: pays ? sumC(pays) : null, nPays: pays?.length ?? 0 });
  } catch { setErr("No se pudo cargar el panel."); } })(); }, [sel, sts]);
  if (sts === null) return <p>Cargando…</p>;
  if (!sts.length) return <><Err t={err} /><div className="card text-sm text-slate-600">Todavía no hay un alumno vinculado a tu cuenta. Pide a la academia que lo vincule.</div></>;
  return (<div className="space-y-4"><Err t={err} />{sts.length > 1 && <select className="input max-w-xs" value={sel} onChange={e => setSel(e.target.value)} aria-label="Elegir hijo">{sts.map(s => <option key={s.id} value={s.id}>{s.fullName}</option>)}</select>}
    {!d ? <p>Cargando…</p> : <><Grid><div className="card"><div className="text-sm text-slate-500">Progreso anual</div><div className="mt-1 text-2xl font-bold text-brand">{(d.prog as { pct: number }).pct}%</div><div className="mt-2 h-2 rounded bg-mist"><div className="h-2 rounded bg-gold" style={{ width: `${(d.prog as { pct: number }).pct}%` }} /></div></div>
      <Stat label="Asistencia" value={d.att === null ? "—" : d.att + "%"} /><Stat label="Última calificación mensual" value={d.last === null ? "—" : (d.last as number).toFixed(1)} /><Stat label="Reportes disponibles" value={d.reports as number} />
      {role === "padre" && <Stat label="Historial de pagos" value={`${d.nPays} · ${formatMXN(d.paid as number)}`} />}</Grid>
      <Charts><div className="card"><h3 className="mb-2 text-sm font-semibold text-brand">Próximas clases</h3>{(d.up as Lesson[]).length === 0 ? <p className="text-sm text-slate-500">No hay clases próximas programadas.</p> : <ul className="space-y-1 text-sm">{(d.up as Lesson[]).map(l => <li key={l.id} className="flex justify-between border-b py-1"><span>{formatDate(new Date(l.date + "T00:00:00"))} {l.time}</span><span className="text-slate-500">{l.topic || "Por definir"}</span></li>)}</ul>}</div>
        <div className="card"><LineChart title="Calificación mensual (0–10)" data={d.scores as { label: string; value: number }[]} fmt={n => n.toFixed(1)} /></div></Charts></>}</div>);
}

export default function Dashboard() {
  const { role, user } = useAuth();
  return (<div className="space-y-4"><h1 className="text-2xl font-bold text-brand">Bienvenido, {user?.displayName ?? user?.email}</h1>
    {(role === "admin" || role === "directora") && <AdminDash />}{role === "maestro" && <TeacherDash />}{role === "contador" && <AccountantDash />}{(role === "padre" || role === "alumno") && <FamilyDash />}</div>);
}
