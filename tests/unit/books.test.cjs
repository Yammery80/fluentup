// Pruebas de libros y saldo de impresiones. Ejecuta: npm test
const test = require("node:test"), assert = require("node:assert/strict");
const C = require("../../.tests-build/src/lib/calc.js");
const { DEFAULT_RULES } = require("../../.tests-build/functions/src/rules.js");
const F = require("../../.tests-build/functions/src/finance.js");

const byVer = new Map([[0, DEFAULT_RULES]]);
const pay = (o) => ({ id: "p" + Math.random().toString(36).slice(2), studentId: "s1", status: "registrado", method: "efectivo", modality: "F", classesS: 0, classesF: 1, classesCovered: 1, amountCents: 12500, rulesVersion: 0, handoffStatus: "confirmado", ...o });
const adj = (sign) => ({ id: "a" + sign, studentId: "s1", status: "registrado", modality: "F", amountCents: 0, classesS: 0, classesF: sign, classesCovered: sign, rulesVersion: 0 });

test("presupuesto de impresiones: $10 por clase pagada", () => {
  assert.equal(F.printingBudget([pay(), pay(), pay(), pay()], byVer, DEFAULT_RULES), 4000);
  assert.equal(F.printingBudget([pay({ modality: "S", classesS: 1, classesF: 0, amountCents: 15000 })], byVer, DEFAULT_RULES), 1000);
});
test("presupuesto de impresiones: una clase cancelada no suma y la repuesta sí; los cancelados no cuentan", () => {
  assert.equal(F.printingBudget([pay(), pay(), adj(-1)], byVer, DEFAULT_RULES), 1000);
  assert.equal(F.printingBudget([pay(), adj(-1), adj(1)], byVer, DEFAULT_RULES), 1000);
  assert.equal(F.printingBudget([pay({ status: "cancelado" })], byVer, DEFAULT_RULES), 0);
});
test("compra de un libro: el saldo cubre hasta el precio y el resto se paga aparte", () => {
  assert.deepEqual(F.bookSplit(3850, 15000, true), { credit: 3850, pay: 11150 });   // $38.50 de saldo en un libro de $150
  assert.deepEqual(F.bookSplit(20000, 15000, true), { credit: 15000, pay: 0 });     // el saldo alcanza: se paga completo con saldo
  assert.deepEqual(F.bookSplit(3850, 15000, false), { credit: 0, pay: 15000 });     // sin usar saldo
  assert.deepEqual(F.bookSplit(0, 15000, true), { credit: 0, pay: 15000 });
});
test("el cálculo de la pantalla y el del servidor coinciden", () => {
  for (const [b, p, u] of [[3850, 15000, true], [20000, 15000, true], [0, 9000, true], [500, 9000, false]]) assert.deepEqual(C.bookSplit(b, p, u), F.bookSplit(b, p, u));
});
test("ejemplo: saldo = presupuesto − gastos de impresión − saldo ya usado", () => {
  const budget = F.printingBudget([pay(), pay(), pay(), pay()], byVer, DEFAULT_RULES), spent = 150, used = 1000;
  assert.equal(Math.max(0, budget - spent - used), 2850);
});
test("distribución: lo pagado con saldo pasa de «Impresiones» a «Venta de libros» y el total asignado no cambia", () => {
  const pays = [pay(), pay(), pay(), pay()];
  const base = F.buildDistributionLines(pays, byVer, DEFAULT_RULES), r = F.buildDistributionLines(pays, byVer, DEFAULT_RULES, 3850);
  const l = (x, k) => x.lines.find(z => z.key === k);
  assert.equal(l(base, "impresiones").calculatedCents, 4000); assert.equal(l(r, "impresiones").calculatedCents, 4000 - 3850); assert.equal(l(r, "venta_libros").calculatedCents, 3850);
  assert.equal(r.allocatedCents, base.allocatedCents); assert.equal(r.unallocatedCents, base.unallocatedCents); assert.equal(l(base, "venta_libros"), undefined);
});
test("sin saldo usado la distribución no cambia", () => {
  const r = F.buildDistributionLines([pay()], byVer, DEFAULT_RULES, 0); assert.equal(r.lines.some(x => x.key === "venta_libros"), false);
});
