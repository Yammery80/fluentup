import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { onCall, HttpsError, CallableRequest } from "firebase-functions/v2/https";

import { DEFAULT_RULES, FinRules, Mod, sumItems, TYPE_DAYS } from "./rules";
import { DLine, PayLike, amountByType, bookSplit, printingBudget, buildDistributionLines, classSplit, closingFigures, handoffTotals, itemCents, summarizeTeacherPay } from "./finance";

initializeApp();
const db = getFirestore();
const ROLES = ["admin", "directora", "maestro", "contador", "alumno", "padre"] as const;
type Role = typeof ROLES[number];

function caller(req: CallableRequest) {
  const t = req.auth?.token;
  if (!req.auth || t?.active !== true) throw new HttpsError("unauthenticated", "Inicia sesión.");
  return { uid: req.auth.uid, role: t.role as Role };
}
async function audit(action: string, actor: string, target: string, detail: object) {
  await db.collection("auditLogs").add({ action, actor, target, detail, at: FieldValue.serverTimestamp() });
}
// Qué roles puede crear cada rol. La directora no puede tocar al administrador.
const CAN_CREATE: Record<string, Role[]> = {
  admin: [...ROLES],
  directora: ["maestro", "contador", "alumno", "padre"],
  maestro: ["alumno", "padre"],            // el maestro da acceso a sus alumnos y padres
};
// Quién puede activar/desactivar cuentas (el maestro no).
const CAN_MANAGE: Record<string, Role[]> = { admin: CAN_CREATE.admin, directora: CAN_CREATE.directora };

// El expediente debe ser del maestro que llama, o quien llama debe ser staff.
async function studentFor(me: { uid: string; role: Role }, studentId: unknown) {
  if (typeof studentId !== "string") throw new HttpsError("invalid-argument", "Alumno inválido.");
  const ref = db.doc(`students/${studentId}`); const snap = await ref.get();
  if (!snap.exists) throw new HttpsError("not-found", "Alumno no encontrado.");
  const d = snap.data()!;
  const ok = me.role === "admin" || me.role === "directora" || (me.role === "maestro" && d.teacherId === me.uid);
  if (!ok) throw new HttpsError("permission-denied", "Este alumno no es de tus grupos.");
  return { ref, d };
}

export const createUser = onCall(async (req) => {
  const me = caller(req);
  const { email, displayName, role, branchId, studentId } = req.data ?? {};
  if (typeof email !== "string" || !/^\S+@\S+\.\S+$/.test(email)) throw new HttpsError("invalid-argument", "Correo inválido.");
  if (typeof displayName !== "string" || displayName.trim().length < 3) throw new HttpsError("invalid-argument", "Escribe el nombre completo.");
  if (!ROLES.includes(role)) throw new HttpsError("invalid-argument", "Rol inválido.");
  if (!(CAN_CREATE[me.role] ?? []).includes(role)) throw new HttpsError("permission-denied", "No puedes crear este tipo de usuario.");

  const needsStudent = me.role === "maestro" || studentId !== undefined;
  if (needsStudent && role !== "alumno" && role !== "padre") throw new HttpsError("invalid-argument", "Solo padres y alumnos se crean desde un expediente.");
  const st = needsStudent ? await studentFor(me, studentId) : null;
  if (st && role === "alumno" && st.d.userId) throw new HttpsError("failed-precondition", "Este alumno ya tiene acceso.");

  const user = await getAuth().createUser({ email: email.trim().toLowerCase(), displayName: displayName.trim() });
  await getAuth().setCustomUserClaims(user.uid, { role, active: true });
  await db.doc(`users/${user.uid}`).set({
    email: user.email, displayName: displayName.trim(), role, active: true, branchId: branchId ?? "principal",
    createdBy: me.uid, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  });
  if (role === "padre") await db.doc(`guardians/${user.uid}`).set({ displayName: displayName.trim(), email: user.email, createdBy: me.uid, createdAt: FieldValue.serverTimestamp() });
  if (st && role === "padre") await st.ref.update({ guardianUids: FieldValue.arrayUnion(user.uid) });
  if (st && role === "alumno") { await st.ref.update({ userId: user.uid }); await db.doc(`users/${user.uid}`).update({ studentId }); }
  // Sin contraseñas: se entrega un enlace para que la persona cree la suya.
  const setPasswordLink = await getAuth().generatePasswordResetLink(user.email!);
  await audit("user.create", me.uid, user.uid, { role, email: user.email });
  return { uid: user.uid, setPasswordLink };
});

export const setUserActive = onCall(async (req) => {
  const me = caller(req);
  const { uid, active, reason } = req.data ?? {};
  if (typeof uid !== "string" || typeof active !== "boolean") throw new HttpsError("invalid-argument", "Datos inválidos.");
  if (uid === me.uid) throw new HttpsError("failed-precondition", "No puedes desactivar tu propia cuenta.");
  const snap = await db.doc(`users/${uid}`).get();
  if (!snap.exists) throw new HttpsError("not-found", "Usuario no encontrado.");
  const target = snap.data()!.role as Role;
  if (!(CAN_MANAGE[me.role] ?? []).includes(target)) throw new HttpsError("permission-denied", "No puedes modificar a este usuario.");

  await getAuth().setCustomUserClaims(uid, { role: target, active });
  await getAuth().updateUser(uid, { disabled: !active });
  if (!active) await getAuth().revokeRefreshTokens(uid);
  await db.doc(`users/${uid}`).update({ active, updatedAt: FieldValue.serverTimestamp() });
  await audit(active ? "user.activate" : "user.deactivate", me.uid, uid, { reason: reason ?? null });
  return { ok: true };
});

// Vincula un padre ya registrado (por ejemplo, con varios hijos) a un alumno.
export const linkGuardian = onCall(async (req) => {
  const me = caller(req);
  const { studentId, guardianUid } = req.data ?? {};
  const st = await studentFor(me, studentId);
  if (typeof guardianUid !== "string" || !(await db.doc(`guardians/${guardianUid}`).get()).exists) throw new HttpsError("not-found", "Padre o tutor no encontrado.");
  await st.ref.update({ guardianUids: FieldValue.arrayUnion(guardianUid) });
  await audit("student.linkGuardian", me.uid, studentId, { guardianUid });
  return { ok: true };
});

// Comunicados: calcula los destinatarios en el servidor según el rol de quien envía.
export const sendAnnouncement = onCall(async (req) => {
  const me = caller(req);
  const { title, content, target, groupId } = req.data ?? {};
  if (typeof title !== "string" || title.trim().length < 3 || title.length > 120) throw new HttpsError("invalid-argument", "El título debe tener de 3 a 120 caracteres.");
  if (typeof content !== "string" || content.trim().length < 3 || content.length > 5000) throw new HttpsError("invalid-argument", "El mensaje debe tener de 3 a 5000 caracteres.");
  const staff = me.role === "admin" || me.role === "directora";
  if (!staff && me.role !== "maestro") throw new HttpsError("permission-denied", "No puedes enviar comunicados.");
  if (!["maestros", "alumnos", "padres", "grupo"].includes(target)) throw new HttpsError("invalid-argument", "Destinatarios inválidos.");
  if (!staff && target !== "grupo") throw new HttpsError("permission-denied", "Solo puedes escribir a los alumnos y padres de tus grupos.");

  const uids = new Set<string>();
  const addStudents = (docs: FirebaseFirestore.QueryDocumentSnapshot[], al: boolean, pa: boolean) => docs.forEach(d => {
    const x = d.data(); if (al && x.userId) uids.add(x.userId); if (pa) (x.guardianUids ?? []).forEach((g: string) => uids.add(g));
  });
  if (target === "maestros") (await db.collection("users").where("role", "==", "maestro").where("active", "==", true).get()).forEach(d => uids.add(d.id));
  else if (target === "grupo") {
    if (typeof groupId !== "string") throw new HttpsError("invalid-argument", "Elige un grupo.");
    const g = await db.doc(`groups/${groupId}`).get();
    if (!g.exists) throw new HttpsError("not-found", "Grupo no encontrado.");
    if (!staff && g.data()!.teacherId !== me.uid) throw new HttpsError("permission-denied", "Ese grupo no es tuyo.");
    addStudents((await db.collection("students").where("groupId", "==", groupId).where("status", "==", "activo").get()).docs, true, true);
  } else addStudents((await db.collection("students").where("status", "==", "activo").get()).docs, target === "alumnos", target === "padres");

  if (uids.size === 0) throw new HttpsError("failed-precondition", "No hay destinatarios con acceso al sistema para este envío.");
  if (uids.size > 5000) throw new HttpsError("resource-exhausted", "Demasiados destinatarios para un solo envío.");
  const sender = (await db.doc(`users/${me.uid}`).get()).data();
  const ref = await db.collection("announcements").add({
    title: title.trim(), content: content.trim(), target, groupId: target === "grupo" ? groupId : null,
    senderId: me.uid, senderName: sender?.displayName ?? "", senderRole: me.role, recipientUids: [...uids], recipientCount: uids.size, createdAt: FieldValue.serverTimestamp(),
  });
  await audit("announcement.send", me.uid, ref.id, { target, groupId: groupId ?? null, recipients: uids.size });
  return { id: ref.id, recipients: uids.size };
});

// ====================== FINANZAS: pagos y gastos de alumnos ======================
// Todo el dinero se guarda en centavos enteros. Las escrituras son transacciones y solo las hace el servidor.
const METHODS = ["efectivo", "transferencia"], CONCEPTS = ["colegiatura", "inscripcion", "material", "otro"], ECONCEPTS = ["impresiones", "material", "evaluaciones", "otros"];
const str = (v: unknown, min: number, max: number, msg: string) => { if (typeof v !== "string" || v.trim().length < min || v.trim().length > max) throw new HttpsError("invalid-argument", msg); return v.trim(); };
const cents = (v: unknown) => { if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > 10_000_000) throw new HttpsError("invalid-argument", "El monto debe ser mayor a cero."); return v as number; };
const dateOk = (v: unknown) => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new HttpsError("invalid-argument", "Fecha inválida.");
  if (new Date(v + "T00:00:00Z").getTime() > Date.now() + 36 * 3600 * 1000) throw new HttpsError("invalid-argument", "La fecha no puede ser futura."); return v;
};
const reqId = (v: unknown) => { if (typeof v !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(v)) throw new HttpsError("invalid-argument", "Solicitud inválida."); return v; };
const dup = (msg: string) => new HttpsError("already-exists", msg, { duplicate: true });

