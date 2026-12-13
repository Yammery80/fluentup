// Pruebas de las reglas de seguridad de Firestore (necesitan el emulador): npm run test:rules
import { readFileSync } from "node:fs";
import test, { before, after, beforeEach } from "node:test";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, getDocs, setDoc, updateDoc, collection, collectionGroup, query, where, orderBy, limit } from "firebase/firestore";

let env;
const ctx = (uid, role, active = true) => env.authenticatedContext(uid, { role, active }).firestore();
const seed = async (fn) => env.withSecurityRulesDisabled(async (c) => fn(c.firestore()));

before(async () => { env = await initializeTestEnvironment({ projectId: "demo-fluentup-rules", firestore: { rules: readFileSync("firestore.rules", "utf8") } }); });
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await seed(async (db) => {
    await setDoc(doc(db, "users/admin1"), { role: "admin", active: true }); await setDoc(doc(db, "users/m1"), { role: "maestro", active: true });
    await setDoc(doc(db, "groups/g1"), { name: "G1", teacherId: "m1", active: true }); await setDoc(doc(db, "groups/g2"), { name: "G2", teacherId: "m2", active: true });
    await setDoc(doc(db, "students/s1"), { fullName: "Alumno Uno", teacherId: "m1", groupId: "g1", userId: "a1", guardianUids: ["p1"], status: "activo" });
    await setDoc(doc(db, "students/s2"), { fullName: "Alumno Dos", teacherId: "m2", groupId: "g2", userId: "a2", guardianUids: ["p2"], status: "activo" });
    await setDoc(doc(db, "students/s1/payments/pay1"), { teacherId: "m1", amountCents: 12500, status: "registrado" });
    await setDoc(doc(db, "students/s1/expenses/e1"), { teacherId: "m1", amountCents: 150, status: "registrado" });
    await setDoc(doc(db, "students/s1/attendance/l1"), { status: "presente" });
    await setDoc(doc(db, "students/s1/reports/m01"), { status: "borrador", monthIndex: 1 }); await setDoc(doc(db, "students/s1/reports/m02"), { status: "aprobado", monthIndex: 2 });
    await setDoc(doc(db, "students/s1/videos/examen_m1"), { type: "examen", url: "https://drive.google.com/x", accessConfirmed: true });
    await setDoc(doc(db, "programs/pub"), { name: "Inglés", published: true, active: true }); await setDoc(doc(db, "programs/priv"), { name: "Oculto", published: false, active: true });
    await setDoc(doc(db, "academySettings/main"), { academyName: "Fluent Up" });
    await setDoc(doc(db, "announcements/an1"), { title: "x", recipientUids: ["p1"], senderId: "m1" });
    await setDoc(doc(db, "cashClosings/c1"), { status: "abierto" }); await setDoc(doc(db, "auditLogs/l1"), { action: "x" });
  });
});

