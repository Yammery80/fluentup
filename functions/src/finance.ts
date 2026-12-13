// Cálculos financieros PUROS (sin Firebase): los usan las Cloud Functions y se prueban con `npm test`.
// Todo el dinero va en centavos enteros.
import { FinRules, Mod } from "./rules";

export interface Part { classes: number; ruleCents: number; calculatedCents: number }
export interface DLine { key: string; label: string; beneficiary: string; S: Part; F: Part; calculatedCents: number; deliveredCents: number; status: string }
export interface PayLike {
  id: string; studentId: string; status: string; amountCents: number; method?: string; modality?: string; classesCovered?: number; rulesVersion?: number;
  classesS?: number; classesF?: number; teacherShareByType?: { S?: number; F?: number };
  teacherShareCents?: number; teacherPaymentId?: string; handoffStatus?: string;
}
const modOf = (p: { modality?: string }): Mod => (p.modality === "S" ? "S" : "F");
export const itemCents = (rules: FinRules, key: string, m: Mod) => rules.items.find(i => i.key === key)?.cents[m] ?? 0;
// Pagos anteriores al Bloque 7 no traen las clases guardadas: se infieren del monto.
export const classesOf = (p: PayLike, rules: FinRules) => typeof p.classesCovered === "number" ? p.classesCovered : Math.floor(p.amountCents / rules.classPriceCents[modOf(p)]);
// Clases del pago por tipo (S = entre semana, F = fin de semana). Pagos anteriores traen una sola modalidad.
export function classSplit(p: PayLike, rules: FinRules): Record<Mod, number> {
  if (typeof p.classesS === "number" || typeof p.classesF === "number") return { S: p.classesS ?? 0, F: p.classesF ?? 0 };
  const m = modOf(p), c = classesOf(p, rules);
  return m === "S" ? { S: c, F: 0 } : { S: 0, F: c };
}
// Monto del pago por tipo de clase: en un pago mixto, lo de entre semana vale lo que cuestan sus clases y el resto es de fin de semana.
export function amountByType(p: PayLike, rules: FinRules): Record<Mod, number> {
  const sp = classSplit(p, rules);
  if (sp.S > 0 && sp.F > 0) { const a = Math.min(p.amountCents, sp.S * rules.classPriceCents.S); return { S: a, F: p.amountCents - a }; }
  const m: Mod = sp.S > 0 ? "S" : sp.F > 0 ? "F" : modOf(p);
  return { S: m === "S" ? p.amountCents : 0, F: m === "F" ? p.amountCents : 0 };
}
export const graduationFor = (classes: number, rules: FinRules, m: Mod) => classes * itemCents(rules, "graduacion", m);
export const teacherShareFor = (classes: number, rules: FinRules, m: Mod) => classes * itemCents(rules, "maestros", m);

// Pago a maestros: cada pago de alumno se liquida una sola vez (teacherPaymentId) y los cancelados no cuentan.
export function summarizeTeacherPay(pays: PayLike[], rules: FinRules) {
  const out = { S: { classes: 0, cents: 0 }, F: { classes: 0, cents: 0 }, refs: [] as { studentId: string; id: string }[] };
  for (const p of pays) {
    if (p.status !== "registrado" || p.teacherPaymentId) continue;
    const sp = classSplit(p, rules); out.S.classes += sp.S; out.F.classes += sp.F; out.refs.push({ studentId: p.studentId, id: p.id });
    if (p.teacherShareByType) { out.S.cents += p.teacherShareByType.S ?? 0; out.F.cents += p.teacherShareByType.F ?? 0; }
    else if (typeof p.teacherShareCents === "number") out[modOf(p)].cents += p.teacherShareCents;   // pagos anteriores: una sola modalidad
    else { out.S.cents += teacherShareFor(sp.S, rules, "S"); out.F.cents += teacherShareFor(sp.F, rules, "F"); }
  }
  return out;
}

