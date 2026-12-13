// Datos de DEMOSTRACIÓN. Nunca los cargues en producción.
// Uso (emulador):  FIRESTORE_EMULATOR_HOST=localhost:8080 FIREBASE_AUTH_EMULATOR_HOST=localhost:9099 GCLOUD_PROJECT=demo-fluentup node scripts/seed-demo.mjs --yes
// Uso (proyecto aparte de pruebas): GOOGLE_APPLICATION_CREDENTIALS=demo.json GCLOUD_PROJECT=fluentup-demo node scripts/seed-demo.mjs --yes
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

const proj = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || "";
const emulator = !!process.env.FIRESTORE_EMULATOR_HOST;
if (!process.argv.includes("--yes")) { console.error("Agrega --yes para confirmar que entiendes que son datos de demostración."); process.exit(1); }
if (!emulator && !/(demo|dev|test|staging)/i.test(proj)) {
  console.error(`Por seguridad no se cargan datos de demostración en «${proj || "(sin proyecto)"}»: el id del proyecto debe contener demo, dev, test o staging (o usar el emulador).`); process.exit(1);
}
initializeApp({ projectId: proj || "demo-fluentup" });
const auth = getAuth(), db = getFirestore(), PASS = "Demo-12345";
const people = [["admin", "Admin Demo", "admin"], ["directora", "Directora Demo", "directora"], ["maestro", "Maestro Demo", "maestro"], ["contador", "Contador Demo", "contador"], ["padre", "Padre Demo", "padre"], ["alumno", "Alumno Demo", "alumno"]];
const uid = {};
for (const [k, name, role] of people) {
  const email = `demo-${k}@fluentup.test`; let u;
  try { u = await auth.getUserByEmail(email); } catch { u = await auth.createUser({ email, displayName: name, password: PASS }); }
  await auth.setCustomUserClaims(u.uid, { role, active: true }); uid[k] = u.uid;
  await db.doc(`users/${u.uid}`).set({ email, displayName: name, role, active: true, branchId: "principal", demo: true, createdAt: FieldValue.serverTimestamp() }, { merge: true });
}
await db.doc(`guardians/${uid.padre}`).set({ displayName: "Padre Demo", email: "demo-padre@fluentup.test", demo: true }, { merge: true });
await db.doc("programs/demo-ingles").set({ name: "Inglés anual (demo)", durationMonths: 12, active: true, published: true, weeklyCents: { S: 30000, F: 25000 }, demo: true });
await db.doc("groups/demo-g1").set({ name: "Fin de semana A (demo)", programId: "demo-ingles", modality: "F", teacherId: uid.maestro, schedule: "Vie y Sáb 10:00", active: true, demo: true });
await db.doc("students/demo-s1").set({ code: "FU-DEMO01", fullName: "María José Demo", birthDate: "2015-06-15", phone: "", programId: "demo-ingles", modality: "F", groupId: "demo-g1", teacherId: uid.maestro,
  enrollmentDate: "2026-10-02", estimatedEndDate: "2027-10-02", status: "activo", notes: "", guardianUids: [uid.padre], userId: uid.alumno, branchId: "principal", demo: true });
// 4 pagos de $125 (1 clase c/u, $5 de graduación, $25 al maestro) de la libreta de ejemplo
for (const [i, d] of ["2026-10-02", "2026-10-03", "2026-10-09", "2026-10-10"].entries())
  await db.doc(`students/demo-s1/payments/demo-p${i + 1}`).set({ folio: `REC-D${i + 1}`, studentId: "demo-s1", studentName: "María José Demo", groupId: "demo-g1", groupName: "Fin de semana A (demo)", teacherId: uid.maestro, teacherName: "Maestro Demo",
    date: d, periodLabel: `Clase ${i + 1} de octubre`, concept: "colegiatura", amountCents: 12500, modality: "F", classesCovered: 1, graduationCents: 500, teacherShareCents: 2500, rulesVersion: 0, method: "efectivo",
    payerName: "María José", receiverName: "Maestro Demo", transferRef: null, notes: "", status: "registrado", handoffStatus: "pendiente", handoffId: null, dupKey: `demo|${d}`, demo: true, createdAt: FieldValue.serverTimestamp() });
console.log("Datos de demostración cargados. Usuarios: demo-{admin,directora,maestro,contador,padre,alumno}@fluentup.test  Contraseña:", PASS);