export const recordPayment = onCall(async (req) => {
  const me = caller(req);
  if (me.role !== "maestro" && me.role !== "admin") throw new HttpsError("permission-denied", "No puedes registrar pagos.");
  const d = req.data ?? {};
  const id = reqId(d.requestId), date = dateOk(d.date), amountCents = cents(d.amountCents);
  if (typeof d.studentId !== "string") throw new HttpsError("invalid-argument", "Elige un alumno.");
  if (!METHODS.includes(d.method) || !CONCEPTS.includes(d.concept)) throw new HttpsError("invalid-argument", "Método o concepto inválido.");
  const periodLabel = str(d.periodLabel, 2, 80, "Escribe el periodo pagado."), payerName = str(d.payerName, 2, 80, "Escribe quién entrega el dinero.");
  const notes = typeof d.notes === "string" ? d.notes.trim().slice(0, 300) : "";
  let transferRef: string | null = null;
  if (d.method === "transferencia") { transferRef = String(d.transferRef ?? "").trim().toUpperCase().replace(/\s+/g, ""); if (!/^[A-Z0-9-]{3,40}$/.test(transferRef)) throw new HttpsError("invalid-argument", "Escribe la referencia de la transferencia (3 a 40 letras o números)."); }
  // Clases que cubre el pago, por tipo. Un alumno individual puede pagar clases de ambos tipos en un mismo pago.
  const cS = d.classesS ?? 0, cF = d.classesF ?? 0;
  for (const c of [cS, cF]) if (!Number.isInteger(c) || c < 0 || c > 60) throw new HttpsError("invalid-argument", "Indica cuántas clases cubre el pago (0 si es un abono parcial).");
  const classes = cS + cF;
  const dupKey = [d.studentId, date, amountCents, d.method, periodLabel.toLowerCase(), d.concept].join("|");
  await assertOpen(date);

  return db.runTransaction(async (tx) => {
    const sRef = db.doc(`students/${d.studentId}`), pRef = sRef.collection("payments").doc(id);
    const lockRef = transferRef ? db.doc(`transferRefs/${transferRef}`) : null, counterRef = db.doc("counters/payments");
    const [sSnap, pSnap, dupQ, lock, counter, rcv, rq] = await Promise.all([tx.get(sRef), tx.get(pRef), tx.get(sRef.collection("payments").where("dupKey", "==", dupKey).limit(1)), lockRef ? tx.get(lockRef) : null, tx.get(counterRef), tx.get(db.doc(`users/${me.uid}`)), tx.get(db.collection("financialRules").orderBy("version", "desc").limit(1))]);
    if (!sSnap.exists) throw new HttpsError("not-found", "Alumno no encontrado.");
    const s = sSnap.data()!;
    if (me.role === "maestro" && s.teacherId !== me.uid) throw new HttpsError("permission-denied", "Este alumno no es de tus grupos.");
    if (pSnap.exists) return { id, folio: pSnap.data()!.folio, repeated: true };            // mismo envío repetido: no duplica
    if (!d.confirmDuplicate) {
      if (!dupQ.empty) throw dup("Ya existe un pago igual de este alumno (misma fecha, monto, método, periodo y concepto).");
      if (lock && lock.exists) throw dup("Esa referencia de transferencia ya se usó en otro pago.");
    }
    const [g, t, prog] = await Promise.all([tx.get(db.doc(`groups/${s.groupId}`)), tx.get(db.doc(`users/${s.teacherId}`)), tx.get(db.doc(`programs/${s.programId}`))]);
    const rules = rulesFrom(rq), mod: Mod = s.modality === "S" ? "S" : "F";
    const price = (m: Mod) => Math.round(((prog.data()?.weeklyCents?.[m] as number | undefined) ?? rules.classPriceCents[m] * 2) / 2);
    if (cS * price("S") + cF * price("F") > amountCents) throw new HttpsError("invalid-argument", "Las clases indicadas exceden el monto pagado.");
    const payMod = cS > 0 && cF > 0 ? "M" : cS > 0 ? "S" : cF > 0 ? "F" : mod;
    // Graduación = clases cubiertas x tarifa vigente; se guarda en el pago para que cambios futuros no alteren lo ya acumulado.
    const graduationCents = cS * itemCents(rules, "graduacion", "S") + cF * itemCents(rules, "graduacion", "F");
    const teacherShareByType = { S: cS * itemCents(rules, "maestros", "S"), F: cF * itemCents(rules, "maestros", "F") }; // lo que le toca al maestro por este pago
    const teacherShareCents = teacherShareByType.S + teacherShareByType.F;
    const n = ((counter.data()?.next as number | undefined) ?? 0) + 1, folio = "REC-" + String(n).padStart(6, "0");
    tx.set(counterRef, { next: n });
    tx.set(pRef, { folio, studentId: d.studentId, studentName: s.fullName, groupId: s.groupId, groupName: g.data()?.name ?? "", teacherId: s.teacherId, teacherName: t.data()?.displayName ?? "",
      date, periodLabel, concept: d.concept, amountCents, method: d.method, payerName, receiverName: rcv.data()?.displayName ?? "", transferRef, notes,
      modality: payMod, classesS: cS, classesF: cF, classesCovered: classes, graduationCents, teacherShareCents, teacherShareByType, rulesVersion: rules.version, status: "registrado", handoffStatus: "pendiente", handoffId: null, dupKey, recordedBy: me.uid, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    if (lockRef && !(lock && lock.exists)) tx.set(lockRef, { paymentId: id, studentId: d.studentId });
    tx.set(db.collection("auditLogs").doc(), { action: "payment.create", actor: me.uid, target: `${d.studentId}/${id}`, detail: { folio, amountCents, classesS: cS, classesF: cF, graduationCents, method: d.method, forced: !!d.confirmDuplicate }, at: FieldValue.serverTimestamp() });
    return { id, folio, repeated: false };
  });
});

export const recordStudentExpense = onCall(async (req) => {
  const me = caller(req);
  if (me.role !== "maestro" && me.role !== "admin") throw new HttpsError("permission-denied", "No puedes registrar gastos.");
  const d = req.data ?? {};
  const id = reqId(d.requestId), date = dateOk(d.date), amountCents = cents(d.amountCents);
  if (typeof d.studentId !== "string" || !ECONCEPTS.includes(d.concept)) throw new HttpsError("invalid-argument", "Alumno o concepto inválido.");
  const ticket = typeof d.ticketNumber === "string" && d.ticketNumber.trim() ? str(d.ticketNumber, 1, 30, "Número de ticket inválido.") : null;
  const notes = typeof d.notes === "string" ? d.notes.trim().slice(0, 300) : "";
  const receiptPath = typeof d.receiptPath === "string" && d.receiptPath ? d.receiptPath : null;
  if (receiptPath && !receiptPath.startsWith(`expenseReceipts/${me.uid}/`)) throw new HttpsError("invalid-argument", "Comprobante inválido.");
  return db.runTransaction(async (tx) => {
    const sRef = db.doc(`students/${d.studentId}`), eRef = sRef.collection("expenses").doc(id);
    const [sSnap, eSnap, tq] = await Promise.all([tx.get(sRef), tx.get(eRef), ticket ? tx.get(sRef.collection("expenses").where("ticketNumber", "==", ticket).where("status", "==", "registrado").limit(1)) : null]);
    if (!sSnap.exists) throw new HttpsError("not-found", "Alumno no encontrado.");
    const s = sSnap.data()!;
    if (me.role === "maestro" && s.teacherId !== me.uid) throw new HttpsError("permission-denied", "Este alumno no es de tus grupos.");
    if (eSnap.exists) return { id, repeated: true };
    if (!d.confirmDuplicate && tq && !tq.empty) throw dup("Ese número de ticket ya está registrado para este alumno.");
    tx.set(eRef, { studentId: d.studentId, studentName: s.fullName, teacherId: s.teacherId, date, concept: d.concept, amountCents, ticketNumber: ticket, notes, receiptPath, status: "registrado", recordedBy: me.uid, createdAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: "studentExpense.create", actor: me.uid, target: `${d.studentId}/${id}`, detail: { amountCents, concept: d.concept }, at: FieldValue.serverTimestamp() });
    return { id, repeated: false };
  });
});

// Un pago o gasto no se borra ni se edita: se cancela con motivo y queda en la auditoría (importe anterior y nuevo).
export const cancelRecord = onCall(async (req) => {
  const me = caller(req);
  const { kind, studentId, id } = req.data ?? {};
  const reason = str(req.data?.reason, 5, 200, "Escribe el motivo de la cancelación (mínimo 5 caracteres).");
  if ((kind !== "payment" && kind !== "expense") || typeof studentId !== "string" || typeof id !== "string") throw new HttpsError("invalid-argument", "Datos inválidos.");
  const staff = me.role === "admin" || me.role === "directora";
  if (!staff && me.role !== "maestro") throw new HttpsError("permission-denied", "No puedes cancelar registros.");
  if (kind === "payment") { const pre = await db.doc(`students/${studentId}/payments/${id}`).get(); if (pre.exists) await assertOpen(pre.data()!.date); }
  return db.runTransaction(async (tx) => {
    const ref = db.doc(`students/${studentId}/${kind === "payment" ? "payments" : "expenses"}/${id}`);
    const snap = await tx.get(ref); if (!snap.exists) throw new HttpsError("not-found", "Registro no encontrado.");
    const r = snap.data()!;
    const lockRef = kind === "payment" && r.transferRef ? db.doc(`transferRefs/${r.transferRef}`) : null; const lock = lockRef ? await tx.get(lockRef) : null;
    if (r.status !== "registrado") throw new HttpsError("failed-precondition", "Este registro ya está cancelado.");
    if (r.kind === "ajuste_clase") throw new HttpsError("failed-precondition", "Los ajustes por clase cancelada no se cancelan.");
    if (!staff && r.teacherId !== me.uid) throw new HttpsError("permission-denied", "Solo puedes cancelar tus propios registros.");
    if (kind === "payment" && r.handoffStatus !== "pendiente") throw new HttpsError("failed-precondition", "Este pago ya forma parte de una entrega al contador. Pide un ajuste en lugar de cancelarlo.");
    tx.update(ref, { status: "cancelado", cancelReason: reason, cancelledBy: me.uid, cancelledAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), ...(kind === "payment" ? { dupKey: null } : {}) });
    if (lockRef && lock?.exists && lock.data()!.paymentId === id) tx.delete(lockRef);
    tx.set(db.collection("auditLogs").doc(), { action: `${kind}.cancel`, actor: me.uid, target: `${studentId}/${id}`, detail: { amountBefore: r.amountCents, amountAfter: 0, reason }, at: FieldValue.serverTimestamp() });
    return { ok: true };
  });
});

// ====================== FINANZAS: reglas de distribución y entregas al contador ======================
const rulesFrom = (q: FirebaseFirestore.QuerySnapshot): FinRules => (q.empty ? DEFAULT_RULES : (q.docs[0].data() as FinRules));
const mx = (c: number) => "$" + (c / 100).toFixed(2);
const idOk = (v: unknown) => typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v);

export const getFinancialRules = onCall(async (req) => {
  const me = caller(req);
  if (!["admin", "directora", "contador"].includes(me.role)) throw new HttpsError("permission-denied", "No tienes acceso a las reglas de distribución.");
  const q = await db.collection("financialRules").orderBy("version", "desc").limit(1).get();
  const x = q.empty ? null : q.docs[0].data();
  return { rules: rulesFrom(q), isDefault: q.empty, updatedAt: x?.createdAt?.toMillis?.() ?? null, reason: x?.reason ?? null };
});

// Solo el administrador. Cada cambio es una versión NUEVA (nunca se edita una anterior) y el reparto debe sumar el precio de la clase.
export const saveFinancialRules = onCall(async (req) => {
  const me = caller(req);
  if (me.role !== "admin") throw new HttpsError("permission-denied", "Solo el administrador puede cambiar las reglas.");
  const d = req.data ?? {}; const reason = str(d.reason, 5, 200, "Escribe el motivo del cambio (mínimo 5 caracteres).");
  const pair = (v: any, msg: string): Record<Mod, number> => {
    const o = { S: v?.S, F: v?.F };
    for (const k of ["S", "F"] as const) if (!Number.isInteger(o[k]) || o[k] < 0 || o[k] > 10_000_000) throw new HttpsError("invalid-argument", msg);
    return o as Record<Mod, number>;
  };
  const classPriceCents = pair(d.classPriceCents, "Precio por clase inválido.");
  if (!Array.isArray(d.items) || d.items.length < 1 || d.items.length > 30) throw new HttpsError("invalid-argument", "Debe haber de 1 a 30 conceptos.");
  const seen = new Set<string>();
  const items = d.items.map((i: any) => {
    const key = String(i?.key ?? "");
    if (!/^[a-z0-9_]{2,40}$/.test(key) || seen.has(key)) throw new HttpsError("invalid-argument", "Concepto repetido o inválido.");
    seen.add(key);
    return { key, label: str(i.label, 2, 80, "Cada concepto necesita nombre."), kind: "perClass" as const, cents: pair(i.cents, `Montos inválidos en «${i.label}».`),
      ...(typeof i.beneficiary === "string" && i.beneficiary.trim() ? { beneficiary: i.beneficiary.trim().slice(0, 80) } : {}) };
  });
  if (!seen.has("graduacion")) throw new HttpsError("invalid-argument", "No se puede quitar el concepto «Graduación».");
  const draft = { classPriceCents, items } as FinRules;
  for (const m of ["S", "F"] as const) { const t = sumItems(draft, m); if (t !== classPriceCents[m]) throw new HttpsError("invalid-argument", `El reparto de ${m === "S" ? "entre semana" : "fin de semana"} suma ${mx(t)} y debe sumar ${mx(classPriceCents[m])}.`); }
  return db.runTransaction(async (tx) => {
    const q = await tx.get(db.collection("financialRules").orderBy("version", "desc").limit(1));
    const prev = q.empty ? 0 : (q.docs[0].data().version as number), version = prev + 1;
    tx.set(db.doc(`financialRules/v${String(version).padStart(4, "0")}`), { version, classPriceCents, items, reason, createdBy: me.uid, createdAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: "financialRules.save", actor: me.uid, target: `v${version}`, detail: { version, prevVersion: prev, reason }, at: FieldValue.serverTimestamp() });
    return { version };
  });
});

