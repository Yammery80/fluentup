import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { onCall, onRequest, HttpsError } from "firebase-functions/v2/https";
import { createHash, randomBytes } from "crypto";
import { PAYPAL_SECRET, PAYPAL_WEBHOOK_ID, capturePayPalOrder, createPayPalOrder, getPayPalOrder, money, verifyWebhook } from "./paypal";

// Tienda en línea · pagos. Estados financieros de storeOrders.status:
//   pendiente · pagado · rechazado · cancelado · reembolsado · contracargo
// Los precios se calculan aquí (nunca se confía en el navegador) y quedan congelados dentro de la orden.
const db = () => getFirestore();
export const MAX_DOWNLOADS = 5;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const CH = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const genFolio = () => "FU-" + Array.from(randomBytes(8), b => CH[b % CH.length]).join("");
const cleanEmail = (v: unknown) => String(v ?? "").trim().toLowerCase();
const isEmail = (s: string) => s.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
const audit = (action: string, target: string, detail: object) => db().collection("auditLogs").add({ action, actor: "system", target, detail, at: FieldValue.serverTimestamp() });
const amountOk = (o: any, amt: any) => amt?.currency_code === "MXN" && amt?.value === money(o.totalCents);
const opts = { secrets: [PAYPAL_SECRET], maxInstances: 5 };

/** Marca la orden como pagada y crea el acceso a cada libro. Es idempotente: repetirla no duplica nada. */
async function fulfill(orderId: string, captureId: string) {
  const ref = db().doc(`storeOrders/${orderId}`);
  await db().runTransaction(async tx => {
    const s = await tx.get(ref); const o = s.data(); if (!o) return;
    if (["pagado", "reembolsado", "contracargo"].includes(o.status)) return;
    const now = FieldValue.serverTimestamp();
    tx.update(ref, { status: "pagado", paidAt: now, paypalCaptureId: captureId, updatedAt: now });
    for (const it of o.items as { productId: string; title: string }[])
      tx.set(db().doc(`storeEntitlements/${orderId}_${it.productId}`), { orderId, folio: o.folio, productId: it.productId, title: it.title, buyerEmail: o.buyerEmail, buyerUid: o.buyerUid ?? null,
        status: "activo", downloadsMax: MAX_DOWNLOADS, downloadsUsed: 0, createdAt: now });
    tx.set(db().collection("auditLogs").doc(), { action: "store.paid", actor: "system", target: orderId, detail: { captureId, totalCents: o.totalCents }, at: now });
  });
}
async function setEntitlements(orderId: string, status: string) {
  const s = await db().collection("storeEntitlements").where("orderId", "==", orderId).get(); const b = db().batch();
  s.docs.forEach(d => b.update(d.ref, { status, updatedAt: FieldValue.serverTimestamp() })); await b.commit();
}
async function orderByCapture(captureId: string) {
  const s = await db().collection("storeOrders").where("paypalCaptureId", "==", captureId).limit(1).get(); return s.docs[0] ?? null;
}

