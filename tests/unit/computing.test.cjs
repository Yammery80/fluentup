// Pruebas de la estructura del mes en computación (todas normales + 1 evaluación al mes). Ejecuta: npm test
const test = require("node:test"), assert = require("node:assert/strict");
const C = require("../../.tests-build/src/lib/calc.js");
const mes = (p, m) => p.filter(x => x.monthIndex === m), n = (a, t) => a.filter(x => x.type === t).length;

test("computación en grupo: 96 clases al año, 7 normales y 1 evaluación por mes, sin semana cultural", () => {
  const p = C.buildPlan("2026-10-02", [5, 6], 12, "continuo");
  assert.equal(p.length, 96); assert.equal(n(p, "cultural"), 0); assert.equal(n(p, "evaluacion"), 12);
  for (let m = 1; m <= 12; m++) { const x = mes(p, m); assert.deepEqual([n(x, "normal"), n(x, "evaluacion")], [7, 1]); }
});
test("la evaluación de computación es la última clase del mes y es práctica", () => {
  const p = C.buildPlan("2026-10-02", [5, 6], 12, "continuo");
  for (let m = 1; m <= 12; m++) { const x = mes(p, m); assert.equal(x[x.length - 1].type, "evaluacion"); assert.equal(x[x.length - 1].evalKind, "práctica"); }
});
test("computación usa las mismas fechas que inglés (solo cambia el tipo de cada clase)", () => {
  assert.deepEqual(C.buildPlan("2026-10-02", [5, 6], 12, "continuo").map(x => x.date), C.buildPlan("2026-10-02", [5, 6], 12, "ingles").map(x => x.date));
});
test("sin indicar la estructura se sigue generando el plan de inglés", () => {
  const p = C.buildPlan("2026-10-02", [5, 6], 12); assert.equal(n(p, "cultural"), 24); assert.equal(n(p, "evaluacion"), 24);
});
test("alumno individual de computación con 1 clase de fin de semana y 1 entre semana: 96 clases, tipos conservados", () => {
  const slots = [{ weekday: 6, type: "F" }, { weekday: 3, type: "S" }], p = C.buildIndividualPlan("2026-10-03", slots, 12, "continuo");
  assert.equal(p.length, 96); assert.equal(p.filter(x => x.modality === "F").length, 48); assert.equal(p.filter(x => x.modality === "S").length, 48);
  for (let m = 1; m <= 12; m++) { const x = mes(p, m); assert.deepEqual([n(x, "normal"), n(x, "cultural"), n(x, "evaluacion")], [7, 0, 1]); assert.equal(x[x.length - 1].type, "evaluacion"); }
});
test("computación individual con 1 clase por semana: 3 normales y 1 evaluación por mes", () => {
  const p = C.buildIndividualPlan("2026-10-03", [{ weekday: 6, type: "F" }], 12, "continuo");
  assert.equal(p.length, 48); assert.deepEqual(p.filter(x => x.monthIndex === 1).map(x => x.type), ["normal", "normal", "normal", "evaluacion"]);
});
test("computación individual con 3 clases por semana: 11 normales y 1 evaluación por mes", () => {
  const p = C.buildIndividualPlan("2026-10-03", [{ weekday: 6, type: "F" }, { weekday: 3, type: "S" }, { weekday: 1, type: "S" }], 12, "continuo");
  assert.equal(p.length, 144); for (let m = 1; m <= 12; m++) { const x = mes(p, m); assert.deepEqual([n(x, "normal"), n(x, "evaluacion")], [11, 1]); }
});
test("el plan individual de inglés no cambia", () => {
  const p = C.buildIndividualPlan("2026-10-03", [{ weekday: 6, type: "F" }, { weekday: 3, type: "S" }], 12); assert.equal(n(p, "cultural"), 24); assert.equal(n(p, "evaluacion"), 24);
});