// El maestro entrega al contador un grupo de pagos. En la transacción cada pago debe estar "pendiente": así NINGÚN pago puede estar en dos entregas activas.
export const createHandoff = onCall(async (req) => {
  const me = caller(req);
  if (me.role !== "maestro") throw new HttpsError("permission-denied", "Solo los maestros arman entregas.");
  const date = dateOk(req.data?.date), list = req.data?.payments;
  if (!Array.isArray(list) || list.length < 1 || list.length > 100) throw new HttpsError("invalid-argument", "Elige de 1 a 100 pagos.");
  const keys = new Set<string>();
  for (const x of list) { if (!idOk(x?.studentId) || !idOk(x?.id)) throw new HttpsError("invalid-argument", "Pago inválido."); keys.add(`${x.studentId}/${x.id}`); }
  if (keys.size !== list.length) throw new HttpsError("invalid-argument", "Hay pagos repetidos en la selección.");
  const note = typeof req.data?.note === "string" ? req.data.note.trim().slice(0, 200) : "";
  return db.runTransaction(async (tx) => {
    const refs = [...keys].map(k => { const [sid, pid] = k.split("/"); return db.doc(`students/${sid}/payments/${pid}`); });
    const counterRef = db.doc("counters/handoffs");
    const [snaps, counter, rq, who] = await Promise.all([Promise.all(refs.map(r => tx.get(r))), tx.get(counterRef), tx.get(db.collection("financialRules").orderBy("version", "desc").limit(1)), tx.get(db.doc(`users/${me.uid}`))]);
    const rules = rulesFrom(rq);
    const pays = snaps.map((sn, i) => {
      if (!sn.exists) throw new HttpsError("not-found", "Uno de los pagos no existe.");
      const p = sn.data()!;
      if (p.teacherId !== me.uid) throw new HttpsError("permission-denied", "Solo puedes entregar tus propios pagos.");
      if (p.status !== "registrado" || p.handoffStatus !== "pendiente") throw new HttpsError("failed-precondition", `El pago ${p.folio} ya no está disponible (cancelado o incluido en otra entrega). Recarga la pantalla.`);
      return { ref: refs[i], id: refs[i].id, p };
    });
    const missing = [...new Set(pays.filter(x => !x.p.modality).map(x => x.p.studentId as string))];
    const mods = new Map<string, Mod>(); (await Promise.all(missing.map(id => tx.get(db.doc(`students/${id}`))))).forEach(sn => mods.set(sn.id, sn.data()?.modality === "S" ? "S" : "F"));
    const items = pays.map(({ p, id }) => {
      const pl = { ...p, id } as PayLike & { folio: string }; if (!pl.modality) pl.modality = mods.get(p.studentId) ?? "F";   // pagos anteriores sin modalidad guardada
      const sp = classSplit(pl, rules), at = amountByType(pl, rules);
      return { studentId: p.studentId as string, id, folio: p.folio as string, amountCents: p.amountCents as number, method: p.method as string, classes: sp.S + sp.F, modality: pl.modality as string, classesS: sp.S, classesF: sp.F, centsS: at.S, centsF: at.F };
    });
    const n = ((counter.data()?.next as number | undefined) ?? 0) + 1, folio = "ENT-" + String(n).padStart(6, "0"), hRef = db.collection("cashHandoffs").doc();
    const tot = handoffTotals(items), totalCents = tot.totalCents;
    tx.set(counterRef, { next: n });
    tx.set(hRef, { folio, teacherId: me.uid, teacherName: who.data()?.displayName ?? "", date, payments: items, count: items.length, ...tot,
      status: "entregado", note, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    pays.forEach(({ ref }) => tx.update(ref, { handoffStatus: "entregado", handoffId: hRef.id, updatedAt: FieldValue.serverTimestamp() }));
    tx.set(db.collection("auditLogs").doc(), { action: "handoff.create", actor: me.uid, target: hRef.id, detail: { folio, count: items.length, totalCents }, at: FieldValue.serverTimestamp() });
    return { id: hRef.id, folio, totalCents };
  });
});

// El contador confirma lo que realmente recibió. Si no coincide con lo esperado, queda «con diferencia» (se puede volver a confirmar).
export const confirmHandoff = onCall(async (req) => {
  const me = caller(req);
  if (me.role !== "contador" && me.role !== "admin") throw new HttpsError("permission-denied", "Solo el contador confirma entregas.");
  const { handoffId, receivedCashCents: cash, receivedTransferCents: tr } = req.data ?? {};
  if (!idOk(handoffId)) throw new HttpsError("invalid-argument", "Entrega inválida.");
  for (const v of [cash, tr]) if (!Number.isInteger(v) || v < 0 || v > 1_000_000_000) throw new HttpsError("invalid-argument", "Escribe los montos recibidos.");
  const note = typeof req.data?.note === "string" ? req.data.note.trim().slice(0, 300) : "";
  await assertOpen(mxToday());
  return db.runTransaction(async (tx) => {
    const hRef = db.doc(`cashHandoffs/${handoffId}`), h = await tx.get(hRef);
    if (!h.exists) throw new HttpsError("not-found", "Entrega no encontrada.");
    const x = h.data()!;
    if (!["entregado", "diferencia"].includes(x.status)) throw new HttpsError("failed-precondition", "Esta entrega ya no se puede confirmar.");
    const received = cash + tr, diff = received - (x.totalCents as number), status = diff === 0 ? "confirmado" : "diferencia";
    if (diff !== 0 && note.length < 3) throw new HttpsError("invalid-argument", `Hay una diferencia de ${mx(diff)}: escribe una nota explicando qué pasó.`);
    (x.payments as { studentId: string; id: string }[]).forEach(p => tx.update(db.doc(`students/${p.studentId}/payments/${p.id}`), { handoffStatus: status, updatedAt: FieldValue.serverTimestamp() }));
    tx.update(hRef, { status, receivedCashCents: cash, receivedTransferCents: tr, receivedCents: received, differenceCents: diff, confirmNote: note, confirmedBy: me.uid, confirmedAt: FieldValue.serverTimestamp(), confirmedDate: mxToday(), updatedAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: "handoff.confirm", actor: me.uid, target: handoffId, detail: { expectedCents: x.totalCents, receivedCents: received, differenceCents: diff, status, note }, at: FieldValue.serverTimestamp() });
    return { status, differenceCents: diff };
  });
});

// Solo se cancela una entrega que aún no está confirmada: sus pagos vuelven a «pendiente».
export const cancelHandoff = onCall(async (req) => {
  const me = caller(req);
  const { handoffId } = req.data ?? {}; const reason = str(req.data?.reason, 5, 200, "Escribe el motivo de la cancelación (mínimo 5 caracteres).");
  if (!idOk(handoffId)) throw new HttpsError("invalid-argument", "Entrega inválida.");
  if (!["maestro", "contador", "admin"].includes(me.role)) throw new HttpsError("permission-denied", "No puedes cancelar entregas.");
  return db.runTransaction(async (tx) => {
    const hRef = db.doc(`cashHandoffs/${handoffId}`), h = await tx.get(hRef);
    if (!h.exists) throw new HttpsError("not-found", "Entrega no encontrada.");
    const x = h.data()!;
    if (me.role === "maestro" && x.teacherId !== me.uid) throw new HttpsError("permission-denied", "Solo puedes cancelar tus entregas.");
    if (x.status !== "entregado") throw new HttpsError("failed-precondition", "Solo se pueden cancelar entregas que aún no están confirmadas.");
    (x.payments as { studentId: string; id: string }[]).forEach(p => tx.update(db.doc(`students/${p.studentId}/payments/${p.id}`), { handoffStatus: "pendiente", handoffId: null, updatedAt: FieldValue.serverTimestamp() }));
    tx.update(hRef, { status: "cancelado", cancelReason: reason, cancelledBy: me.uid, cancelledAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: "handoff.cancel", actor: me.uid, target: handoffId, detail: { amountBefore: x.totalCents, amountAfter: 0, reason }, at: FieldValue.serverTimestamp() });
    return { ok: true };
  });
});

// ====================== PAGO A MAESTROS ======================
// Pago = clases-alumno x tarifa de la línea «Maestros» (+ ajustes autorizados). Se calcula sobre pagos cuyo dinero YA confirmó el contador
// y cada pago incluido queda marcado (teacherPaymentId): el mismo pago nunca se liquida dos veces.
const dayOk = (v: unknown) => { if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new HttpsError("invalid-argument", "Fecha inválida."); return v; };
const payQuery = (tid: string, a: string, b: string) => db.collectionGroup("payments").where("teacherId", "==", tid).where("handoffStatus", "==", "confirmado").where("date", ">=", a).where("date", "<=", b).limit(401);
const teacherRate = (r: FinRules, m: Mod) => r.items.find(i => i.key === "maestros")?.cents[m] ?? 0;
const asPay = (x: FirebaseFirestore.QueryDocumentSnapshot) => ({ ...x.data(), id: x.id }) as PayLike;
function summarizePay(q: FirebaseFirestore.QuerySnapshot, rules: FinRules) {
  if (q.size > 400) throw new HttpsError("failed-precondition", "El periodo tiene demasiados pagos; elige un periodo más corto.");
  return summarizeTeacherPay(q.docs.map(asPay), rules);
}
const rulesQ = () => db.collection("financialRules").orderBy("version", "desc").limit(1);

export const previewTeacherPayment = onCall(async (req) => {
  const me = caller(req);
  if (!["admin", "directora", "contador"].includes(me.role)) throw new HttpsError("permission-denied", "No puedes calcular pagos a maestros.");
  const { teacherId } = req.data ?? {}; if (!idOk(teacherId)) throw new HttpsError("invalid-argument", "Elige un maestro.");
  const start = dayOk(req.data?.start), end = dayOk(req.data?.end); if (start > end) throw new HttpsError("invalid-argument", "La fecha inicial debe ser anterior a la final.");
  const [rq, pq, ex] = await Promise.all([rulesQ().get(), payQuery(teacherId, start, end).get(), db.collection("teacherPayments").where("periodKey", "==", `${teacherId}|${start}|${end}`).get()]);
  const rules = rulesFrom(rq), s = summarizePay(pq, rules);
  return { weekdayClasses: s.S.classes, weekendClasses: s.F.classes, weekdayCents: s.S.cents, weekendCents: s.F.cents, calculatedCents: s.S.cents + s.F.cents, count: s.refs.length,
    rate: { S: teacherRate(rules, "S"), F: teacherRate(rules, "F") }, existing: ex.docs.filter(x => x.data().status !== "cancelado").map(x => ({ folio: x.data().folio, status: x.data().status })) };
});

export const createTeacherPayment = onCall(async (req) => {
  const me = caller(req);
  if (me.role !== "contador" && me.role !== "admin") throw new HttpsError("permission-denied", "Solo el contador registra pagos a maestros.");
  const d = req.data ?? {}; if (!idOk(d.teacherId)) throw new HttpsError("invalid-argument", "Elige un maestro.");
  const start = dayOk(d.start), end = dayOk(d.end); if (start > end) throw new HttpsError("invalid-argument", "La fecha inicial debe ser anterior a la final.");
  const adj = d.adjustmentCents ?? 0; if (!Number.isInteger(adj) || Math.abs(adj) > 10_000_000) throw new HttpsError("invalid-argument", "Ajuste inválido.");
  const adjReason = adj !== 0 ? str(d.adjustmentReason, 5, 200, "Todo ajuste necesita un motivo (mínimo 5 caracteres).") : "";
  const dupReason = d.duplicateReason ? str(d.duplicateReason, 5, 200, "Escribe el motivo para autorizar un segundo pago del mismo periodo.") : null;
  const periodKey = `${d.teacherId}|${start}|${end}`;
  return db.runTransaction(async (tx) => {
    const counterRef = db.doc("counters/teacherPayments");
    const [rq, pq, ex, counter, who] = await Promise.all([tx.get(rulesQ()), tx.get(payQuery(d.teacherId, start, end)), tx.get(db.collection("teacherPayments").where("periodKey", "==", periodKey)), tx.get(counterRef), tx.get(db.doc(`users/${d.teacherId}`))]);
    if (!who.exists || who.data()!.role !== "maestro") throw new HttpsError("not-found", "Maestro no encontrado.");
    const rules = rulesFrom(rq), s = summarizePay(pq, rules);
    if (!dupReason && ex.docs.some(x => x.data().status !== "cancelado")) throw dup("Ya existe un pago a este maestro para el mismo periodo. Para registrar otro hace falta una autorización explícita.");
    const calculated = s.S.cents + s.F.cents, total = calculated + adj;
    if (s.refs.length === 0 && adj === 0) throw new HttpsError("failed-precondition", "No hay clases por pagar en ese periodo (solo cuentan pagos con el dinero ya confirmado por el contador).");
    if (total <= 0) throw new HttpsError("failed-precondition", "El total a pagar debe ser mayor a cero.");
    const n = ((counter.data()?.next as number | undefined) ?? 0) + 1, folio = "PAG-" + String(n).padStart(6, "0"), ref = db.collection("teacherPayments").doc();
    tx.set(counterRef, { next: n });
    tx.set(ref, { folio, teacherId: d.teacherId, teacherName: who.data()!.displayName ?? "", periodStart: start, periodEnd: end, periodKey,
      weekdayClasses: s.S.classes, weekdayRateCents: teacherRate(rules, "S"), weekdayCents: s.S.cents, weekendClasses: s.F.classes, weekendRateCents: teacherRate(rules, "F"), weekendCents: s.F.cents,
      calculatedCents: calculated, adjustmentCents: adj, adjustmentReason: adjReason, totalCents: total, rulesVersion: rules.version, paymentRefs: s.refs, count: s.refs.length,
      status: "pendiente", duplicateAuthorized: dupReason, createdBy: me.uid, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    s.refs.forEach(r => tx.update(db.doc(`students/${r.studentId}/payments/${r.id}`), { teacherPaymentId: ref.id, updatedAt: FieldValue.serverTimestamp() }));
    tx.set(db.collection("auditLogs").doc(), { action: "teacherPayment.create", actor: me.uid, target: ref.id, detail: { folio, calculatedCents: calculated, adjustmentCents: adj, totalCents: total, duplicateReason: dupReason }, at: FieldValue.serverTimestamp() });
    return { id: ref.id, folio, totalCents: total };
  });
});

export const authorizeTeacherPayment = onCall(async (req) => {
  const me = caller(req);
  if (me.role !== "directora" && me.role !== "admin") throw new HttpsError("permission-denied", "Solo la directora autoriza pagos a maestros.");
  if (!idOk(req.data?.id)) throw new HttpsError("invalid-argument", "Pago inválido.");
  return db.runTransaction(async (tx) => {
    const ref = db.doc(`teacherPayments/${req.data.id}`), [x, who] = await Promise.all([tx.get(ref), tx.get(db.doc(`users/${me.uid}`))]);
    if (!x.exists) throw new HttpsError("not-found", "Pago no encontrado.");
    if (x.data()!.status !== "pendiente") throw new HttpsError("failed-precondition", "Este pago ya no está pendiente de autorización.");
    tx.update(ref, { status: "autorizado", authorizedBy: me.uid, authorizedByName: who.data()?.displayName ?? "", authorizedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: "teacherPayment.authorize", actor: me.uid, target: req.data.id, detail: { totalCents: x.data()!.totalCents }, at: FieldValue.serverTimestamp() });
    return { ok: true };
  });
});

export const payTeacherPayment = onCall(async (req) => {
  const me = caller(req);
  if (me.role !== "contador" && me.role !== "admin") throw new HttpsError("permission-denied", "Solo el contador registra el pago.");
  const d = req.data ?? {}; if (!idOk(d.id)) throw new HttpsError("invalid-argument", "Pago inválido.");
  if (!METHODS.includes(d.method)) throw new HttpsError("invalid-argument", "Elige el método de pago.");
  const date = dateOk(d.date), ackName = str(d.ackName, 2, 80, "Escribe el nombre de quien recibe (acuse de recepción).");
  await assertOpen(date);
  let ref: string | null = null;
  if (d.method === "transferencia") { ref = String(d.transferRef ?? "").trim().toUpperCase().replace(/\s+/g, ""); if (!/^[A-Z0-9-]{3,40}$/.test(ref)) throw new HttpsError("invalid-argument", "Escribe la referencia de la transferencia."); }
  return db.runTransaction(async (tx) => {
    const r = db.doc(`teacherPayments/${d.id}`), x = await tx.get(r);
    if (!x.exists) throw new HttpsError("not-found", "Pago no encontrado.");
    if (x.data()!.status !== "autorizado") throw new HttpsError("failed-precondition", "El pago debe estar autorizado por la directora antes de pagarse.");
    tx.update(r, { status: "pagado", method: d.method, paidDate: date, transferRef: ref, ackName, payNote: typeof d.note === "string" ? d.note.trim().slice(0, 200) : "", paidBy: me.uid, paidAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: "teacherPayment.pay", actor: me.uid, target: d.id, detail: { totalCents: x.data()!.totalCents, method: d.method, ackName }, at: FieldValue.serverTimestamp() });
    return { ok: true };
  });
});

// Cancelar un pago pendiente o autorizado libera sus clases para volver a liquidarse. Un pago ya pagado no se cancela (se corrige con un ajuste).
export const cancelTeacherPayment = onCall(async (req) => {
  const me = caller(req);
  if (!["contador", "directora", "admin"].includes(me.role)) throw new HttpsError("permission-denied", "No puedes cancelar pagos a maestros.");
  if (!idOk(req.data?.id)) throw new HttpsError("invalid-argument", "Pago inválido.");
  const reason = str(req.data?.reason, 5, 200, "Escribe el motivo de la cancelación (mínimo 5 caracteres).");
  return db.runTransaction(async (tx) => {
    const r = db.doc(`teacherPayments/${req.data.id}`), x = await tx.get(r);
    if (!x.exists) throw new HttpsError("not-found", "Pago no encontrado.");
    const y = x.data()!; if (!["pendiente", "autorizado"].includes(y.status)) throw new HttpsError("failed-precondition", "Solo se cancelan pagos pendientes o autorizados.");
    (y.paymentRefs as { studentId: string; id: string }[]).forEach(p => tx.update(db.doc(`students/${p.studentId}/payments/${p.id}`), { teacherPaymentId: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() }));
    tx.update(r, { status: "cancelado", cancelReason: reason, cancelledBy: me.uid, cancelledAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: "teacherPayment.cancel", actor: me.uid, target: req.data.id, detail: { amountBefore: y.totalCents, amountAfter: 0, reason }, at: FieldValue.serverTimestamp() });
    return { ok: true };
  });
});

// ====================== GASTOS OPERATIVOS ======================
// Un gasto de alumno (impresiones, etc.) puede vincularse a UN gasto operativo (reembolso): así no se cuenta dos veces.
export const recordOperatingExpense = onCall(async (req) => {
  const me = caller(req);
  if (me.role !== "contador" && me.role !== "admin") throw new HttpsError("permission-denied", "Solo el contador registra gastos operativos.");
  const d = req.data ?? {}, id = reqId(d.requestId), date = dateOk(d.date), amountCents = cents(d.amountCents);
  const concept = str(d.concept, 3, 120, "Escribe el concepto del gasto."), category = str(d.category, 2, 40, "Elige la categoría."), beneficiary = str(d.beneficiary, 2, 80, "Escribe el beneficiario.");
  if (!METHODS.includes(d.method)) throw new HttpsError("invalid-argument", "Método de pago inválido.");
  const notes = typeof d.notes === "string" ? d.notes.trim().slice(0, 300) : "";
  const receiptPath = typeof d.receiptPath === "string" && d.receiptPath ? d.receiptPath : null;
  if (receiptPath && !receiptPath.startsWith(`operatingReceipts/${me.uid}/`)) throw new HttpsError("invalid-argument", "Comprobante inválido.");
  const link = d.studentExpense; if (link && (!idOk(link.studentId) || !idOk(link.id))) throw new HttpsError("invalid-argument", "Gasto de alumno inválido.");
  const dupKey = [date, amountCents, beneficiary.toLowerCase(), category.toLowerCase(), d.method].join("|");
  await assertOpen(date);
  return db.runTransaction(async (tx) => {
    const ref = db.collection("operatingExpenses").doc(id), seRef = link ? db.doc(`students/${link.studentId}/expenses/${link.id}`) : null;
    const [snap, dq, se, who] = await Promise.all([tx.get(ref), tx.get(db.collection("operatingExpenses").where("dupKey", "==", dupKey).limit(1)), seRef ? tx.get(seRef) : null, tx.get(db.doc(`users/${me.uid}`))]);
    if (snap.exists) return { id, repeated: true };
    if (se) {
      if (!se.exists || se.data()!.status !== "registrado") throw new HttpsError("failed-precondition", "El gasto del alumno no existe o está cancelado.");
      if (se.data()!.operatingExpenseId) throw new HttpsError("failed-precondition", "Ese gasto de alumno ya está incluido en otro gasto operativo; no puede contarse dos veces.");
    }
    if (!d.confirmDuplicate && !dq.empty) throw dup("Ya hay un gasto operativo igual (misma fecha, monto, beneficiario, categoría y método).");
    tx.set(ref, { date, concept, category, amountCents, method: d.method, beneficiary, notes, receiptPath, studentId: link?.studentId ?? null, studentExpenseId: link?.id ?? null,
      responsibleId: me.uid, responsibleName: who.data()?.displayName ?? "", status: "registrado", dupKey, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    if (seRef) tx.update(seRef, { operatingExpenseId: id });
    tx.set(db.collection("auditLogs").doc(), { action: "operatingExpense.create", actor: me.uid, target: id, detail: { amountCents, category, linkedStudentExpense: !!link }, at: FieldValue.serverTimestamp() });
    return { id, repeated: false };
  });
});

export const cancelOperatingExpense = onCall(async (req) => {
  const me = caller(req);
  if (me.role !== "contador" && me.role !== "admin") throw new HttpsError("permission-denied", "No puedes cancelar gastos operativos.");
  if (!idOk(req.data?.id)) throw new HttpsError("invalid-argument", "Gasto inválido.");
  const reason = str(req.data?.reason, 5, 200, "Escribe el motivo de la cancelación (mínimo 5 caracteres).");
  const pre = await db.doc(`operatingExpenses/${req.data.id}`).get(); if (pre.exists) await assertOpen(pre.data()!.date);
  return db.runTransaction(async (tx) => {
    const ref = db.doc(`operatingExpenses/${req.data.id}`), x = await tx.get(ref);
    if (!x.exists) throw new HttpsError("not-found", "Gasto no encontrado.");
    const y = x.data()!; if (y.status !== "registrado") throw new HttpsError("failed-precondition", "Este gasto ya está cancelado.");
    if (y.studentExpenseId) tx.update(db.doc(`students/${y.studentId}/expenses/${y.studentExpenseId}`), { operatingExpenseId: FieldValue.delete() });
    tx.update(ref, { status: "cancelado", dupKey: null, cancelReason: reason, cancelledBy: me.uid, cancelledAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: "operatingExpense.cancel", actor: me.uid, target: req.data.id, detail: { amountBefore: y.amountCents, amountAfter: 0, reason }, at: FieldValue.serverTimestamp() });
    return { ok: true };
  });
});

// ====================== DISTRIBUCIÓN FINANCIERA Y CORTES DE CAJA ======================
const mxToday = () => new Date(Date.now() - 6 * 3600 * 1000).toISOString().slice(0, 10); // hora de México (UTC-6, sin horario de verano)
// Un periodo con corte CERRADO ya no admite movimientos nuevos ni cancelaciones: se corrige con un ajuste auditable.
async function assertOpen(date: string) {
  const q = await db.collection("cashClosings").where("status", "==", "cerrado").where("periodEnd", ">=", date).limit(100).get();
  if (q.docs.some(x => x.data().periodStart <= date)) throw new HttpsError("failed-precondition", "Esa fecha pertenece a un periodo con corte de caja cerrado. Registra un ajuste en lugar de modificarlo.");
}
const staffFin = (r: string) => r === "contador" || r === "admin";

type GetQ = (q: FirebaseFirestore.Query) => Promise<FirebaseFirestore.QuerySnapshot>;
type GetD = (r: FirebaseFirestore.DocumentReference) => Promise<FirebaseFirestore.DocumentSnapshot>;

// Base: pagos de alumnos con el dinero YA confirmado por el contador y que aún no están en otra distribución (distributionId).
async function readDist(getQ: GetQ, getD: GetD, start: string, end: string) {
  const [pq, rq] = await Promise.all([getQ(db.collectionGroup("payments").where("handoffStatus", "==", "confirmado").where("date", ">=", start).where("date", "<=", end).limit(451)), getQ(rulesQ())]);
  if (pq.size > 450) throw new HttpsError("failed-precondition", "El periodo tiene demasiados pagos; elige un periodo más corto.");
  const latest = rulesFrom(rq), docs = pq.docs.filter(x => x.data().status === "registrado" && !x.data().distributionId);
  const vs: number[] = [...new Set<number>(docs.map(x => (typeof x.data().rulesVersion === "number" ? x.data().rulesVersion : latest.version) as number))];
  const byVer = new Map<number, FinRules>();
  await Promise.all(vs.map(async v => { byVer.set(v, v === 0 ? DEFAULT_RULES : (((await getD(db.doc(`financialRules/v${String(v).padStart(4, "0")}`))).data() as FinRules | undefined) ?? latest)); }));
  return { docs, latest, byVer, vs };
}
const buildDist = (docs: FirebaseFirestore.QueryDocumentSnapshot[], byVer: Map<number, FinRules>, latest: FinRules, credit = 0) => buildDistributionLines(docs.map(asPay), byVer, latest, credit);
const ordersQ = () => db.collection("bookOrders").where("creditApplied", "==", false);
const eligibleOrders = (q: FirebaseFirestore.QuerySnapshot) => q.docs.filter(o => ["pagado", "entregado"].includes(o.data().status) && (o.data().creditUsedCents ?? 0) > 0);
const creditOf = (q: FirebaseFirestore.QuerySnapshot) => eligibleOrders(q).reduce((a, o) => a + (o.data().creditUsedCents as number), 0);

// commit=false: solo calcula (vista previa). commit=true: guarda la distribución y marca sus pagos para que no se repartan dos veces.
export const buildDistribution = onCall(async (req) => {
  const me = caller(req); if (!staffFin(me.role)) throw new HttpsError("permission-denied", "Solo el contador calcula la distribución.");
  const start = dayOk(req.data?.start), end = dayOk(req.data?.end); if (start > end) throw new HttpsError("invalid-argument", "La fecha inicial debe ser anterior a la final.");
  if (req.data?.commit !== true) {
    const r = await readDist(q => q.get(), x => x.get(), start, end), b = buildDist(r.docs, r.byVer, r.latest, creditOf(await ordersQ().get()));
    return { base: b.base, lines: b.lines, receivedCents: b.receivedCents, allocatedCents: b.allocatedCents, unallocatedCents: b.unallocatedCents, count: b.refs.length, versions: r.vs };
  }
  return db.runTransaction(async (tx) => {
    const counterRef = db.doc("counters/distributions");
    const [r, counter, bo] = await Promise.all([readDist(q => tx.get(q), x => tx.get(x), start, end), tx.get(counterRef), tx.get(ordersQ())]);
    if (r.docs.length === 0) throw new HttpsError("failed-precondition", "No hay pagos confirmados por distribuir en ese periodo (o ya fueron distribuidos).");
    const b = buildDist(r.docs, r.byVer, r.latest, creditOf(bo)), n = ((counter.data()?.next as number | undefined) ?? 0) + 1, folio = "DIS-" + String(n).padStart(6, "0"), ref = db.collection("financialDistributions").doc();
    tx.set(counterRef, { next: n });
    tx.set(ref, { folio, periodStart: start, periodEnd: end, base: b.base, lines: b.lines, receivedCents: b.receivedCents, allocatedCents: b.allocatedCents, unallocatedCents: b.unallocatedCents,
      rulesVersions: r.vs, paymentRefs: b.refs, count: b.refs.length, status: "activa", responsibleId: me.uid, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    b.refs.forEach(x => tx.update(db.doc(`students/${x.studentId}/payments/${x.id}`), { distributionId: ref.id, updatedAt: FieldValue.serverTimestamp() }));
    eligibleOrders(bo).forEach(o => tx.update(o.ref, { creditApplied: true, creditDistributionId: ref.id }));
    tx.set(db.collection("auditLogs").doc(), { action: "distribution.create", actor: me.uid, target: ref.id, detail: { folio, receivedCents: b.receivedCents, allocatedCents: b.allocatedCents, versions: r.vs }, at: FieldValue.serverTimestamp() });
    return { id: ref.id, folio, base: b.base, lines: b.lines, receivedCents: b.receivedCents, allocatedCents: b.allocatedCents, unallocatedCents: b.unallocatedCents, count: b.refs.length, versions: r.vs };
  });
});

// Dinero ASIGNADO vs. dinero EFECTIVAMENTE ENTREGADO: cada entrega parcial o total queda registrada con quién recibe (firma).
export const deliverDistributionLine = onCall(async (req) => {
  const me = caller(req); if (!staffFin(me.role)) throw new HttpsError("permission-denied", "Solo el contador registra entregas.");
  const d = req.data ?? {}; if (!idOk(d.id) || typeof d.key !== "string") throw new HttpsError("invalid-argument", "Datos inválidos.");
  if (d.key === "maestros") throw new HttpsError("failed-precondition", "El pago a maestros se registra en «Pago a maestros», no aquí.");
  const amountCents = cents(d.amountCents), date = dateOk(d.date), receiver = str(d.receiverName, 2, 80, "Escribe quién recibe el dinero (firma).");
  if (!METHODS.includes(d.method)) throw new HttpsError("invalid-argument", "Método inválido.");
  await assertOpen(date);
  return db.runTransaction(async (tx) => {
    const ref = db.doc(`financialDistributions/${d.id}`), x = await tx.get(ref);
    if (!x.exists) throw new HttpsError("not-found", "Distribución no encontrada.");
    const y = x.data()!; if (y.status !== "activa") throw new HttpsError("failed-precondition", "Esta distribución está cancelada.");
    const lines = y.lines as DLine[], l = lines.find(z => z.key === d.key); if (!l) throw new HttpsError("not-found", "Concepto no encontrado.");
    if (l.deliveredCents + amountCents > l.calculatedCents) throw new HttpsError("failed-precondition", `Solo quedan ${mx(l.calculatedCents - l.deliveredCents)} por entregar en «${l.label}».`);
    l.deliveredCents += amountCents; l.status = l.deliveredCents === l.calculatedCents ? "entregado" : "parcial";
    const pRef = db.collection("distributionPayouts").doc();
    tx.set(pRef, { distributionId: d.id, folio: y.folio, lineKey: d.key, lineLabel: l.label, amountCents, method: d.method, date, receiverName: receiver, by: me.uid, createdAt: FieldValue.serverTimestamp() });
    tx.update(ref, { lines, updatedAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: "distribution.deliver", actor: me.uid, target: d.id, detail: { line: d.key, amountCents, deliveredBefore: l.deliveredCents - amountCents, deliveredAfter: l.deliveredCents, receiver }, at: FieldValue.serverTimestamp() });
    return { ok: true };
  });
});

export const cancelDistribution = onCall(async (req) => {
  const me = caller(req); if (!staffFin(me.role)) throw new HttpsError("permission-denied", "No puedes cancelar distribuciones.");
  if (!idOk(req.data?.id)) throw new HttpsError("invalid-argument", "Distribución inválida.");
  const reason = str(req.data?.reason, 5, 200, "Escribe el motivo de la cancelación (mínimo 5 caracteres).");
  return db.runTransaction(async (tx) => {
    const ref = db.doc(`financialDistributions/${req.data.id}`), x = await tx.get(ref); if (!x.exists) throw new HttpsError("not-found", "Distribución no encontrada.");
    const y = x.data()!; if (y.status !== "activa") throw new HttpsError("failed-precondition", "Ya está cancelada.");
    const bo = await tx.get(db.collection("bookOrders").where("creditDistributionId", "==", req.data.id));
    if ((y.lines as DLine[]).some(l => l.deliveredCents > 0)) throw new HttpsError("failed-precondition", "Ya tiene entregas registradas; no se puede cancelar.");
    (y.paymentRefs as { studentId: string; id: string }[]).forEach(p => tx.update(db.doc(`students/${p.studentId}/payments/${p.id}`), { distributionId: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() }));
    bo.docs.forEach(o => tx.update(o.ref, { creditApplied: false, creditDistributionId: FieldValue.delete() }));
    tx.update(ref, { status: "cancelada", cancelReason: reason, cancelledBy: me.uid, updatedAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: "distribution.cancel", actor: me.uid, target: req.data.id, detail: { amountBefore: y.allocatedCents, amountAfter: 0, reason }, at: FieldValue.serverTimestamp() });
    return { ok: true };
  });
});

// Movimientos extraordinarios y AJUSTES. No se editan ni se borran: un error se corrige con otro ajuste.
export const createCashMovement = onCall(async (req) => {
  const me = caller(req); if (!staffFin(me.role)) throw new HttpsError("permission-denied", "Solo el contador registra movimientos.");
  const d = req.data ?? {}, id = reqId(d.requestId), date = dateOk(d.date);
  if (!["ingreso", "egreso", "ajuste"].includes(d.kind) || !["efectivo", "banco"].includes(d.account)) throw new HttpsError("invalid-argument", "Tipo o cuenta inválidos.");
  const concept = str(d.concept, 3, 120, "Escribe el concepto."), reason = d.kind === "ajuste" ? str(d.reason, 5, 200, "Todo ajuste necesita un motivo (mínimo 5 caracteres).") : (typeof d.reason === "string" ? d.reason.trim().slice(0, 200) : "");
  let amountCents: number;
  if (d.kind === "ajuste") { if (!Number.isInteger(d.amountCents) || d.amountCents === 0 || Math.abs(d.amountCents) > 10_000_000) throw new HttpsError("invalid-argument", "El ajuste debe ser distinto de cero (puede ser negativo)."); amountCents = d.amountCents; } else amountCents = cents(d.amountCents);
  if (d.refClosingId !== undefined && d.refClosingId !== "" && !idOk(d.refClosingId)) throw new HttpsError("invalid-argument", "Corte inválido.");
  await assertOpen(date);
  return db.runTransaction(async (tx) => {
    const ref = db.collection("cashMovements").doc(id), snap = await tx.get(ref); if (snap.exists) return { id, repeated: true };
    tx.set(ref, { kind: d.kind, account: d.account, date, concept, reason, amountCents, refClosingId: d.refClosingId || null, by: me.uid, createdAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: `cashMovement.${d.kind}`, actor: me.uid, target: id, detail: { amountCents, account: d.account, reason, refClosingId: d.refClosingId || null }, at: FieldValue.serverTimestamp() });
    return { id, repeated: false };
  });
});

// Cifras del corte. Caja (efectivo) y banco (transferencias) se calculan por separado.
async function computeFigures(start: string, end: string, initialCash: number, initialBank: number) {
  const [pq, hq, oq, tq, dq, mq] = await Promise.all([
    db.collectionGroup("payments").where("date", ">=", start).where("date", "<=", end).limit(5001).get(),
    db.collection("cashHandoffs").where("confirmedDate", ">=", start).where("confirmedDate", "<=", end).get(),
    db.collection("operatingExpenses").where("date", ">=", start).where("date", "<=", end).get(),
    db.collection("teacherPayments").where("paidDate", ">=", start).where("paidDate", "<=", end).get(),
    db.collection("distributionPayouts").where("date", ">=", start).where("date", "<=", end).get(),
    db.collection("cashMovements").where("date", ">=", start).where("date", "<=", end).get()]);
  if (pq.size > 5000) throw new HttpsError("failed-precondition", "El periodo tiene demasiados pagos; usa un corte más corto.");
  const rows = (q: FirebaseFirestore.QuerySnapshot) => q.docs.map(z => z.data() as never);
  return closingFigures({ payments: rows(pq), handoffs: rows(hq), operating: rows(oq), teacherPayments: rows(tq), payouts: rows(dq), movements: rows(mq), initialCash, initialBank });
}

export const saveClosing = onCall(async (req) => {
  const me = caller(req); if (!staffFin(me.role)) throw new HttpsError("permission-denied", "Solo el contador administra cortes.");
  const d = req.data ?? {}, start = dayOk(d.start), end = dayOk(d.end);
  if (!["diario", "semanal", "mensual", "anual"].includes(d.type)) throw new HttpsError("invalid-argument", "Tipo de corte inválido.");
  if (start > end) throw new HttpsError("invalid-argument", "La fecha inicial debe ser anterior a la final.");
  for (const v of [d.initialCashCents, d.initialBankCents]) if (!Number.isInteger(v) || v < 0 || v > 1_000_000_000) throw new HttpsError("invalid-argument", "Escribe los saldos iniciales (0 si no hay).");
  const notes = typeof d.notes === "string" ? d.notes.trim().slice(0, 300) : "";
  const figures = await computeFigures(start, end, d.initialCashCents, d.initialBankCents);
  if (d.id) {
    if (!idOk(d.id)) throw new HttpsError("invalid-argument", "Corte inválido.");
    return db.runTransaction(async (tx) => {
      const ref = db.doc(`cashClosings/${d.id}`), x = await tx.get(ref); if (!x.exists) throw new HttpsError("not-found", "Corte no encontrado.");
      if (x.data()!.status !== "abierto") throw new HttpsError("failed-precondition", "Solo se recalcula un corte abierto.");
      tx.update(ref, { figures, notes, updatedAt: FieldValue.serverTimestamp() });
      tx.set(db.collection("auditLogs").doc(), { action: "closing.recalculate", actor: me.uid, target: d.id, detail: { availableBefore: x.data()!.figures?.availableCents ?? null, availableAfter: figures.availableCents }, at: FieldValue.serverTimestamp() });
      return { id: d.id, folio: x.data()!.folio as string };
    });
  }
  const periodKey = `${d.type}|${start}|${end}`;
  return db.runTransaction(async (tx) => {
    const counterRef = db.doc("counters/closings"), [dupQ, counter] = await Promise.all([tx.get(db.collection("cashClosings").where("periodKey", "==", periodKey).limit(1)), tx.get(counterRef)]);
    if (!dupQ.empty) throw new HttpsError("already-exists", "Ya existe un corte de ese tipo y periodo. Ábrelo desde la lista.");
    const n = ((counter.data()?.next as number | undefined) ?? 0) + 1, folio = "COR-" + String(n).padStart(6, "0"), ref = db.collection("cashClosings").doc();
    tx.set(counterRef, { next: n });
    tx.set(ref, { folio, type: d.type, periodStart: start, periodEnd: end, periodKey, accounts: ["efectivo", "banco"], status: "abierto", figures, notes, createdBy: me.uid, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: "closing.create", actor: me.uid, target: ref.id, detail: { folio, type: d.type, start, end, availableCents: figures.availableCents }, at: FieldValue.serverTimestamp() });
    return { id: ref.id, folio };
  });
});

// Abierto → En revisión (contador) → Cerrado (directora/administrador). Reabrir un corte cerrado: solo administrador, con motivo.
export const setClosingStatus = onCall(async (req) => {
  const me = caller(req), { id, status } = req.data ?? {}; if (!idOk(id) || !["abierto", "en_revision", "cerrado"].includes(status)) throw new HttpsError("invalid-argument", "Datos inválidos.");
  const note = typeof req.data?.note === "string" ? req.data.note.trim().slice(0, 300) : "";
  const snap0 = await db.doc(`cashClosings/${id}`).get(); if (!snap0.exists) throw new HttpsError("not-found", "Corte no encontrado.");
  const cur = snap0.data()!, from = cur.status as string;
  const allowed = (from === "abierto" && status === "en_revision" && staffFin(me.role)) || (from === "en_revision" && status === "cerrado" && (me.role === "directora" || me.role === "admin"))
    || (from === "en_revision" && status === "abierto" && ["contador", "directora", "admin"].includes(me.role)) || (from === "cerrado" && status === "abierto" && me.role === "admin");
  if (!allowed) throw new HttpsError("permission-denied", "No puedes hacer ese cambio de estado.");
  if ((status === "abierto") && note.length < (from === "cerrado" ? 5 : 3)) throw new HttpsError("invalid-argument", "Escribe el motivo.");
  const upd: Record<string, unknown> = { status, updatedAt: FieldValue.serverTimestamp(), statusNote: note };
  if (status !== "abierto") upd.figures = await computeFigures(cur.periodStart, cur.periodEnd, cur.figures.initialCash, cur.figures.initialBank); // se congela al enviar y al cerrar
  if (status === "cerrado") { upd.closedBy = me.uid; upd.closedAt = FieldValue.serverTimestamp(); }
  await db.doc(`cashClosings/${id}`).update(upd);
  await db.collection("auditLogs").add({ action: `closing.${status}`, actor: me.uid, target: id, detail: { from, to: status, note, availableCents: (upd.figures as Record<string, number> | undefined)?.availableCents ?? cur.figures?.availableCents ?? null }, at: FieldValue.serverTimestamp() });
  return { ok: true };
});

// ====================== CONFIGURACIÓN INSTITUCIONAL Y SITIO PÚBLICO ======================
// El cliente ya no escribe academySettings: esta función valida cada campo, rechaza campos desconocidos y deja auditoría (antes/después).
const cs = (max: number, label: string, min = 0) => (v: unknown) => {
  if (typeof v !== "string") throw new HttpsError("invalid-argument", `«${label}» debe ser texto.`);
  const t = v.trim(); if (t.length < min || t.length > max) throw new HttpsError("invalid-argument", `«${label}» debe tener ${min ? `entre ${min} y ` : "máximo "}${max} caracteres.`); return t;
};
const arr = (max: number, label: string, f: (x: any) => unknown) => (v: unknown) => { if (!Array.isArray(v) || v.length > max) throw new HttpsError("invalid-argument", `«${label}» admite hasta ${max} elementos.`); return v.map(f); };
const SPECS: Record<"main" | "site", Record<string, (v: any) => unknown>> = {
  main: {
    academyName: cs(80, "Nombre de la academia", 3), phone: cs(40, "Teléfono"), email: cs(80, "Correo"), address: cs(200, "Dirección"), hours: cs(200, "Horarios"),
    logoUrl: (v) => { const t = cs(500, "Logo")(v) as string; if (t && !/^https:\/\//.test(t)) throw new HttpsError("invalid-argument", "El logo debe ser un enlace https."); return t; },
    whatsapp: (v) => { const t = cs(20, "WhatsApp")(v) as string; if (!/^\d{11,15}$/.test(t)) throw new HttpsError("invalid-argument", "El WhatsApp debe tener de 11 a 15 dígitos con lada."); return t; },
    bankName: cs(40, "Banco"), bankHolder: cs(80, "Titular de la cuenta"),
    bankClabe: (v) => { const t = (cs(30, "CLABE o tarjeta")(v) as string).replace(/\s/g, ""); if (t && !/^(\d{16}|\d{18})$/.test(t)) throw new HttpsError("invalid-argument", "La CLABE debe tener 18 dígitos (o 16 si es número de tarjeta)."); return t; },
    paypalLink: (v) => { const t = cs(200, "Enlace de PayPal")(v) as string; if (t && !/^https:\/\/(www\.)?paypal\.(me|com)\//i.test(t)) throw new HttpsError("invalid-argument", "El enlace de PayPal debe empezar con https://paypal.me/ o https://www.paypal.com/."); return t; },
    writtenWeight: (v) => { if (!Number.isInteger(v) || v < 0 || v > 100) throw new HttpsError("invalid-argument", "La ponderación va de 0 a 100."); return v; },
    // Fecha de corte (desde ahí el dinero se maneja en el sistema) y cada cuánto se hace el corte de caja.
    cutoffDate: (v) => { if (v === "" || v === null) return ""; if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new HttpsError("invalid-argument", "La fecha de corte no es válida."); return v; },
    closingFrequency: (v) => { if (!["semanal", "quincenal", "mensual"].includes(v)) throw new HttpsError("invalid-argument", "Elige semanal, quincenal o mensual."); return v; },
  },
  site: {
    heroTitle: cs(100, "Título principal"), heroSubtitle: cs(240, "Subtítulo"), about: cs(2000, "Nosotros"), englishIntro: cs(600, "Introducción de inglés"), computingIntro: cs(600, "Introducción de computación"), pricingNote: cs(300, "Nota de costos"),
    englishPoints: arr(12, "Puntos de inglés", cs(120, "Punto de inglés", 2)),
    computingCourses: arr(12, "Cursos de computación", (x) => ({ name: cs(60, "Nombre del curso", 2)(x?.name), text: cs(200, "Descripción del curso")(x?.text) })),
    benefits: arr(12, "Beneficios", (x) => ({ title: cs(60, "Título del beneficio", 2)(x?.title), text: cs(200, "Texto del beneficio")(x?.text) })),
    faq: arr(20, "Preguntas frecuentes", (x) => ({ q: cs(140, "Pregunta", 2)(x?.q), a: cs(600, "Respuesta", 2)(x?.a) })),
  },
};
export const saveAcademySettings = onCall(async (req) => {
  const me = caller(req), docId = req.data?.doc as "main" | "site";
  if (docId !== "main" && docId !== "site") throw new HttpsError("invalid-argument", "Documento inválido.");
  if (docId === "main" ? me.role !== "admin" : !(me.role === "admin" || me.role === "directora")) throw new HttpsError("permission-denied", "No puedes modificar esta información.");
  const data = req.data?.data; if (!data || typeof data !== "object") throw new HttpsError("invalid-argument", "Datos inválidos.");
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) { const f = SPECS[docId][k]; if (!f) throw new HttpsError("invalid-argument", `Campo no permitido: ${k}`); clean[k] = f(v); }
  const tr = (v: unknown) => JSON.stringify(v ?? null).slice(0, 300);
  return db.runTransaction(async (tx) => {
    const ref = db.doc(`academySettings/${docId}`), old = (await tx.get(ref)).data() ?? {};
    const changes = Object.keys(clean).filter(k => JSON.stringify(old[k]) !== JSON.stringify(clean[k])).map(k => ({ field: k, before: tr(old[k]), after: tr(clean[k]) }));
    tx.set(ref, { ...clean, updatedBy: me.uid, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    if (changes.length) tx.set(db.collection("auditLogs").doc(), { action: `settings.${docId}`, actor: me.uid, target: docId, detail: { changes }, at: FieldValue.serverTimestamp() });
    return { changed: changes.length };
  });
});

// Saldo inicial: clases que ya estaban pagadas Y entregadas fuera del sistema, de la fecha de corte en adelante (adelantos). Solo el administrador.
// No crea pagos: no entran a entregas, distribución, graduación ni pago a maestros. Solo alimenta el estado de pago de cada clase.
export const setOpeningClasses = onCall(async (req) => {
  const me = caller(req); if (me.role !== "admin") throw new HttpsError("permission-denied", "Solo el administrador captura el saldo inicial.");
  const items = req.data?.items; if (!Array.isArray(items) || items.length === 0 || items.length > 400) throw new HttpsError("invalid-argument", "Envía de 1 a 400 alumnos.");
  for (const it of items) if (typeof it?.studentId !== "string" || !Number.isInteger(it.classes) || it.classes < 0 || it.classes > 200) throw new HttpsError("invalid-argument", "Cada alumno necesita un número de clases entre 0 y 200.");
  const refs = items.map((it: { studentId: string }) => db.doc(`students/${it.studentId}`));
  return db.runTransaction(async (tx) => {
    const snaps = await Promise.all(refs.map(r => tx.get(r)));
    snaps.forEach((s, i) => { if (!s.exists) throw new HttpsError("not-found", "Un alumno ya no existe. Recarga la pantalla."); });
    const changes: { studentId: string; before: number; after: number }[] = [];
    snaps.forEach((s, i) => { const before = Number(s.data()?.openingClasses ?? 0), after = items[i].classes; if (before !== after) { changes.push({ studentId: s.id, before, after }); tx.update(refs[i], { openingClasses: after, openingBy: me.uid, openingAt: FieldValue.serverTimestamp() }); } });
    if (changes.length) tx.set(db.collection("auditLogs").doc(), { action: "students.openingClasses", actor: me.uid, target: "students", detail: { changes: changes.slice(0, 100), total: changes.length }, at: FieldValue.serverTimestamp() });
    return { changed: changes.length };
  });
});

// Cambiar el rol de un usuario del personal (solo administrador). Alumnos y padres no cambian de rol: se vinculan desde el expediente.
export const setUserRole = onCall(async (req) => {
  const me = caller(req);
  if (me.role !== "admin") throw new HttpsError("permission-denied", "Solo el administrador asigna roles.");
  const { uid, role } = req.data ?? {}; const STAFF = ["admin", "directora", "maestro", "contador"];
  if (typeof uid !== "string" || !STAFF.includes(role)) throw new HttpsError("invalid-argument", "Elige un rol del personal.");
  if (uid === me.uid) throw new HttpsError("failed-precondition", "No puedes cambiar tu propio rol.");
  const reason = str(req.data?.reason, 5, 200, "Escribe el motivo del cambio de rol (mínimo 5 caracteres).");
  return db.runTransaction(async (tx) => {
    const ref = db.doc(`users/${uid}`), x = await tx.get(ref); if (!x.exists) throw new HttpsError("not-found", "Usuario no encontrado.");
    const before = x.data()!.role as string; if (!STAFF.includes(before)) throw new HttpsError("failed-precondition", "Los alumnos y padres no cambian de rol.");
    if (before === role) return { ok: true };
    await getAuth().setCustomUserClaims(uid, { role, active: x.data()!.active === true }); await getAuth().revokeRefreshTokens(uid);
    tx.update(ref, { role, updatedAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: "user.setRole", actor: me.uid, target: uid, detail: { before, after: role, reason }, at: FieldValue.serverTimestamp() });
    return { ok: true };
  });
});

// Enlace para crear o restablecer la contraseña de un usuario (sirve aunque su correo no exista o no llegue el mensaje).
export const createPasswordLink = onCall(async (req) => {
  const me = caller(req), { uid } = req.data ?? {};
  if (typeof uid !== "string") throw new HttpsError("invalid-argument", "Usuario inválido.");
  const snap = await db.doc(`users/${uid}`).get(); if (!snap.exists) throw new HttpsError("not-found", "Usuario no encontrado.");
  const u = snap.data()!;
  if (!(CAN_MANAGE[me.role] ?? []).includes(u.role as Role)) throw new HttpsError("permission-denied", "No puedes generar enlaces para este usuario.");
  if (u.active !== true) throw new HttpsError("failed-precondition", "El usuario está desactivado. Reactívalo primero.");
  const setPasswordLink = await getAuth().generatePasswordResetLink(u.email as string);
  await audit("user.passwordLink", me.uid, uid, {});
  return { setPasswordLink };
});

// ====================== CANCELACIÓN DE CLASES POR SOLICITUD DE LA FAMILIA ======================
// La familia solicita cancelar una clase próxima; el maestro la acepta o la rechaza. Al aceptar:
//  - alumno individual: la clase queda cancelada (no cuenta en su progreso ni en el horario del maestro);
//  - alumno de grupo: su asistencia a esa clase queda como falta justificada (no cuenta en su porcentaje) y la clase del grupo sigue.
export const requestClassCancellation = onCall(async (req) => {
  const me = caller(req), { studentId, lessonId } = req.data ?? {};
  if (!idOk(studentId) || !idOk(lessonId)) throw new HttpsError("invalid-argument", "Datos inválidos.");
  const reason = str(req.data?.reason, 5, 200, "Escribe el motivo (mínimo 5 caracteres).");
  const choice = req.data?.choice === "reponer" ? "reponer" : req.data?.choice === "cancelar" ? "cancelar" : null;
  if (!choice) throw new HttpsError("invalid-argument", "Elige si quieres reponer la clase o cancelarla.");
  const makeupDate = choice === "reponer" ? dayOk(req.data?.makeupDate) : null, makeupTime = choice === "reponer" && typeof req.data?.makeupTime === "string" ? req.data.makeupTime.trim().slice(0, 20) : "";
  return db.runTransaction(async (tx) => {
    const sRef = db.doc(`students/${studentId}`), rRef = sRef.collection("classRequests").doc(lessonId);
    const [s, l, r, u] = await Promise.all([tx.get(sRef), tx.get(db.doc(`lessons/${lessonId}`)), tx.get(rRef), tx.get(db.doc(`users/${me.uid}`))]);
    if (!s.exists || !l.exists) throw new HttpsError("not-found", "Alumno o clase no encontrados.");
    const sd = s.data()!, ld = l.data()!;
    const linked = (me.role === "padre" && ((sd.guardianUids ?? []) as string[]).includes(me.uid)) || (me.role === "alumno" && sd.userId === me.uid);
    if (!linked) throw new HttpsError("permission-denied", "Solo la familia del alumno puede solicitar la cancelación.");
    if (ld.groupId !== sd.groupId) throw new HttpsError("invalid-argument", "Esa clase no corresponde a este alumno.");
    if (ld.status !== "programada") throw new HttpsError("failed-precondition", "Esa clase ya no se puede cancelar.");
    if (ld.date < mxToday()) throw new HttpsError("failed-precondition", "Esa clase ya pasó.");
    if (r.exists && r.data()!.status !== "rechazada") throw new HttpsError("failed-precondition", "Ya existe una solicitud para esta clase.");
    const mod: Mod = (ld.modality ?? (sd.modality === "S" ? "S" : "F")) === "S" ? "S" : "F";
    if (makeupDate) {   // la reposición va en un día del mismo tipo (entre semana / fin de semana), próximo y dentro de 90 días
      const plus = (iso: string, n: number) => new Date(new Date(iso + "T00:00:00Z").getTime() + n * 86400000).toISOString().slice(0, 10);
      if (makeupDate <= mxToday() || makeupDate > plus(mxToday(), 90)) throw new HttpsError("failed-precondition", "La reposición debe ser una fecha futura, dentro de los próximos 90 días.");
      if (!TYPE_DAYS[mod].includes(new Date(makeupDate + "T00:00:00Z").getUTCDay())) throw new HttpsError("failed-precondition", `Una clase de ${mod === "S" ? "entre semana (lunes a jueves)" : "fin de semana (viernes, sábado o domingo)"} solo se repone en un día de ese tipo.`);
    }
    tx.set(rRef, { lessonId, groupId: ld.groupId, studentId, studentName: sd.fullName, teacherId: sd.teacherId, date: ld.date, time: ld.time ?? "", lessonType: ld.type, choice, makeupDate, makeupTime,
      modality: mod, reason, status: "pendiente", requestedBy: me.uid, requestedByName: u.data()?.displayName ?? "", createdAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: "classRequest.create", actor: me.uid, target: `${studentId}/${lessonId}`, detail: { date: ld.date, reason }, at: FieldValue.serverTimestamp() });
    return { ok: true };
  });
});

// Ajuste de una clase: -1 al cancelarla (ya pagada) y +1 cuando se imparte la reposición. Entra como un «pago» de $0 con clases negativas o positivas,
// así la distribución, el pago a maestros, la graduación y el resumen del alumno lo restan o suman solos, con las reglas de su fecha.
function classAdjustment(sign: 1 | -1, o: { studentId: string; studentName: string; groupId: string; groupName: string; teacherId: string; teacherName: string; mod: Mod; rules: FinRules; label: string; lessonId: string; by: string }) {
  const share = itemCents(o.rules, "maestros", o.mod) * sign, grad = itemCents(o.rules, "graduacion", o.mod) * sign;
  return { kind: "ajuste_clase", folio: sign < 0 ? "AJ-CANCELACIÓN" : "AJ-REPOSICIÓN", studentId: o.studentId, studentName: o.studentName, groupId: o.groupId, groupName: o.groupName, teacherId: o.teacherId, teacherName: o.teacherName,
    date: mxToday(), periodLabel: o.label, concept: "otro", amountCents: 0, method: null, payerName: "", receiverName: "", transferRef: null, notes: "", modality: o.mod,
    classesS: o.mod === "S" ? sign : 0, classesF: o.mod === "F" ? sign : 0, classesCovered: sign, graduationCents: grad, teacherShareCents: share, teacherShareByType: { S: o.mod === "S" ? share : 0, F: o.mod === "F" ? share : 0 },
    rulesVersion: o.rules.version, status: "registrado", handoffStatus: "confirmado", handoffId: null, dupKey: null, cancelledLessonId: o.lessonId, recordedBy: o.by, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() };
}

export const decideClassRequest = onCall(async (req) => {
  const me = caller(req), { studentId, lessonId } = req.data ?? {}, accept = req.data?.accept === true;
  if (!idOk(studentId) || !idOk(lessonId)) throw new HttpsError("invalid-argument", "Datos inválidos.");
  const note = typeof req.data?.note === "string" ? req.data.note.trim().slice(0, 200) : "";
  if (!accept && note.length < 3) throw new HttpsError("invalid-argument", "Escribe el motivo del rechazo.");
  return db.runTransaction(async (tx) => {
    const sRef = db.doc(`students/${studentId}`), rRef = sRef.collection("classRequests").doc(lessonId), lRef = db.doc(`lessons/${lessonId}`), aRef = sRef.collection("attendance").doc(lessonId);
    const [s, r, l, rq] = await Promise.all([tx.get(sRef), tx.get(rRef), tx.get(lRef), tx.get(rulesQ())]);
    if (!s.exists || !r.exists) throw new HttpsError("not-found", "Solicitud no encontrada.");
    const sd = s.data()!, rd = r.data()!;
    if (!(me.role === "admin" || me.role === "directora" || (me.role === "maestro" && sd.teacherId === me.uid))) throw new HttpsError("permission-denied", "Solo el maestro del alumno decide esta solicitud.");
    if (rd.status !== "pendiente") throw new HttpsError("failed-precondition", "Esta solicitud ya fue atendida.");
    const decided = { decidedBy: me.uid, decidedAt: FieldValue.serverTimestamp(), decisionNote: note };
    if (!accept) {
      tx.update(rRef, { status: "rechazada", ...decided });
      tx.set(db.collection("auditLogs").doc(), { action: "classRequest.reject", actor: me.uid, target: `${studentId}/${lessonId}`, detail: { date: rd.date, note }, at: FieldValue.serverTimestamp() });
      return { ok: true };
    }
    if (!l.exists || l.data()!.status === "impartida") throw new HttpsError("failed-precondition", "Esa clase ya se impartió.");
    const ld = l.data()!, rules = rulesFrom(rq), m: Mod = rd.modality === "S" ? "S" : "F";
    // ¿La clase ya estaba pagada por adelantado? Solo entonces se descuenta de todos los rubros (renta, contador, graduación, maestros…).
    const [pays, taught, excused, grp, teacher] = await Promise.all([tx.get(sRef.collection("payments")), tx.get(db.collection("lessons").where("groupId", "==", rd.groupId).where("status", "==", "impartida")),
      tx.get(sRef.collection("attendance").where("status", "==", "justificada")), tx.get(db.doc(`groups/${rd.groupId}`)), tx.get(db.doc(`users/${sd.teacherId}`))]);
    const paid = pays.docs.map(x => ({ ...x.data(), id: x.id }) as PayLike).filter(p => p.status === "registrado").reduce((a, p) => a + classSplit(p, rules)[m], 0);   // netas: los ajustes ya restan
    const excusedIds = new Set(excused.docs.map(x => x.id));
    const consumed = taught.docs.filter(x => (x.data().modality ?? (sd.modality === "S" ? "S" : "F")) === m && !excusedIds.has(x.id) && (!x.data().forStudentId || x.data().forStudentId === studentId)).length;
    const adjusted = paid - consumed >= 1;
    if (sd.individual) tx.update(lRef, { status: "cancelada", cancelReason: "Solicitud de la familia aceptada", cancelledByRequest: true, updatedAt: FieldValue.serverTimestamp() });
    else tx.set(aRef, { lessonId, groupId: rd.groupId, date: rd.date, status: "justificada", byRequest: true, by: me.uid, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    if (adjusted) tx.set(sRef.collection("payments").doc(`adj_${lessonId}`), classAdjustment(-1, { studentId, studentName: sd.fullName, groupId: rd.groupId, groupName: grp.data()?.name ?? "", teacherId: sd.teacherId, teacherName: teacher.data()?.displayName ?? "", mod: m, rules, label: `Clase cancelada del ${rd.date}`, lessonId, by: me.uid }));
    const mkId = rd.choice === "reponer" && rd.makeupDate ? `mk_${lessonId}` : null;
    if (mkId) tx.set(db.doc(`lessons/${mkId}`), { groupId: rd.groupId, teacherId: sd.teacherId, seq: ld.seq, monthIndex: ld.monthIndex, week: ld.week, type: ld.type, ...(ld.evalKind ? { evalKind: ld.evalKind } : {}), date: rd.makeupDate, time: rd.makeupTime || ld.time || "",
      topic: ld.topic ?? "", objective: ld.objective ?? "", description: ld.description ?? "", activities: ld.activities ?? "", deliverables: ld.deliverables ?? "", materials: ld.materials ?? "", status: "programada", ...(ld.modality ? { modality: ld.modality } : {}), slot: ld.slot ?? 0,
      makeupFor: lessonId, forStudentId: studentId, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    tx.update(rRef, { status: "aceptada", ...decided, adjusted, makeupLessonId: mkId, rulesVersion: rules.version });
    tx.set(db.collection("auditLogs").doc(), { action: "classRequest.accept", actor: me.uid, target: `${studentId}/${lessonId}`, detail: { date: rd.date, choice: rd.choice, adjusted, makeup: mkId, note }, at: FieldValue.serverTimestamp() });
    return { ok: true, adjusted };
  });
});

// Reposición impartida: la clase vuelve a contarse en todos los rubros (ajuste de +1). Se llama al marcarla impartida o al guardar su asistencia.
export const completeMakeup = onCall(async (req) => {
  const me = caller(req), { lessonId } = req.data ?? {}, markHeld = req.data?.markHeld === true;
  if (!idOk(lessonId)) throw new HttpsError("invalid-argument", "Clase inválida.");
  return db.runTransaction(async (tx) => {
    const lRef = db.doc(`lessons/${lessonId}`), l = await tx.get(lRef);
    if (!l.exists) throw new HttpsError("not-found", "Clase no encontrada.");
    const ld = l.data()!; if (!ld.makeupFor || !ld.forStudentId) throw new HttpsError("failed-precondition", "Esta clase no es una reposición.");
    const sRef = db.doc(`students/${ld.forStudentId}`), rRef = sRef.collection("classRequests").doc(ld.makeupFor), aRef = sRef.collection("attendance").doc(lessonId), adjRef = sRef.collection("payments").doc(`adjr_${ld.makeupFor}`);
    const [s, r, a, adj, rq, grp, teacher] = await Promise.all([tx.get(sRef), tx.get(rRef), tx.get(aRef), tx.get(adjRef), tx.get(rulesQ()), tx.get(db.doc(`groups/${ld.groupId}`)), tx.get(db.doc(`users/${ld.teacherId}`))]);
    if (!s.exists || !r.exists || r.data()!.status !== "aceptada") throw new HttpsError("failed-precondition", "La cancelación de esta clase no fue aceptada.");
    const sd = s.data()!; if (!(me.role === "admin" || me.role === "directora" || (me.role === "maestro" && sd.teacherId === me.uid))) throw new HttpsError("permission-denied", "Solo el maestro del alumno puede hacerlo.");
    if (markHeld && ld.status === "programada") {
      tx.update(lRef, { status: "impartida", completedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      tx.set(aRef, { lessonId, groupId: ld.groupId, date: ld.date, status: "presente", by: me.uid, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    }
    const attended = markHeld || (a.exists && ["presente", "retardo"].includes(a.data()!.status as string));
    if (!attended || r.data()!.adjusted !== true || adj.exists) return { restored: adj.exists };   // sin ajuste previo o ya restaurada: nada que sumar
    const rules = rulesFrom(rq), m: Mod = r.data()!.modality === "S" ? "S" : "F";
    tx.set(adjRef, classAdjustment(1, { studentId: ld.forStudentId, studentName: sd.fullName, groupId: ld.groupId, groupName: grp.data()?.name ?? "", teacherId: sd.teacherId, teacherName: teacher.data()?.displayName ?? "", mod: m, rules, label: `Reposición de la clase del ${r.data()!.date}`, lessonId, by: me.uid }));
    tx.update(rRef, { makeupDone: true });
    tx.set(db.collection("auditLogs").doc(), { action: "classRequest.makeupDone", actor: me.uid, target: `${ld.forStudentId}/${lessonId}`, detail: { originalLesson: ld.makeupFor }, at: FieldValue.serverTimestamp() });
    return { restored: true };
  });
});

// ====================== LIBROS: compra con saldo de impresiones ======================
// Saldo de impresiones de un alumno = clases pagadas × lo asignado a «Impresiones» − gastos de impresiones registrados − saldo ya usado en libros.
async function printBalance(studentId: string, getQ: GetQ, getD: GetD) {
  const sRef = db.doc(`students/${studentId}`);
  const [pays, exps, orders, rq] = await Promise.all([getQ(sRef.collection("payments")), getQ(sRef.collection("expenses").where("concept", "==", "impresiones")), getQ(db.collection("bookOrders").where("studentId", "==", studentId)), getQ(rulesQ())]);
  const latest = rulesFrom(rq), list = pays.docs.map(asPay).filter(p => p.status === "registrado");
  const vs: number[] = [...new Set<number>(list.map(p => (typeof p.rulesVersion === "number" ? p.rulesVersion : latest.version)))], byVer = new Map<number, FinRules>();
  await Promise.all(vs.map(async v => { byVer.set(v, v === 0 ? DEFAULT_RULES : (((await getD(db.doc(`financialRules/v${String(v).padStart(4, "0")}`))).data() as FinRules | undefined) ?? latest)); }));
  const budget = printingBudget(list, byVer, latest), spent = exps.docs.filter(x => x.data().status === "registrado").reduce((a, x) => a + (x.data().amountCents as number), 0);
  const used = orders.docs.filter(x => x.data().status !== "cancelado").reduce((a, x) => a + ((x.data().creditUsedCents as number) ?? 0), 0);
  return { budget, spent, used, balance: Math.max(0, budget - spent - used) };
}
const linkedFamily = (me: { uid: string; role: Role }, sd: FirebaseFirestore.DocumentData) => (me.role === "padre" && ((sd.guardianUids ?? []) as string[]).includes(me.uid)) || (me.role === "alumno" && sd.userId === me.uid);

export const getBookBalance = onCall(async (req) => {
  const me = caller(req), { studentId } = req.data ?? {}; if (!idOk(studentId)) throw new HttpsError("invalid-argument", "Alumno inválido.");
  const s = await db.doc(`students/${studentId}`).get(); if (!s.exists) throw new HttpsError("not-found", "Alumno no encontrado.");
  if (!linkedFamily(me, s.data()!) && me.role !== "admin" && me.role !== "directora") throw new HttpsError("permission-denied", "No tienes acceso a este alumno.");
  return printBalance(studentId, q => q.get(), r => r.get());
});

export const requestBookOrder = onCall(async (req) => {
  const me = caller(req), d = req.data ?? {}, id = reqId(d.requestId); if (!idOk(d.bookId) || !idOk(d.studentId)) throw new HttpsError("invalid-argument", "Datos inválidos.");
  const useCredit = d.useCredit !== false, payMethod = d.payMethod === "paypal" ? "paypal" : "bbva";
  return db.runTransaction(async (tx) => {
    const oRef = db.collection("bookOrders").doc(id), sRef = db.doc(`students/${d.studentId}`), counterRef = db.doc("counters/bookOrders");
    const [o, s, b, counter, u, bal] = await Promise.all([tx.get(oRef), tx.get(sRef), tx.get(db.doc(`books/${d.bookId}`)), tx.get(counterRef), tx.get(db.doc(`users/${me.uid}`)), printBalance(d.studentId, q => tx.get(q), r => tx.get(r))]);
    if (o.exists) return { id, folio: o.data()!.folio as string, creditUsedCents: o.data()!.creditUsedCents as number, payCents: o.data()!.payCents as number, repeated: true };
    if (!s.exists || !b.exists || b.data()!.available !== true) throw new HttpsError("not-found", "El libro ya no está disponible.");
    if (!linkedFamily(me, s.data()!)) throw new HttpsError("permission-denied", "Solo la familia del alumno puede pedir libros.");
    const price = b.data()!.priceCents as number, { credit, pay } = bookSplit(bal.balance, price, useCredit);
    const n = ((counter.data()?.next as number | undefined) ?? 0) + 1, folio = "LIB-" + String(n).padStart(6, "0");
    tx.set(counterRef, { next: n });
    tx.set(oRef, { folio, bookId: d.bookId, title: b.data()!.title, priceCents: price, studentId: d.studentId, studentName: s.data()!.fullName, buyerId: me.uid, buyerName: u.data()?.displayName ?? "", creditUsedCents: credit, payCents: pay,
      payMethod: pay > 0 ? payMethod : null, status: pay > 0 ? "pendiente_pago" : "pagado", creditApplied: false, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: "bookOrder.create", actor: me.uid, target: id, detail: { folio, title: b.data()!.title, priceCents: price, creditUsedCents: credit, payCents: pay }, at: FieldValue.serverTimestamp() });
    return { id, folio, creditUsedCents: credit, payCents: pay, repeated: false };
  });
});

// El administrador confirma el pago del resto (transferencia o PayPal): entra al corte de caja como ingreso en banco.
export const confirmBookPayment = onCall(async (req) => {
  const me = caller(req); if (me.role !== "admin") throw new HttpsError("permission-denied", "Solo el administrador confirma pagos de libros.");
  if (!idOk(req.data?.orderId)) throw new HttpsError("invalid-argument", "Pedido inválido.");
  const reference = str(req.data?.reference, 3, 60, "Escribe la referencia o el folio del pago (mínimo 3 caracteres).");
  await assertOpen(mxToday());
  return db.runTransaction(async (tx) => {
    const oRef = db.doc(`bookOrders/${req.data.orderId}`), o = await tx.get(oRef); if (!o.exists) throw new HttpsError("not-found", "Pedido no encontrado.");
    const x = o.data()!; if (x.status !== "pendiente_pago") throw new HttpsError("failed-precondition", "Este pedido no está pendiente de pago.");
    tx.update(oRef, { status: "pagado", reference, paidBy: me.uid, paidAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    if ((x.payCents as number) > 0) tx.set(db.doc(`cashMovements/book_${req.data.orderId}`), { kind: "ingreso", account: "banco", date: mxToday(), concept: `Venta de libro ${x.folio}`, reason: `${x.payMethod === "paypal" ? "PayPal" : "Transferencia"} · ${reference}`, amountCents: x.payCents, refClosingId: null, by: me.uid, createdAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: "bookOrder.paid", actor: me.uid, target: req.data.orderId, detail: { folio: x.folio, payCents: x.payCents, reference }, at: FieldValue.serverTimestamp() });
    return { ok: true };
  });
});

export const deliverBookOrder = onCall(async (req) => {
  const me = caller(req); if (me.role !== "admin") throw new HttpsError("permission-denied", "Solo el administrador entrega pedidos.");
  if (!idOk(req.data?.orderId)) throw new HttpsError("invalid-argument", "Pedido inválido.");
  return db.runTransaction(async (tx) => {
    const oRef = db.doc(`bookOrders/${req.data.orderId}`), o = await tx.get(oRef); if (!o.exists) throw new HttpsError("not-found", "Pedido no encontrado.");
    if (o.data()!.status !== "pagado") throw new HttpsError("failed-precondition", "Solo se entregan pedidos pagados.");
    tx.update(oRef, { status: "entregado", deliveredBy: me.uid, deliveredAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: "bookOrder.delivered", actor: me.uid, target: req.data.orderId, detail: { folio: o.data()!.folio }, at: FieldValue.serverTimestamp() });
    return { ok: true };
  });
});

// Se cancela solo un pedido pendiente de pago (quien lo pidió o el administrador); el saldo usado vuelve a quedar disponible.
export const cancelBookOrder = onCall(async (req) => {
  const me = caller(req); if (!idOk(req.data?.orderId)) throw new HttpsError("invalid-argument", "Pedido inválido.");
  return db.runTransaction(async (tx) => {
    const oRef = db.doc(`bookOrders/${req.data.orderId}`), o = await tx.get(oRef); if (!o.exists) throw new HttpsError("not-found", "Pedido no encontrado.");
    const x = o.data()!; if (me.role !== "admin" && x.buyerId !== me.uid) throw new HttpsError("permission-denied", "Solo puedes cancelar tus pedidos.");
    if (x.status !== "pendiente_pago") throw new HttpsError("failed-precondition", "Solo se cancelan pedidos pendientes de pago.");
    tx.update(oRef, { status: "cancelado", cancelledBy: me.uid, updatedAt: FieldValue.serverTimestamp() });
    tx.set(db.collection("auditLogs").doc(), { action: "bookOrder.cancel", actor: me.uid, target: req.data.orderId, detail: { folio: x.folio, creditReleasedCents: x.creditUsedCents }, at: FieldValue.serverTimestamp() });
    return { ok: true };
  });
});
export * from "./store/orders";