// Distribución: cada pago se reparte con las reglas de SU versión, así un cambio de reglas no altera lo ya calculado.
export function buildDistributionLines(pays: PayLike[], byVer: Map<number, FinRules>, latest: FinRules, bookCreditCents = 0) {
  const base = { S: { classes: 0, receivedCents: 0 }, F: { classes: 0, receivedCents: 0 } };
  const acc = new Map<string, DLine>();
  const line = (key: string, label: string, ben: string, rc: Record<Mod, number>) => {
    let l = acc.get(key);
    if (!l) { l = { key, label, beneficiary: ben, S: { classes: 0, ruleCents: rc.S, calculatedCents: 0 }, F: { classes: 0, ruleCents: rc.F, calculatedCents: 0 }, calculatedCents: 0, deliveredCents: 0, status: "asignado" }; acc.set(key, l); }
    return l;
  };
  latest.items.forEach(i => line(i.key, i.label, i.beneficiary ?? "", i.cents));
  const refs: { studentId: string; id: string }[] = []; let receivedTotal = 0;
  for (const p of pays) {
    const sp = classSplit(p, latest), r = byVer.get(typeof p.rulesVersion === "number" ? p.rulesVersion : latest.version) ?? latest;
    receivedTotal += p.amountCents; refs.push({ studentId: p.studentId, id: p.id });
    const at = amountByType(p, latest); base.S.receivedCents += at.S; base.F.receivedCents += at.F;
    base.S.classes += sp.S; base.F.classes += sp.F;
    r.items.forEach(i => { const l = line(i.key, i.label, i.beneficiary ?? "", i.cents); for (const m of ["S", "F"] as const) { l[m].classes += sp[m]; l[m].calculatedCents += sp[m] * i.cents[m]; } });
  }
  let lines = [...acc.values()].map(l => ({ ...l, calculatedCents: l.S.calculatedCents + l.F.calculatedCents }));
  // Libros comprados con saldo de impresiones: ese dinero pasa de «Impresiones» a «Venta de libros» (el total asignado no cambia).
  if (bookCreditCents > 0 && lines.some(l => l.key === "impresiones")) {
    lines = lines.map(l => l.key === "impresiones" ? { ...l, calculatedCents: l.calculatedCents - bookCreditCents } : l);
    lines.push({ key: "venta_libros", label: "Venta de libros (con saldo de impresiones)", beneficiary: "", S: { classes: 0, ruleCents: 0, calculatedCents: 0 }, F: { classes: 0, ruleCents: 0, calculatedCents: 0 }, calculatedCents: bookCreditCents, deliveredCents: 0, status: "asignado" });
  }
  const receivedCents = receivedTotal, allocatedCents = lines.reduce((a, l) => a + l.calculatedCents, 0);
  return { base, lines, receivedCents, allocatedCents, unallocatedCents: receivedCents - allocatedCents, refs };
}

// Entrega al contador: el total sale de los pagos incluidos (nunca se suman pagos y entregas). Un pago mixto aporta a ambos tipos.
export interface HandoffItemLike { amountCents: number; method: string; classes?: number; modality?: string; classesS?: number; classesF?: number; centsS?: number; centsF?: number }
export function handoffTotals(items: HandoffItemLike[]) {
  const n = items.map(i => ({ method: i.method, amount: i.amountCents,
    cs: i.classesS ?? (i.modality === "S" ? i.classes ?? 0 : 0), cf: i.classesF ?? (i.modality === "F" ? i.classes ?? 0 : 0),
    ms: i.centsS ?? (i.modality === "S" ? i.amountCents : 0), mf: i.centsF ?? (i.modality === "F" ? i.amountCents : 0) }));
  const t = (f: (x: typeof n[number]) => number, only?: string) => n.filter(x => !only || x.method === only).reduce((a, x) => a + f(x), 0);
  return { totalCents: t(x => x.amount), cashCents: t(x => x.amount, "efectivo"), transferCents: t(x => x.amount, "transferencia"),
    weekdayClasses: t(x => x.cs), weekdayCents: t(x => x.ms), weekendClasses: t(x => x.cf), weekendCents: t(x => x.mf) };
}

