// Cálculos puros del calendario académico (sin dependencias: se prueban con `npm test`).
export type LType = "normal" | "cultural" | "evaluacion";
// Estructura del mes de cada programa: «ingles» = 4 semanas (2 de clase, 1 cultural, 1 de evaluación escrito + oral);
// «continuo» (computación) = todas las clases normales y una sola evaluación práctica al final del mes.
export type PlanKind = "ingles" | "continuo";
export const PLAN_KIND: Record<PlanKind, string> = { ingles: "Inglés: semanas de clase, 1 cultural y 1 de evaluación (escrito y oral)", continuo: "Computación: todas las clases normales y 1 evaluación al mes" };
export interface PlanItem { seq: number; monthIndex: number; week: number; type: LType; evalKind?: "escrito" | "oral" | "ambos" | "práctica"; date: string }

// Fecha local AAAA-MM-DD (sin desfases de zona horaria).
export const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function age(iso: string, today: Date = new Date()) {
  const b = new Date(iso + "T00:00:00"); let a = today.getFullYear() - b.getFullYear();
  if (today.getMonth() < b.getMonth() || (today.getMonth() === b.getMonth() && today.getDate() < b.getDate())) a--;
  return a;
}
export function addMonths(iso: string, m: number) { const d = new Date(iso + "T00:00:00"); d.setMonth(d.getMonth() + m); return isoDate(d); }

// Cada mes = 4 semanas x 2 clases: sem 1-2 normales (4), sem 3 cultural (2), sem 4 evaluación (escrito + oral).
export function buildPlan(startIso: string, wd: [number, number], months: number, kind: PlanKind = "ingles"): PlanItem[] {
  const start = new Date(startIso + "T00:00:00"); const out: PlanItem[] = [];
  for (let m = 1; m <= months; m++) for (let c = 1; c <= 8; c++) {
    const week = Math.ceil(c / 2); const d = new Date(start);
    d.setDate(start.getDate() + ((m - 1) * 4 + (week - 1)) * 7 + ((wd[(c - 1) % 2] - start.getDay() + 7) % 7));
    let type: LType = c <= 4 ? "normal" : c <= 6 ? "cultural" : "evaluacion"; let evalKind: PlanItem["evalKind"] = c >= 7 ? (c === 7 ? "escrito" : "oral") : undefined;
    if (kind === "continuo") { type = c === 8 ? "evaluacion" : "normal"; evalKind = c === 8 ? "práctica" : undefined; }
    out.push({ seq: (m - 1) * 8 + c, monthIndex: m, week, type, ...(evalKind ? { evalKind } : {}), date: isoDate(d) });
  }
  return out;
}
// Avance = clases impartidas / clases planeadas (las canceladas no cuentan).
export function progress(ls: { status: string }[]) {
  const planned = ls.filter(l => l.status !== "cancelada").length, done = ls.filter(l => l.status === "impartida").length;
  return { planned, done, pct: planned ? Math.round((done / planned) * 100) : 0 };
}

// ---- Alumnos individuales: horario propio, con clases de fin de semana y/o entre semana ----
export interface Slot { weekday: number; type: "S" | "F"; time?: string }   // weekday: 0 = domingo … 6 = sábado; S = entre semana, F = fin de semana
export interface IndItem extends PlanItem { slot: number; modality: "S" | "F" }

// Plan anual individual: n clases por semana, cada una con su día y su tipo. Con 2 clases por semana queda igual que el plan de grupo
// (4 normales, 2 culturales y 2 de evaluación al mes). Con 1 clase por semana la evaluación del mes es una sola clase (escrito y oral).
export function buildIndividualPlan(startIso: string, slots: Slot[], months: number, kind: PlanKind = "ingles"): IndItem[] {
  const start = new Date(startIso + "T00:00:00"), n = slots.length, out: IndItem[] = []; let seq = 0;
  const order = slots.map((s, i) => ({ ...s, i, off: (s.weekday - start.getDay() + 7) % 7 })).sort((a, b) => a.off - b.off || a.i - b.i);
  for (let m = 1; m <= months; m++) for (let w = 1; w <= 4; w++) order.forEach((s, k) => {
    const d = new Date(start); d.setDate(start.getDate() + ((m - 1) * 4 + (w - 1)) * 7 + s.off);
    let type: LType = w <= 2 ? "normal" : w === 3 ? "cultural" : "evaluacion"; let evalKind: PlanItem["evalKind"];
    if (kind === "continuo") { type = w === 4 && k === n - 1 ? "evaluacion" : "normal"; evalKind = type === "evaluacion" ? "práctica" : undefined; }
    else if (w === 4) { if (n === 1) evalKind = "ambos"; else if (k === 0) evalKind = "escrito"; else if (k === 1) evalKind = "oral"; else type = "normal"; }
    out.push({ seq: ++seq, monthIndex: m, week: w, type, ...(evalKind ? { evalKind } : {}), date: isoDate(d), slot: s.i, modality: s.type });
  });
  return out;
}
// Descompone un monto en clases entre semana (S) y fin de semana (F): S·pS + F·pF = monto. Devuelve la única solución, o null si hay ninguna o varias.
export function splitAmount(amountCents: number, pS: number, pF: number, allowS = true, allowF = true): { S: number; F: number } | null {
  const sols: { S: number; F: number }[] = [], maxS = allowS && pS > 0 ? Math.min(60, Math.floor(amountCents / pS)) : 0;
  for (let a = 0; a <= maxS; a++) {
    const rest = amountCents - a * pS;
    if (!allowF || pF <= 0) { if (rest === 0) sols.push({ S: a, F: 0 }); continue; }
    if (rest % pF === 0 && rest / pF <= 60) sols.push({ S: a, F: rest / pF });
  }
  return sols.length === 1 ? sols[0] : null;
}
// Costo semanal de un horario: suma el precio por clase de cada tipo.
export const weeklyCost = (slots: Slot[], perClass: { S: number; F: number }) => slots.reduce((a, s) => a + perClass[s.type], 0);

