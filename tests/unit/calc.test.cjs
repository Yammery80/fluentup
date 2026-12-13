// Pruebas del calendario académico y utilidades de dinero. Ejecuta: npm test
const test = require("node:test"), assert = require("node:assert/strict");
const C = require("../../.tests-build/src/lib/calc.js"), M = require("../../.tests-build/src/lib/money.js");

test("plan anual: 12 meses = 96 clases, consecutivas y únicas", () => {
  const p = C.buildPlan("2026-10-02", [5, 6], 12);
  assert.equal(p.length, 96); assert.deepEqual(p.map(x => x.seq), Array.from({ length: 96 }, (_, i) => i + 1));
});
test("cada mes: 4 normales, 2 culturales y 2 de evaluación (escrito y oral)", () => {
  const p = C.buildPlan("2026-10-02", [5, 6], 12);
  for (let m = 1; m <= 12; m++) {
    const mes = p.filter(x => x.monthIndex === m), n = t => mes.filter(x => x.type === t).length;
    assert.deepEqual([n("normal"), n("cultural"), n("evaluacion")], [4, 2, 2]);
    assert.deepEqual(mes.filter(x => x.type === "evaluacion").map(x => x.evalKind), ["escrito", "oral"]);
  }
});
test("fechas: viernes y sábado desde el 02/10/2026 coinciden con la libreta (2 y 3, 9 y 10, 16 y 17, 23 y 24 de octubre)", () => {
  const d = C.buildPlan("2026-10-02", [5, 6], 12).slice(0, 8).map(x => x.date);
  assert.deepEqual(d, ["2026-10-02", "2026-10-03", "2026-10-09", "2026-10-10", "2026-10-16", "2026-10-17", "2026-10-23", "2026-10-24"]);
});
test("cada clase cae en uno de los dos días elegidos y las fechas no retroceden", () => {
  const p = C.buildPlan("2026-10-02", [5, 6], 12);
  p.forEach(x => assert.ok([5, 6].includes(new Date(x.date + "T00:00:00").getDay())));
  for (let i = 1; i < p.length; i++) assert.ok(p[i].date >= p[i - 1].date);
});
test("avance: impartidas / planeadas, sin contar canceladas", () => {
  assert.deepEqual(C.progress([{ status: "impartida" }, { status: "impartida" }, { status: "programada" }, { status: "cancelada" }]), { planned: 3, done: 2, pct: 67 });
  assert.equal(C.progress([]).pct, 0);
});
test("edad y fecha de finalización", () => {
  assert.equal(C.age("2015-06-15", new Date(2026, 5, 14)), 10); assert.equal(C.age("2015-06-15", new Date(2026, 5, 15)), 11);
  assert.equal(C.addMonths("2026-10-02", 12), "2027-10-02");
});
test("dinero en centavos enteros: sin errores de precisión", () => {
  assert.equal(M.pesosToCents(0.1 + 0.2), 30); assert.equal(M.pesosToCents(125), 12500);
  assert.match(M.formatMXN(12500), /125\.00/); assert.match(M.formatMXN(12500), /\$/);
});
test("fecha DD/MM/AAAA", () => { assert.equal(M.formatDate(new Date(2026, 9, 2)), "02/10/2026"); });