export interface ClosingInput {
  payments: { amountCents: number; method?: string; status: string; handoffStatus?: string }[];
  handoffs: { status: string; receivedCashCents?: number; receivedTransferCents?: number; differenceCents?: number }[];
  operating: { status: string; method?: string; amountCents: number }[];
  teacherPayments: { status: string; method?: string; totalCents: number }[];
  payouts: { method?: string; amountCents: number }[];
  movements: { kind: string; account: string; amountCents: number }[];
  initialCash: number; initialBank: number;
}
// Corte de caja. Efectivo y banco por separado. El dinero pendiente de entrega NO entra al saldo (aún lo tienen los maestros).
export function closingFigures(i: ClosingInput): Record<string, number> {
  const sum = <T,>(a: T[], f: (x: T) => boolean, g: (x: T) => number) => a.filter(f).reduce((t, x) => t + g(x), 0);
  const pays = i.payments.filter(p => p.status === "registrado"), hs = i.handoffs.filter(h => h.status === "confirmado" || h.status === "diferencia");
  const ops = i.operating.filter(x => x.status === "registrado"), tps = i.teacherPayments.filter(x => x.status === "pagado");
  const mv = (k: string, acct: string) => sum(i.movements, x => x.kind === k && x.account === acct, x => x.amountCents);
  const f: Record<string, number> = {
    studentPaymentsCents: sum(pays, () => true, x => x.amountCents), studentPaymentsCash: sum(pays, x => x.method === "efectivo", x => x.amountCents), studentPaymentsTransfer: sum(pays, x => x.method === "transferencia", x => x.amountCents),
    pendingHandoffCents: sum(pays, x => x.handoffStatus === "pendiente", x => x.amountCents),
    receivedCash: sum(hs, () => true, x => x.receivedCashCents ?? 0), receivedTransfer: sum(hs, () => true, x => x.receivedTransferCents ?? 0), differencesCents: sum(hs, x => x.status === "diferencia", x => x.differenceCents ?? 0),
    operatingCash: sum(ops, x => x.method === "efectivo", x => x.amountCents), operatingTransfer: sum(ops, x => x.method === "transferencia", x => x.amountCents),
    teacherCash: sum(tps, x => x.method === "efectivo", x => x.totalCents), teacherTransfer: sum(tps, x => x.method === "transferencia", x => x.totalCents),
    distributionCash: sum(i.payouts, x => x.method === "efectivo", x => x.amountCents), distributionTransfer: sum(i.payouts, x => x.method === "transferencia", x => x.amountCents),
    extraIncomeCash: mv("ingreso", "efectivo"), extraIncomeBank: mv("ingreso", "banco"), extraExpenseCash: mv("egreso", "efectivo"), extraExpenseBank: mv("egreso", "banco"),
    adjustmentCash: mv("ajuste", "efectivo"), adjustmentBank: mv("ajuste", "banco"), initialCash: i.initialCash, initialBank: i.initialBank,
  };
  f.receivedTotal = f.receivedCash + f.receivedTransfer;
  f.otherExpensesCents = f.distributionCash + f.distributionTransfer + f.extraExpenseCash + f.extraExpenseBank;
  f.finalCash = f.initialCash + f.receivedCash + f.extraIncomeCash + f.adjustmentCash - f.operatingCash - f.teacherCash - f.distributionCash - f.extraExpenseCash;
  f.finalBank = f.initialBank + f.receivedTransfer + f.extraIncomeBank + f.adjustmentBank - f.operatingTransfer - f.teacherTransfer - f.distributionTransfer - f.extraExpenseBank;
  f.availableCents = f.finalCash + f.finalBank;
  return f;
}

// Presupuesto de impresiones de un alumno: clases pagadas (netas de cancelaciones) × lo que la regla de su fecha asigna a «Impresiones».
export function printingBudget(pays: PayLike[], byVer: Map<number, FinRules>, latest: FinRules) {
  return pays.filter(p => p.status === "registrado").reduce((a, p) => {
    const r = byVer.get(typeof p.rulesVersion === "number" ? p.rulesVersion : latest.version) ?? latest, sp = classSplit(p, latest);
    return a + sp.S * itemCents(r, "impresiones", "S") + sp.F * itemCents(r, "impresiones", "F");
  }, 0);
}
// Compra de un libro: el saldo cubre hasta el precio y el resto se paga por transferencia o PayPal.
export const bookSplit = (balanceCents: number, priceCents: number, useCredit = true) => { const credit = useCredit ? Math.min(Math.max(0, balanceCents), priceCents) : 0; return { credit, pay: priceCents - credit }; };