// Semana de lunes a domingo que contiene la fecha, y suma de días (para el horario del maestro).
export function weekBounds(iso: string): [string, string] { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); const a = isoDate(d); d.setDate(d.getDate() + 6); return [a, isoDate(d)]; }
export function addDays(iso: string, n: number) { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return isoDate(d); }

// Igual que TYPE_DAYS de las funciones: entre semana = lunes a jueves; fin de semana = viernes, sábado y domingo.
export const TYPE_DAYS: Record<"S" | "F", number[]> = { S: [1, 2, 3, 4], F: [5, 6, 0] };
export const isTypeDay = (iso: string, t: "S" | "F") => TYPE_DAYS[t].includes(new Date(iso + "T00:00:00").getDay());

// Igual que bookSplit de las funciones (lo usa la pantalla para mostrar cuánto se paga).
export const bookSplit = (balanceCents: number, priceCents: number, useCredit = true) => { const credit = useCredit ? Math.min(Math.max(0, balanceCents), priceCents) : 0; return { credit, pay: priceCents - credit }; };

// ---- Corte, saldo inicial y estado de pago de cada clase ----
export type Freq = "semanal" | "quincenal" | "mensual";
export const FREQ: Record<Freq, string> = { semanal: "Cada semana (7 días)", quincenal: "Cada quincena (15 días)", mensual: "Cada mes" };
// Periodo de corte que contiene la fecha `today`: arranca en `cutoff` y se repite según la frecuencia. Antes del corte no hay periodo (todo es histórico).
export function cutoffPeriod(cutoff: string, freq: Freq, today: string): { start: string; end: string; next: string } | null {
  if (!cutoff || today < cutoff) return null;
  let start = cutoff;
  const step = (s: string) => freq === "mensual" ? addMonths(s, 1) : addDays(s, freq === "semanal" ? 7 : 15);
  for (let i = 0; i < 2000; i++) { const nx = step(start); if (nx > today) return { start, end: addDays(nx, -1), next: nx }; start = nx; }
  return null;
}

export type PayState = "historica" | "sin_pago" | "pagada" | "entregada" | "confirmada";
export const PAY_STATE: Record<PayState, string> = {
  historica: "Histórica (pagada y entregada antes del corte)", sin_pago: "Sin pagar", pagada: "Pagada · en manos del maestro",
  entregada: "Entregada · falta confirmar el contador", confirmada: "Confirmada por el contador" };
export interface PayIn { date: string; status: string; classesCovered?: number; handoffStatus?: string }
// Asigna las clases (sin canceladas, en orden de fecha) a lo ya pagado. Clases anteriores al corte = histórico. Desde el corte, primero las clases
// que el admin marcó como «ya pagadas y entregadas» (saldo inicial) y luego los pagos registrados, en orden de fecha. Los ajustes negativos quitan las últimas.
export function lessonPayStates(lessons: { id: string; date: string; seq: number; status: string }[], opts: { cutoff?: string; openingClasses?: number; payments: PayIn[] }): Map<string, PayState> {
  const out = new Map<string, PayState>(); const cut = opts.cutoff ?? "";
  const ls = lessons.filter(l => l.status !== "cancelada").sort((a, b) => a.date.localeCompare(b.date) || a.seq - b.seq);
  const slots: PayState[] = Array.from({ length: Math.max(0, Math.floor(opts.openingClasses ?? 0)) }, () => "historica" as PayState);
  const stateOf = (h?: string): PayState => h === "confirmado" ? "confirmada" : h === "entregado" || h === "diferencia" || h === "incluido" ? "entregada" : "pagada";
  let negative = 0;
  for (const p of [...opts.payments].filter(x => x.status === "registrado").sort((a, b) => a.date.localeCompare(b.date))) {
    const n = Math.trunc(p.classesCovered ?? 0); if (n < 0) negative += -n; else for (let i = 0; i < n; i++) slots.push(stateOf(p.handoffStatus));
  }
  slots.length = Math.max(0, slots.length - negative);
  let k = 0;
  for (const l of ls) out.set(l.id, cut && l.date < cut ? "historica" : (slots[k++] ?? "sin_pago"));
  return out;
}
