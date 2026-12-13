// Crea el primer administrador. Uso:
//   Producción: GOOGLE_APPLICATION_CREDENTIALS=cuenta-servicio.json node scripts/make-admin.mjs correo@x.com "Nombre Completo" ContraseñaTemporal
//   Emulador:   FIREBASE_AUTH_EMULATOR_HOST=localhost:9099 FIRESTORE_EMULATOR_HOST=localhost:8080 GCLOUD_PROJECT=demo-fluentup node scripts/make-admin.mjs ...
// Requiere: npm i firebase-admin (en la raíz, solo para este script).
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
const [email, name, password] = process.argv.slice(2);
if (!email || !name || !password) { console.error("Faltan argumentos: correo, nombre, contraseña"); process.exit(1); }
initializeApp();
const u = await getAuth().createUser({ email, displayName: name, password });
await getAuth().setCustomUserClaims(u.uid, { role: "admin", active: true });
await getFirestore().doc(`users/${u.uid}`).set({ email, displayName: name, role: "admin", active: true, branchId: "principal", createdAt: FieldValue.serverTimestamp() });
console.log("Administrador creado:", u.uid, "— cambia la contraseña al entrar.");
