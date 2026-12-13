// Pruebas de los cálculos financieros. Ejecuta: npm test
const test = require("node:test"), assert = require("node:assert/strict");
const { DEFAULT_RULES, sumItems } = require("../../.tests-build/functions/src/rules.js");
const F = require("../../.tests-build/functions/src/finance.js");

const pay = (o) => ({ id: "p" + Math.random().toString(36).slice(2), studentId: "s1", status: "registrado", method: "efectivo", modality: "F", classesCovered: 1, amountCents: 12500, handoffStatus: "confirmado", teacherShareCents: 2500, rulesVersion: 0, ...o });
const latest = DEFAULT_RULES, byVer = new Map([[0, DEFAULT_RULES]]);
const line = (r, k) => r.lines.find(l => l.key === k);

test("las reglas predeterminadas suman el precio de cada clase ($150 entre semana, $125 fin de semana)", () => {
  assert.equal(sumItems(DEFAULT_RULES, "S"), 15000); assert.equal(sumItems(DEFAULT_RULES, "F"), 12500);
  assert.equal(DEFAULT_RULES.classPriceCents.S, 15000); assert.equal(DEFAULT_RULES.classPriceCents.F, 12500);
});
test("graduación: $5 por clase y la parte del maestro: $25 por alumno y clase", () => {
  assert.equal(F.graduationFor(1, DEFAULT_RULES, "F"), 500); assert.equal(F.graduationFor(2, DEFAULT_RULES, "S"), 1000);
  assert.equal(F.teacherShareFor(1, DEFAULT_RULES, "F"), 2500); assert.equal(F.teacherShareFor(4, DEFAULT_RULES, "S"), 10000);
  assert.equal(F.graduationFor(0, DEFAULT_RULES, "F"), 0);
});
test("ejemplo del documento: 4 pagos de $125 son $500 de cobranza, no $1,000", () => {
  const items = Array.from({ length: 4 }, () => ({ amountCents: 12500, method: "efectivo", classes: 1, modality: "F" }));
  const t = F.handoffTotals(items);
  assert.equal(t.totalCents, 50000); assert.equal(t.cashCents, 50000); assert.equal(t.transferCents, 0); assert.equal(t.weekendClasses, 4); assert.equal(t.weekdayClasses, 0);
});
test("entrega mixta: separa efectivo y transferencia y clases por modalidad", () => {
  const t = F.handoffTotals([{ amountCents: 15000, method: "transferencia", classes: 1, modality: "S" }, { amountCents: 25000, method: "efectivo", classes: 2, modality: "F" }]);
  assert.deepEqual([t.totalCents, t.cashCents, t.transferCents, t.weekdayClasses, t.weekendClasses, t.weekdayCents, t.weekendCents], [40000, 25000, 15000, 1, 2, 15000, 25000]);
});
test("distribución de 4 pagos de $125 (fin de semana): todo asignado, nada por asignar", () => {
  const r = F.buildDistributionLines(Array.from({ length: 4 }, () => pay()), byVer, latest);
  assert.equal(r.receivedCents, 50000); assert.equal(r.allocatedCents, 50000); assert.equal(r.unallocatedCents, 0);
  assert.equal(line(r, "graduacion").calculatedCents, 2000); assert.equal(line(r, "maestros").calculatedCents, 10000); assert.equal(line(r, "renta").calculatedCents, 4000);
  assert.equal(r.base.F.classes, 4); assert.equal(r.refs.length, 4);
});
test("distribución de una clase entre semana ($150) con las reglas de esa modalidad", () => {
  const r = F.buildDistributionLines([pay({ modality: "S", amountCents: 15000 })], byVer, latest);
  assert.equal(r.allocatedCents, 15000); assert.equal(line(r, "renta").calculatedCents, 1500); assert.equal(line(r, "material_aula").calculatedCents, 2500);
});
test("un abono parcial (0 clases) queda 'por asignar' y no reparte dinero", () => {
  const r = F.buildDistributionLines([pay({ classesCovered: 0, amountCents: 6000 })], byVer, latest);
  assert.equal(r.allocatedCents, 0); assert.equal(r.unallocatedCents, 6000);
});
test("cada pago se reparte con la versión de reglas con la que se registró", () => {
  const v1 = { ...DEFAULT_RULES, version: 1, items: DEFAULT_RULES.items.map(i => i.key === "graduacion" ? { ...i, cents: { S: 1000, F: 1000 } } : i.key === "fondo_crecimiento" ? { ...i, cents: { S: 0, F: 0 } } : i) };
  assert.equal(sumItems(v1, "F"), 12500 + 500 - 500);
  const r = F.buildDistributionLines([pay({ rulesVersion: 1 }), pay({ rulesVersion: 0 })], new Map([[0, DEFAULT_RULES], [1, v1]]), { ...v1 });
  assert.equal(line(r, "graduacion").calculatedCents, 1000 + 500);   // el pago v1 aporta $10; el v0 conserva $5
  assert.equal(line(r, "fondo_crecimiento").calculatedCents, 0 + 500);
});
test("pago a maestros: suma clases-alumno × $25 y no incluye cancelados ni pagos ya liquidados", () => {
  const pays = [pay(), pay(), pay({ modality: "S", amountCents: 15000, teacherShareCents: 2500 }), pay({ status: "cancelado" }), pay({ teacherPaymentId: "ya" })];
  const r = F.summarizeTeacherPay(pays, DEFAULT_RULES);
  assert.equal(r.F.classes, 2); assert.equal(r.S.classes, 1); assert.equal(r.F.cents + r.S.cents, 7500); assert.equal(r.refs.length, 3);
});
test("pago a maestros: pagos anteriores sin datos guardados se infieren del monto", () => {
  const legacy = { id: "x", studentId: "s", status: "registrado", amountCents: 12500, modality: "F" };
  const r = F.summarizeTeacherPay([legacy], DEFAULT_RULES);
  assert.equal(r.F.classes, 1); assert.equal(r.F.cents, 2500);
});
test("corte de caja: caja y banco por separado; lo pendiente de entrega NO entra al saldo", () => {
  const f = F.closingFigures({
    initialCash: 10000, initialBank: 5000,
    payments: [{ amountCents: 50000, method: "efectivo", status: "registrado", handoffStatus: "confirmado" }, { amountCents: 12500, method: "efectivo", status: "registrado", handoffStatus: "pendiente" }, { amountCents: 99999, method: "efectivo", status: "cancelado", handoffStatus: "pendiente" }],
    handoffs: [{ status: "confirmado", receivedCashCents: 30000, receivedTransferCents: 20000 }, { status: "cancelado", receivedCashCents: 777 }],
    operating: [{ status: "registrado", method: "efectivo", amountCents: 5000 }, { status: "cancelado", method: "efectivo", amountCents: 9999 }],
    teacherPayments: [{ status: "pagado", method: "transferencia", totalCents: 8000 }, { status: "autorizado", method: "efectivo", totalCents: 5555 }],
    payouts: [{ method: "efectivo", amountCents: 2000 }],
    movements: [{ kind: "ingreso", account: "banco", amountCents: 1000 }, { kind: "egreso", account: "efectivo", amountCents: 500 }, { kind: "ajuste", account: "efectivo", amountCents: -300 }],
  });
  assert.equal(f.studentPaymentsCents, 62500); assert.equal(f.pendingHandoffCents, 12500); assert.equal(f.receivedTotal, 50000);
  assert.equal(f.finalCash, 10000 + 30000 - 5000 - 2000 - 500 - 300);          // 32,200
  assert.equal(f.finalBank, 5000 + 20000 + 1000 - 8000);                       // 18,000
  assert.equal(f.availableCents, f.finalCash + f.finalBank); assert.equal(f.availableCents, 50200);
  assert.equal(f.otherExpensesCents, 2000 + 500);
});
test("corte con diferencia: se reporta la diferencia y solo cuenta lo realmente recibido", () => {
  const f = F.closingFigures({ initialCash: 0, initialBank: 0, payments: [], operating: [], teacherPayments: [], payouts: [], movements: [], handoffs: [{ status: "diferencia", receivedCashCents: 45000, receivedTransferCents: 0, differenceCents: -5000 }] });
  assert.equal(f.differencesCents, -5000); assert.equal(f.availableCents, 45000);
});
