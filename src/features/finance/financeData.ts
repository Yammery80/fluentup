export type Method = "efectivo" | "transferencia";
export const METHOD: Record<Method, string> = { efectivo: "Efectivo", transferencia: "Transferencia" };
export const CONCEPT = { colegiatura: "Colegiatura", inscripcion: "Inscripción", material: "Material", otro: "Otro" } as const;
export const ECONCEPT = { impresiones: "Impresiones", material: "Material didáctico", evaluaciones: "Evaluaciones", otros: "Otros" } as const;
export const HANDOFF = { pendiente: "Pendiente de entrega", incluido: "En entrega", entregado: "Entregado", confirmado: "Confirmado", diferencia: "Con diferencia" } as const;
export interface Payment {
  id: string; folio: string; studentId: string; studentName: string; groupName: string; teacherId: string; teacherName: string; date: string; periodLabel: string;
  concept: keyof typeof CONCEPT; amountCents: number; method: Method; payerName: string; receiverName: string; transferRef: string | null; notes: string;
  status: "registrado" | "cancelado"; handoffStatus: keyof typeof HANDOFF; cancelReason?: string;
  kind?: string; classesCovered?: number; classesS?: number; classesF?: number; graduationCents?: number; teacherShareCents?: number; teacherPaymentId?: string; modality?: Mod | "M"; rulesVersion?: number;
}
export interface Expense {
  id: string; studentId: string; studentName: string; teacherId: string; date: string; concept: keyof typeof ECONCEPT; amountCents: number;
  ticketNumber: string | null; notes: string; receiptPath: string | null; status: "registrado" | "cancelado"; cancelReason?: string;
}
// Los cancelados nunca suman.
export const sum = (r: { amountCents: number; status: string }[]) => r.filter(x => x.status === "registrado").reduce((a, x) => a + x.amountCents, 0);
export const weekLabel = (iso: string) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return "Semana del " + d.toLocaleDateString("es-MX", { day: "2-digit", month: "2-digit", year: "numeric" }); };
export const monthLabel = (iso: string) => iso.slice(5, 7) + "/" + iso.slice(0, 4);
export function groupTotals<T extends { amountCents: number; status: string }>(rows: T[], key: (r: T) => string) {
  const m = new Map<string, number>(); rows.filter(r => r.status === "registrado").forEach(r => m.set(key(r), (m.get(key(r)) ?? 0) + r.amountCents));
  return [...m].sort((a, b) => a[0].localeCompare(b[0]));
}
export function downloadCsv(name: string, header: string[], rows: (string | number)[][]) {
  // Un texto que empiece con = + - @ se interpretaría como fórmula en Excel: se neutraliza con un apóstrofo (los números con signo no se tocan).
  const safe = (v: string | number) => { const t = String(v); return typeof v === "string" && /^[=+\-@\t\r]/.test(t) && !/^-?\d+(\.\d+)?$/.test(t) ? "'" + t : t; };
  const esc = (v: string | number) => `"${safe(v).replace(/"/g, '""')}"`;
  const blob = new Blob(["\ufeff" + [header, ...rows].map(r => r.map(esc).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href);
}

export type Mod = "S" | "F"; // S = entre semana, F = fin de semana
export interface RuleItem { key: string; label: string; kind: "perClass"; cents: Record<Mod, number>; beneficiary?: string }
export interface FinRules { version: number; classPriceCents: Record<Mod, number>; items: RuleItem[] }
export interface HandoffItem { studentId: string; id: string; folio: string; amountCents: number; method: Method; classes: number; modality: Mod | "M"; classesS?: number; classesF?: number }
export type HStatus = "entregado" | "confirmado" | "diferencia" | "cancelado";
export const HSTATUS: Record<HStatus, string> = { entregado: "Entregado · falta confirmar", confirmado: "Confirmado", diferencia: "Con diferencia", cancelado: "Cancelado" };
export interface Handoff {
  id: string; folio: string; teacherId: string; teacherName: string; date: string; payments: HandoffItem[]; count: number; totalCents: number; cashCents: number; transferCents: number;
  weekdayClasses: number; weekdayCents: number; weekendClasses: number; weekendCents: number; status: HStatus; note: string;
  receivedCashCents?: number; receivedTransferCents?: number; differenceCents?: number; confirmNote?: string; cancelReason?: string; createdAt?: { toMillis(): number };
}
// Flujo del dinero calculado SOLO desde los pagos (una sola fuente): nunca se suma pago + entrega.
export function flow(pays: Payment[]) {
  const ok = pays.filter(p => p.status === "registrado"), by = (h: Payment["handoffStatus"]) => sum(ok.filter(p => p.handoffStatus === h));
  return { cobranza: sum(ok), pendiente: by("pendiente"), porConfirmar: by("entregado"), confirmado: by("confirmado"), diferencia: by("diferencia") };
}

export type Figures = Record<string, number>;
export interface Closing { id: string; folio: string; type: "diario" | "semanal" | "mensual" | "anual"; periodStart: string; periodEnd: string; status: "abierto" | "en_revision" | "cerrado"; figures: Figures; notes: string; statusNote?: string }
export const CSTATUS = { abierto: "Abierto", en_revision: "En revisión", cerrado: "Cerrado" } as const;
// Filas del corte: se usan igual en pantalla, PDF y CSV. [etiqueta, centavos | null (encabezado), resaltado]
export function closingRows(f: Figures): [string, number | null, boolean?][] {
  return [
    ["Saldo inicial", null], ["   Efectivo", f.initialCash], ["   Banco / transferencias", f.initialBank],
    ["Pagos de alumnos (por fecha de pago)", null], ["   Total de pagos de estudiantes", f.studentPaymentsCents], ["   Cobranza en efectivo", f.studentPaymentsCash], ["   Cobranza por transferencia", f.studentPaymentsTransfer],
    ["Conciliación con maestros", null], ["   Dinero pendiente de entrega (en manos de maestros)", f.pendingHandoffCents], ["   Dinero confirmado por el contador", f.receivedTotal], ["      en efectivo", f.receivedCash], ["      por transferencia", f.receivedTransfer], ["   Diferencias de conciliación", f.differencesCents],
    ["Egresos pagados", null], ["   Gastos operativos", f.operatingCash + f.operatingTransfer], ["   Pagos a maestros", f.teacherCash + f.teacherTransfer], ["   Otros egresos (entregas de distribución y egresos extraordinarios)", f.otherExpensesCents],
    ["Movimientos extraordinarios", null], ["   Ingresos extraordinarios", f.extraIncomeCash + f.extraIncomeBank], ["   Ajustes (con signo)", f.adjustmentCash + f.adjustmentBank],
    ["Saldo", null], ["   Saldo final en efectivo", f.finalCash], ["   Saldo final en banco / transferencias", f.finalBank], ["SALDO DISPONIBLE", f.availableCents, true],
  ];
}
