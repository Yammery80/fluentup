// Pruebas de alumnos individuales (clases mixtas). Ejecuta: npm test
const test = require("node:test"), assert = require("node:assert/strict");
const C = require("../../.tests-build/src/lib/calc.js");
const { DEFAULT_RULES } = require("../../.tests-build/functions/src/rules.js");
const F = require("../../.tests-build/functions/src/finance.js");

const SLOTS = [{ weekday: 6, type: "F", time: "10:00" }, { weekday: 3, type: "S", time: "16:00" }];   // sábado (fin de semana) + miércoles (entre semana)
const pay = (o) => ({ id: "p" + Math.random().toString(36).slice(2), studentId: "s1", status: "registrado", method: "efectivo", amountCents: 27500, classesS: 1, classesF: 1, modality: "M", classesCovered: 2, rulesVersion: 0, handoffStatus: "confirmado", ...o });

test("plan individual con 2 clases por semana: 96 clases en el año, cada una con el tipo de su horario", () => {
  const p = C.buildIndividualPlan("2026-10-03", SLOTS, 12);
  assert.equal(p.length, 96); assert.deepEqual(p.map(x => x.seq), Array.from({ length: 96 }, (_, i) => i + 1));
  assert.equal(p.filter(x => x.modality === "F").length, 48); assert.equal(p.filter(x => x.modality === "S").length, 48);
});
test("plan individual: cada mes tiene 4 normales, 2 culturales y 2 de evaluación (escrito y oral)", () => {
  const p = C.buildIndividualPlan("2026-10-03", SLOTS, 12);
  for (let m = 1; m <= 12; m++) { const mes = p.filter(x => x.monthIndex === m), n = t => mes.filter(x => x.type === t).length; assert.deepEqual([n("normal"), n("cultural"), n("evaluacion")], [4, 2, 2]); assert.deepEqual(mes.filter(x => x.type === "evaluacion").map(x => x.evalKind), ["escrito", "oral"]); }
});
test("plan individual: las clases caen en los días elegidos y las fechas no retroceden", () => {
  const p = C.buildIndividualPlan("2026-10-03", SLOTS, 12);
  p.forEach(x => assert.equal(new Date(x.date + "T00:00:00").getDay(), x.modality === "F" ? 6 : 3));
  for (let i = 1; i < p.length; i++) assert.ok(p[i].date >= p[i - 1].date);
  assert.equal(p[0].date, "2026-10-03"); assert.equal(p[1].date, "2026-10-07");
});
test("plan individual con 1 clase por semana: 48 clases y la evaluación es una sola clase (escrito y oral)", () => {
  const p = C.buildIndividualPlan("2026-10-03", [SLOTS[0]], 12);
  assert.equal(p.length, 48); assert.deepEqual(p.filter(x => x.monthIndex === 1).map(x => x.type), ["normal", "normal", "cultural", "evaluacion"]); assert.equal(p.find(x => x.type === "evaluacion").evalKind, "ambos");
});
test("plan individual con 3 clases por semana: 144 clases", () => { assert.equal(C.buildIndividualPlan("2026-10-03", [{ weekday: 6, type: "F" }, { weekday: 3, type: "S" }, { weekday: 1, type: "S" }], 12).length, 144); });
test("costo semanal mixto: 1 clase de fin de semana + 1 entre semana = $275", () => {
  assert.equal(C.weeklyCost(SLOTS, { S: 15000, F: 12500 }), 27500); assert.equal(C.weeklyCost([{ weekday: 6, type: "F" }, { weekday: 0, type: "F" }], { S: 15000, F: 12500 }), 25000);
});
test("descomponer un monto en clases por tipo", () => {
  assert.deepEqual(C.splitAmount(27500, 15000, 12500), { S: 1, F: 1 }); assert.deepEqual(C.splitAmount(12500, 15000, 12500), { S: 0, F: 1 }); assert.deepEqual(C.splitAmount(30000, 15000, 12500), { S: 2, F: 0 });
  assert.equal(C.splitAmount(75000, 15000, 12500), null);                       // 5 de entre semana o 6 de fin de semana: ambiguo
  assert.deepEqual(C.splitAmount(75000, 15000, 12500, false, true), { S: 0, F: 6 }); assert.equal(C.splitAmount(10000, 15000, 12500), null);
});
test("pago mixto de $275: graduación $10, maestro $50 y reparto de $150 + $125", () => {
  const p = pay(); const sp = F.classSplit(p, DEFAULT_RULES); assert.deepEqual(sp, { S: 1, F: 1 });
  assert.equal(F.itemCents(DEFAULT_RULES, "graduacion", "S") * sp.S + F.itemCents(DEFAULT_RULES, "graduacion", "F") * sp.F, 1000);
  const r = F.buildDistributionLines([p], new Map([[0, DEFAULT_RULES]]), DEFAULT_RULES);
  assert.equal(r.receivedCents, 27500); assert.equal(r.allocatedCents, 27500); assert.equal(r.unallocatedCents, 0);
  assert.equal(r.base.S.classes, 1); assert.equal(r.base.F.classes, 1); assert.equal(r.base.S.receivedCents, 15000); assert.equal(r.base.F.receivedCents, 12500);
  const l = k => r.lines.find(x => x.key === k); assert.equal(l("renta").calculatedCents, 1500 + 1000); assert.equal(l("material_aula").calculatedCents, 2500 + 2000); assert.equal(l("graduacion").calculatedCents, 1000);
});
test("entrega con un pago mixto: separa clases y montos entre semana / fin de semana", () => {
  const p = pay(), at = F.amountByType(p, DEFAULT_RULES), sp = F.classSplit(p, DEFAULT_RULES);
  const t = F.handoffTotals([{ amountCents: 27500, method: "efectivo", classesS: sp.S, classesF: sp.F, centsS: at.S, centsF: at.F }, { amountCents: 12500, method: "transferencia", classes: 1, modality: "F" }]);
  assert.deepEqual([t.totalCents, t.cashCents, t.transferCents, t.weekdayClasses, t.weekendClasses, t.weekdayCents, t.weekendCents], [40000, 27500, 12500, 1, 2, 15000, 25000]);
});
test("pago a maestros con un pago mixto: $25 por cada clase de cada tipo", () => {
  const p = pay({ teacherShareByType: { S: 2500, F: 2500 } }), r = F.summarizeTeacherPay([p], DEFAULT_RULES);
  assert.deepEqual([r.S.classes, r.F.classes, r.S.cents, r.F.cents], [1, 1, 2500, 2500]);
  const legacy = F.summarizeTeacherPay([{ id: "x", studentId: "s", status: "registrado", amountCents: 12500, modality: "F" }], DEFAULT_RULES); assert.equal(legacy.F.cents, 2500);
});
test("semana de lunes a domingo y suma de días", () => {
  assert.deepEqual(C.weekBounds("2026-10-03"), ["2026-09-28", "2026-10-04"]); assert.deepEqual(C.weekBounds("2026-10-05"), ["2026-10-05", "2026-10-11"]); assert.deepEqual(C.weekBounds("2026-10-04"), ["2026-09-28", "2026-10-04"]);
  assert.equal(C.addDays("2026-10-30", 3), "2026-11-02");
});