export const createStoreOrder = onCall(opts, async req => {
  const email = cleanEmail(req.data?.email), productId = req.data?.productId;
  if (!isEmail(email)) throw new HttpsError("invalid-argument", "Escribe un correo válido.");
  if (typeof productId !== "string" || !/^[a-z0-9-]{3,60}$/.test(productId)) throw new HttpsError("invalid-argument", "Libro inválido.");
  const ps = await db().doc(`storeProducts/${productId}`).get(); const p = ps.data();
  if (!p || p.active !== true || p.hasFile !== true) throw new HttpsError("not-found", "Este libro no está disponible.");
  if (!(Number.isInteger(p.priceCents) && p.priceCents > 0)) throw new HttpsError("failed-precondition", "Este libro es gratuito.");
  // Evita compras duplicadas mientras el acceso siga vigente; al agotar las descargas se puede volver a comprar.
  const ent = await db().collection("storeEntitlements").where("buyerEmail", "==", email).where("productId", "==", productId).get();
  if (ent.docs.some(d => d.data().status === "activo" && d.data().downloadsUsed < d.data().downloadsMax)) throw new HttpsError("already-exists", "Ya tienes este libro con descargas disponibles. Revisa tu correo.");
  // Freno básico a pedidos pendientes repetidos del mismo correo.
  const recent = await db().collection("storeOrders").where("buyerEmail", "==", email).limit(30).get(); const hourAgo = Date.now() - 3600_000;
  if (recent.docs.filter(d => d.data().status === "pendiente" && (d.data().createdAt?.toMillis?.() ?? 0) > hourAgo).length >= 5) throw new HttpsError("resource-exhausted", "Hay demasiados intentos. Espera unos minutos.");

  const ref = db().collection("storeOrders").doc(), folio = genFolio(), accessToken = randomBytes(24).toString("hex");
  const items = [{ productId, title: String(p.title), priceCents: p.priceCents as number }];
  await ref.set({ folio, status: "pendiente", buyerEmail: email, buyerUid: req.auth?.uid ?? null, items, subtotalCents: p.priceCents, discountCents: 0, totalCents: p.priceCents, currency: "MXN",
    accessTokenHash: sha256(accessToken), createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  const r = await createPayPalOrder({ orderId: ref.id, folio, items, totalCents: p.priceCents });
  if (!r.ok || !r.data?.id) { console.error("PayPal create", r.status, JSON.stringify(r.data)); await ref.update({ status: "cancelado", updatedAt: FieldValue.serverTimestamp() }); throw new HttpsError("unavailable", "No pudimos iniciar el pago. Inténtalo de nuevo."); }
  await ref.update({ paypalOrderId: r.data.id });
  return { orderId: ref.id, paypalOrderId: r.data.id as string, accessToken };
});

export const captureStoreOrder = onCall(opts, async req => {
  const { orderId, token } = req.data ?? {};
  if (typeof orderId !== "string" || typeof token !== "string" || !orderId || orderId.includes("/")) throw new HttpsError("invalid-argument", "Pedido inválido.");
  const ref = db().doc(`storeOrders/${orderId}`); const o = (await ref.get()).data();
  if (!o) throw new HttpsError("not-found", "Pedido no encontrado.");
  if (o.accessTokenHash !== sha256(token)) throw new HttpsError("permission-denied", "No tienes acceso a este pedido.");
  if (o.status === "pagado") return { status: "pagado", folio: o.folio };
  if (o.status !== "pendiente" || !o.paypalOrderId) throw new HttpsError("failed-precondition", "Este pedido ya no se puede pagar.");

  const cap = await capturePayPalOrder(o.paypalOrderId);
  let data = cap.ok ? cap.data : null;
  if (!cap.ok) {
    const issue = cap.data?.details?.[0]?.issue;
    if (issue === "ORDER_ALREADY_CAPTURED") { const g = await getPayPalOrder(o.paypalOrderId); data = g.ok ? g.data : null; }
    else { console.error("PayPal capture", cap.status, JSON.stringify(cap.data)); throw new HttpsError("failed-precondition", issue === "INSTRUMENT_DECLINED" ? "PayPal rechazó el método de pago. Prueba con otro." : "No se pudo completar el pago. No se hizo ningún cobro si ves este mensaje; inténtalo de nuevo."); }
  }
  const unit = data?.purchase_units?.[0], c = unit?.payments?.captures?.[0];
  if (!data || data.id !== o.paypalOrderId || !c) throw new HttpsError("internal", "No pudimos confirmar el pago. Si te cobraron, escríbenos con tu folio.");
  if (!amountOk(o, c.amount) || (unit.custom_id && unit.custom_id !== orderId)) {
    await ref.update({ status: "pendiente", flag: "amount_mismatch", updatedAt: FieldValue.serverTimestamp() }); await audit("store.amountMismatch", orderId, { amount: c.amount });
    throw new HttpsError("failed-precondition", "El importe no coincide con el pedido. Escríbenos con tu folio.");
  }
  if (c.status === "COMPLETED") { await fulfill(orderId, c.id); return { status: "pagado", folio: o.folio }; }
  if (c.status === "PENDING") { await ref.update({ paypalCaptureId: c.id, updatedAt: FieldValue.serverTimestamp() }); return { status: "pendiente", folio: o.folio }; }
  await ref.update({ status: "rechazado", paypalCaptureId: c.id ?? null, updatedAt: FieldValue.serverTimestamp() });
  throw new HttpsError("failed-precondition", "El pago no fue aprobado.");
});

/** Estado de un pedido para la página de confirmación. Se accede con el token privado del comprador (o con su cuenta / el administrador). */
export const getStoreOrderStatus = onCall({ maxInstances: 5 }, async req => {
  const { orderId, token } = req.data ?? {};
  if (typeof orderId !== "string" || !orderId || orderId.includes("/")) throw new HttpsError("invalid-argument", "Pedido inválido.");
  const o = (await db().doc(`storeOrders/${orderId}`).get()).data(); if (!o) throw new HttpsError("not-found", "Pedido no encontrado.");
  const ok = (typeof token === "string" && o.accessTokenHash === sha256(token)) || (req.auth && (o.buyerUid === req.auth.uid || req.auth.token.role === "admin"));
  if (!ok) throw new HttpsError("permission-denied", "No tienes acceso a este pedido.");
  return { folio: o.folio, status: o.status, totalCents: o.totalCents, disputeOpen: o.disputeOpen === true, items: (o.items as any[]).map(i => ({ productId: i.productId, title: i.title })) };
});

async function handleEvent(ev: any) {
  const r = ev.resource ?? {}; const now = FieldValue.serverTimestamp();
  switch (ev.event_type) {
    case "PAYMENT.CAPTURE.COMPLETED": {
      const orderId = r.custom_id; if (typeof orderId !== "string") return;
      const o = (await db().doc(`storeOrders/${orderId}`).get()).data(); if (!o) return;
      if (!amountOk(o, r.amount)) { await audit("store.amountMismatch", orderId, { amount: r.amount, via: "webhook" }); return; }
      await fulfill(orderId, r.id); return;
    }
    case "PAYMENT.CAPTURE.DENIED": {
      const orderId = r.custom_id; if (typeof orderId !== "string") return; const ref = db().doc(`storeOrders/${orderId}`); const o = (await ref.get()).data();
      if (o?.status === "pendiente") await ref.update({ status: "rechazado", updatedAt: now }); return;
    }
    case "PAYMENT.CAPTURE.REFUNDED": case "PAYMENT.CAPTURE.REVERSED": {
      const capId = ev.event_type === "PAYMENT.CAPTURE.REVERSED" ? r.id : String((r.links ?? []).find((l: any) => l.rel === "up")?.href ?? "").split("/").pop();
      const d = capId ? await orderByCapture(capId) : null; if (!d) return;
      await d.ref.update({ status: ev.event_type === "PAYMENT.CAPTURE.REVERSED" ? "contracargo" : "reembolsado", updatedAt: now });
      await setEntitlements(d.id, "revocado"); await audit(`store.${ev.event_type}`, d.id, { captureId: capId }); return;
    }
    case "CUSTOMER.DISPUTE.CREATED": {
      const d = await orderByCapture(String(r.disputed_transactions?.[0]?.seller_transaction_id ?? "")); if (!d) return;
      await d.ref.update({ disputeOpen: true, updatedAt: now }); await setEntitlements(d.id, "suspendido"); await audit("store.disputeOpened", d.id, { disputeId: r.dispute_id }); return;
    }
    case "CUSTOMER.DISPUTE.RESOLVED": {
      const d = await orderByCapture(String(r.disputed_transactions?.[0]?.seller_transaction_id ?? "")); if (!d) return;
      const sellerWon = r.dispute_outcome?.outcome_code === "RESOLVED_SELLER_FAVOUR";
      await d.ref.update({ disputeOpen: false, ...(sellerWon ? {} : { status: "contracargo" }), updatedAt: now }); await setEntitlements(d.id, sellerWon ? "activo" : "revocado");
      await audit("store.disputeResolved", d.id, { sellerWon }); return;
    }
  }
}

/** Webhook de PayPal: respaldo de la captura y única vía para reembolsos y disputas. Verifica la firma y procesa cada evento una sola vez. */
export const paypalWebhook = onRequest({ secrets: [PAYPAL_SECRET], maxInstances: 3 }, async (req, res) => {
  if (req.method !== "POST") { res.status(405).send("method"); return; }
  const webhookId = PAYPAL_WEBHOOK_ID.value(); if (!webhookId) { res.status(503).send("not configured"); return; }
  const raw = req.rawBody.toString("utf8");
  if (!(await verifyWebhook(req.headers as Record<string, unknown>, raw, webhookId).catch(() => false))) { res.status(400).send("bad signature"); return; }
  const ev = JSON.parse(raw); const evRef = db().doc(`storePaymentEvents/${ev.id}`);
  try { await evRef.create({ type: ev.event_type, receivedAt: FieldValue.serverTimestamp() }); } catch { res.status(200).send("duplicate"); return; }
  try { await handleEvent(ev); await evRef.update({ processedAt: FieldValue.serverTimestamp() }); res.status(200).send("ok"); }
  catch (e) { console.error("webhook", ev.event_type, e); await evRef.delete().catch(() => {}); res.status(500).send("error"); }   // se borra el registro para que el reintento de PayPal sí se procese
});
