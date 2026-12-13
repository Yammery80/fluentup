// Pruebas de cancelación de clases pagadas, reposición y días por tipo de clase. Ejecuta: npm test
const test = require("node:test"), assert = require("node:assert/strict");
const C = require("../../.tests-build/src/lib/calc.js");
const R = require("../../.tests-build/functions/src/rules.js"), { DEFAULT_RULES } = R;
const F = require("../../.tests-build/functions/src/finance.js");

const byVer = new Map([[0, DEFAULT_RULES]]);
const pay = (o) => ({ id: "p" + Math.random().toString(36).slice(2), studentId: "s1", status: "registrado", method: "efectivo", modality: "F", classesS: 0, classesF: 1, classesCovered: 1, amountCents: 12500, rulesVersion: 0, handoffStatus: "confirmado", teacherShareByType: { S: 0, F: 2500 }, teacherShareCents: 2500, graduationCents: 500, ...o });
// Ajuste que genera la función: pago de $0 con clases negativas (cancelación) o positivas (reposición)
const adj = (sign, m = "F") => ({ id: "adj" + sign, studentId: "s1", status: "registrado", method: null, modality: m, amountCents: 0, classesS: m === "S" ? sign : 0, classesF: m === "F" ? sign : 0, classesCovered: sign,
  graduationCents: 500 * sign, teacherShareCents: 2500 * sign, teacherShareByType: { S: m === "S" ? 2500 * sign : 0, F: m === "F" ? 2500 * sign : 0 }, rulesVersion: 0, handoffStatus: "confirmado" });

test("clase pagada y cancelada: ya no se cuenta en renta, contador, graduación, maestros ni ningún rubro", () => {
  const r = F.buildDistributionLines([pay(), adj(-1)], byVer, DEFAULT_RULES);
  assert.equal(r.allocatedCents, 0); r.lines.forEach(l => assert.equal(l.calculatedCents, 0, l.key));
  assert.equal(r.receivedCents, 12500); assert.equal(r.unallocatedCents, 12500);        // el dinero queda visible como «por asignar»
  assert.equal(r.base.F.classes, 0);
});
test("clase cancelada de entre semana ($150): se descuentan los $150 completos", () => {
  const r = F.buildDistributionLines([pay({ modality: "S", classesS: 1, classesF: 0, amountCents: 15000 }), adj(-1, "S")], byVer, DEFAULT_RULES);
  assert.equal(r.allocatedCents, 0); assert.equal(r.unallocatedCents, 15000);
});
test("al impartirse la reposición la clase vuelve a contarse completa", () => {
  const r = F.buildDistributionLines([pay(), adj(-1), { ...adj(1), id: "r" }], byVer, DEFAULT_RULES);
  assert.equal(r.allocatedCents, 12500); assert.equal(r.unallocatedCents, 0); assert.equal(r.lines.find(l => l.key === "graduacion").calculatedCents, 500);
});
test("pago a maestros: la clase cancelada resta sus $25 y la reposición los vuelve a sumar", () => {
  let t = F.summarizeTeacherPay([pay(), pay(), adj(-1)], DEFAULT_RULES); assert.deepEqual([t.F.classes, t.F.cents], [1, 2500]);
  t = F.summarizeTeacherPay([pay(), adj(-1)], DEFAULT_RULES); assert.deepEqual([t.F.classes, t.F.cents], [0, 0]);
  t = F.summarizeTeacherPay([pay(), adj(-1), { ...adj(1), id: "r" }], DEFAULT_RULES); assert.deepEqual([t.F.classes, t.F.cents], [1, 2500]);
});
test("graduación acumulada: la clase cancelada no suma y la repuesta sí", () => {
  const sum = a => a.reduce((x, p) => x + p.graduationCents, 0);
  assert.equal(sum([pay(), pay(), adj(-1)]), 500); assert.equal(sum([pay(), adj(-1), { ...adj(1), id: "r" }]), 500);
});
test("el ajuste no mueve dinero: entregas y cortes no cambian", () => {
  const f = F.closingFigures({ initialCash: 0, initialBank: 0, payments: [pay(), adj(-1)], handoffs: [], operating: [], teacherPayments: [], payouts: [], movements: [] });
  assert.equal(f.studentPaymentsCents, 12500); assert.equal(f.availableCents, 0);
});
test("una reposición debe caer en un día del mismo tipo que la clase original", () => {
  assert.equal(C.isTypeDay("2026-11-14", "F"), true);    // sábado
  assert.equal(C.isTypeDay("2026-11-13", "F"), true);    // viernes
  assert.equal(C.isTypeDay("2026-11-15", "F"), true);    // domingo
  assert.equal(C.isTypeDay("2026-11-11", "F"), false);   // miércoles
  assert.equal(C.isTypeDay("2026-11-11", "S"), true); assert.equal(C.isTypeDay("2026-11-14", "S"), false);
});
test("los días por tipo son los mismos en el sitio y en las funciones", () => { assert.deepEqual(C.TYPE_DAYS, R.TYPE_DAYS); });