test("visitante: ve la configuración y los programas publicados, nada privado", async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(db, "academySettings/main")));
  await assertSucceeds(getDocs(query(collection(db, "programs"), where("published", "==", true))));
  await assertFails(getDoc(doc(db, "programs/priv"))); await assertFails(getDoc(doc(db, "students/s1"))); await assertFails(setDoc(doc(db, "academySettings/main"), { academyName: "x" }));
});
test("cuenta desactivada (active=false) no lee nada", async () => {
  await assertFails(getDoc(doc(ctx("m1", "maestro", false), "students/s1"))); await assertFails(getDoc(doc(ctx("m1", "maestro", false), "groups/g1")));
});
test("CASO 9: un alumno solo ve su expediente, no el de otro", async () => {
  const db = ctx("a1", "alumno");
  await assertSucceeds(getDoc(doc(db, "students/s1"))); await assertFails(getDoc(doc(db, "students/s2")));
  await assertSucceeds(getDoc(doc(db, "students/s1/attendance/l1"))); await assertFails(getDoc(doc(db, "students/s2/attendance/l1")));
});
test("el alumno no ve pagos ni gastos, ni siquiera los suyos", async () => {
  const db = ctx("a1", "alumno"); await assertFails(getDoc(doc(db, "students/s1/payments/pay1"))); await assertFails(getDoc(doc(db, "students/s1/expenses/e1")));
});
test("CASO 2: el padre ve a su hijo y sus pagos, pero no a otro alumno ni los gastos", async () => {
  const db = ctx("p1", "padre");
  await assertSucceeds(getDoc(doc(db, "students/s1"))); await assertSucceeds(getDoc(doc(db, "students/s1/payments/pay1")));
  await assertFails(getDoc(doc(db, "students/s2"))); await assertFails(getDoc(doc(db, "students/s2/payments/pay1"))); await assertFails(getDoc(doc(db, "students/s1/expenses/e1")));
  await assertSucceeds(getDocs(query(collection(db, "students"), where("guardianUids", "array-contains", "p1")))); await assertFails(getDocs(collection(db, "students")));
});
test("reportes: la familia solo ve los aprobados", async () => {
  const db = ctx("p1", "padre");
  await assertSucceeds(getDocs(query(collection(db, "students/s1/reports"), where("status", "==", "aprobado")))); await assertFails(getDocs(collection(db, "students/s1/reports")));
  await assertSucceeds(getDoc(doc(db, "students/s1/reports/m02"))); await assertFails(getDoc(doc(db, "students/s1/reports/m01")));
});
test("videos: ven el alumno y su padre; otro padre no; el contador tampoco", async () => {
  await assertSucceeds(getDoc(doc(ctx("a1", "alumno"), "students/s1/videos/examen_m1"))); await assertSucceeds(getDoc(doc(ctx("p1", "padre"), "students/s1/videos/examen_m1")));
  await assertFails(getDoc(doc(ctx("p2", "padre"), "students/s1/videos/examen_m1"))); await assertFails(getDoc(doc(ctx("c1", "contador"), "students/s1/videos/examen_m1")));
});
test("videos: el maestro del alumno guarda enlaces de Drive confirmados; otros enlaces o sin confirmar no", async () => {
  const db = ctx("m1", "maestro"), ok = { type: "cultura", url: "https://drive.google.com/abc", accessConfirmed: true };
  await assertSucceeds(setDoc(doc(db, "students/s1/videos/cultura_m1"), ok));
  await assertFails(setDoc(doc(db, "students/s1/videos/cultura_m2"), { ...ok, url: "https://youtube.com/abc" })); await assertFails(setDoc(doc(db, "students/s1/videos/cultura_m3"), { ...ok, accessConfirmed: false }));
  await assertFails(setDoc(doc(ctx("p1", "padre"), "students/s1/videos/cultura_m4"), ok)); await assertFails(setDoc(doc(ctx("m2", "maestro"), "students/s1/videos/cultura_m5"), ok));
});
test("maestro: lee solo a sus alumnos", async () => {
  const db = ctx("m1", "maestro");
  await assertSucceeds(getDocs(query(collection(db, "students"), where("teacherId", "==", "m1")))); await assertFails(getDocs(collection(db, "students"))); await assertFails(getDoc(doc(db, "students/s2")));
});
test("maestro: crea alumnos solo en sus grupos y sin tocar los vínculos", async () => {
  const db = ctx("m1", "maestro"), s = { fullName: "Nuevo Alumno", teacherId: "m1", groupId: "g1", guardianUids: [], status: "activo" };
  await assertSucceeds(setDoc(doc(db, "students/n1"), s));
  await assertFails(setDoc(doc(db, "students/n2"), { ...s, groupId: "g2" })); await assertFails(setDoc(doc(db, "students/n3"), { ...s, guardianUids: ["x"] })); await assertFails(setDoc(doc(db, "students/n4"), { ...s, teacherId: "m2" }));
});
test("maestro: no puede cambiar vínculos, maestro responsable ni mover alumnos a grupos ajenos", async () => {
  const db = ctx("m1", "maestro");
  await assertSucceeds(updateDoc(doc(db, "students/s1"), { phone: "123" }));
  await assertFails(updateDoc(doc(db, "students/s1"), { guardianUids: ["intruso"] })); await assertFails(updateDoc(doc(db, "students/s1"), { userId: "x" }));
  await assertFails(updateDoc(doc(db, "students/s1"), { teacherId: "m2" })); await assertFails(updateDoc(doc(db, "students/s1"), { groupId: "g2" }));
  await assertFails(updateDoc(doc(ctx("m2", "maestro"), "students/s1"), { phone: "123" }));
});
test("el dinero nunca se escribe desde el cliente (ni el administrador)", async () => {
  for (const [uid, role] of [["m1", "maestro"], ["admin1", "admin"], ["c1", "contador"]]) {
    const db = ctx(uid, role);
    await assertFails(setDoc(doc(db, "students/s1/payments/x"), { amountCents: 1 })); await assertFails(updateDoc(doc(db, "students/s1/payments/pay1"), { amountCents: 1 }));
    await assertFails(setDoc(doc(db, "cashHandoffs/h"), { totalCents: 1 })); await assertFails(setDoc(doc(db, "cashClosings/c2"), { status: "cerrado" })); await assertFails(setDoc(doc(db, "teacherPayments/t"), { totalCents: 1 }));
    await assertFails(setDoc(doc(db, "financialRules/v0001"), { version: 1 })); await assertFails(setDoc(doc(db, "financialDistributions/d"), { x: 1 }));
  }
});
test("maestro: consulta sus pagos con filtro por maestro; sin filtro no", async () => {
  const db = ctx("m1", "maestro");
  await assertSucceeds(getDocs(query(collectionGroup(db, "payments"), where("teacherId", "==", "m1")))); await assertFails(getDocs(collectionGroup(db, "payments")));
  await assertFails(getDocs(query(collectionGroup(db, "payments"), where("teacherId", "==", "m2"))));
});
test("contador: ve cobranza, entregas y cortes; no ve alumnos ni usuarios", async () => {
  const db = ctx("c1", "contador");
  await assertSucceeds(getDocs(query(collectionGroup(db, "payments"), orderBy("date"), limit(5)))); await assertSucceeds(getDoc(doc(db, "cashClosings/c1")));
  await assertFails(getDoc(doc(db, "students/s1"))); await assertFails(getDoc(doc(db, "users/m1")));
});
test("usuarios: cada quien lee solo su perfil; nadie escribe", async () => {
  await assertSucceeds(getDoc(doc(ctx("m1", "maestro"), "users/m1"))); await assertFails(getDoc(doc(ctx("m1", "maestro"), "users/admin1")));
  await assertSucceeds(getDoc(doc(ctx("admin1", "admin"), "users/m1"))); await assertFails(updateDoc(doc(ctx("m1", "maestro"), "users/m1"), { role: "admin" }));
  await assertFails(updateDoc(doc(ctx("admin1", "admin"), "users/m1"), { role: "directora" }));
});
test("auditoría: solo el administrador la lee", async () => {
  await assertSucceeds(getDoc(doc(ctx("admin1", "admin"), "auditLogs/l1"))); await assertFails(getDoc(doc(ctx("d1", "directora"), "auditLogs/l1")));
  await assertFails(getDoc(doc(ctx("m1", "maestro"), "auditLogs/l1"))); await assertFails(setDoc(doc(ctx("admin1", "admin"), "auditLogs/l2"), { action: "falso" }));
});
test("calificaciones de todos los alumnos: solo staff", async () => {
  await seed(async (db) => setDoc(doc(db, "students/s1/assessments/m01"), { monthlyScore: 9 }));
  await assertSucceeds(getDocs(collectionGroup(ctx("d1", "directora"), "assessments"))); await assertFails(getDocs(collectionGroup(ctx("m1", "maestro"), "assessments")));
});
test("comunicados: solo los lee un destinatario, el remitente o el staff; no se escriben desde el cliente", async () => {
  await assertSucceeds(getDoc(doc(ctx("p1", "padre"), "announcements/an1"))); await assertFails(getDoc(doc(ctx("p2", "padre"), "announcements/an1")));
  await assertSucceeds(getDoc(doc(ctx("m1", "maestro"), "announcements/an1"))); await assertFails(setDoc(doc(ctx("d1", "directora"), "announcements/an2"), { title: "x", recipientUids: [] }));
});
test("plan de clases: lo crea el maestro del grupo, no el de otro grupo", async () => {
  const l = { groupId: "g1", status: "programada", seq: 1 };
  await assertSucceeds(setDoc(doc(ctx("m1", "maestro"), "lessons/g1_001"), l)); await assertFails(setDoc(doc(ctx("m2", "maestro"), "lessons/g1_002"), l));
  await assertFails(setDoc(doc(ctx("m1", "maestro"), "lessons/g1_003"), { ...l, status: "impartida" }));
});
test("configuración: pública para leer, solo por funciones para escribir", async () => {
  await assertFails(setDoc(doc(ctx("admin1", "admin"), "academySettings/main"), { academyName: "x" })); await assertFails(setDoc(doc(ctx("d1", "directora"), "academySettings/site"), { heroTitle: "x" }));
});
test("alumno individual: el maestro crea el grupo individual de su alumno y luego al alumno; no a nombre de otro maestro", async () => {
  const db = ctx("m1", "maestro");
  await assertSucceeds(setDoc(doc(db, "groups/ind_x"), { name: "Individual · X", teacherId: "m1", individual: true, active: true }));
  await assertSucceeds(setDoc(doc(db, "students/x"), { fullName: "Alumno X", teacherId: "m1", groupId: "ind_x", guardianUids: [], status: "activo", individual: true, schedule: [{ weekday: 6, type: "F" }, { weekday: 3, type: "S" }] }));
  await assertFails(setDoc(doc(db, "groups/ind_y"), { name: "Individual · Y", teacherId: "m2", individual: true, active: true }));
});
test("solicitudes de cancelación: las ve la familia del alumno, su maestro y el staff; nadie las escribe desde el navegador", async () => {
  await seed(async (db) => setDoc(doc(db, "students/s1/classRequests/l1"), { teacherId: "m1", status: "pendiente", studentId: "s1" }));
  await assertSucceeds(getDoc(doc(ctx("p1", "padre"), "students/s1/classRequests/l1"))); await assertFails(getDoc(doc(ctx("p2", "padre"), "students/s1/classRequests/l1")));
  await assertSucceeds(getDocs(query(collectionGroup(ctx("m1", "maestro"), "classRequests"), where("teacherId", "==", "m1")))); await assertFails(getDocs(collectionGroup(ctx("m1", "maestro"), "classRequests")));
  await assertSucceeds(getDocs(collectionGroup(ctx("d1", "directora"), "classRequests")));
  for (const [uid, role] of [["p1", "padre"], ["m1", "maestro"], ["admin1", "admin"]]) { await assertFails(setDoc(doc(ctx(uid, role), "students/s1/classRequests/l2"), { teacherId: "m1", status: "aceptada" })); await assertFails(updateDoc(doc(ctx(uid, role), "students/s1/classRequests/l1"), { status: "aceptada" })); }
});
test("libros: el visitante ve solo los disponibles; solo el administrador los edita y con datos válidos", async () => {
  await seed(async (db) => { await setDoc(doc(db, "books/b1"), { title: "Libro 1", author: "A", description: "", priceCents: 15000, available: true }); await setDoc(doc(db, "books/b2"), { title: "Libro 2", author: "", description: "", priceCents: 9000, available: false }); });
  const anon = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDocs(query(collection(anon, "books"), where("available", "==", true)))); await assertFails(getDoc(doc(anon, "books/b2"))); await assertFails(getDocs(collection(anon, "books")));
  const ok = { title: "Nuevo libro", author: "", description: "", priceCents: 12000, available: true };
  await assertSucceeds(setDoc(doc(ctx("admin1", "admin"), "books/b3"), ok)); await assertSucceeds(getDoc(doc(ctx("admin1", "admin"), "books/b2")));
  await assertFails(setDoc(doc(ctx("d1", "directora"), "books/b4"), ok)); await assertFails(setDoc(doc(ctx("m1", "maestro"), "books/b5"), ok));
  await assertFails(setDoc(doc(ctx("admin1", "admin"), "books/b6"), { ...ok, priceCents: -5 })); await assertFails(setDoc(doc(ctx("admin1", "admin"), "books/b7"), { ...ok, title: "x" })); await assertFails(setDoc(doc(ctx("admin1", "admin"), "books/b8"), { ...ok, priceCents: 12.5 }));
});
test("pedidos de libros: los ve el administrador y quien los pidió; nadie los escribe desde el navegador", async () => {
  await seed(async (db) => setDoc(doc(db, "bookOrders/o1"), { buyerId: "p1", studentId: "s1", status: "pendiente_pago", creditUsedCents: 1000 }));
  await assertSucceeds(getDoc(doc(ctx("p1", "padre"), "bookOrders/o1"))); await assertFails(getDoc(doc(ctx("p2", "padre"), "bookOrders/o1"))); await assertSucceeds(getDoc(doc(ctx("admin1", "admin"), "bookOrders/o1")));
  await assertSucceeds(getDocs(query(collection(ctx("p1", "padre"), "bookOrders"), where("buyerId", "==", "p1")))); await assertFails(getDocs(collection(ctx("p1", "padre"), "bookOrders")));
  for (const [uid, role] of [["p1", "padre"], ["admin1", "admin"], ["c1", "contador"]]) { await assertFails(setDoc(doc(ctx(uid, role), "bookOrders/o2"), { buyerId: uid, creditUsedCents: 99999 })); await assertFails(updateDoc(doc(ctx(uid, role), "bookOrders/o1"), { creditUsedCents: 0 })); }
});
